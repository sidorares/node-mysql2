'use strict';

const { performance } = require('perf_hooks');
const process = require('process');
const SqlString = require('sql-escaper');
const { configuredSqlMode } = require('../sql_mode.js');
const EventEmitter = require('events').EventEmitter;
const PoolConnection = require('../pool_connection.js');
const Queue = require('../ring_queue.js');
const BaseConnection = require('./connection.js');
const Errors = require('../constants/errors.js');
const Pipelining = require('../pipelining.js');
const {
  traceCallback,
  getServerContext,
  poolConnectChannel,
} = require('../tracing.js');

// Source: https://github.com/go-sql-driver/mysql/blob/76c00e35a8d48f8f70f0e7dffe584692bd3fa612/packets.go#L598-L613
function isReadOnlyError(err) {
  if (!err || !err.errno) {
    return false;
  }
  // 1792: ER_CANT_EXECUTE_IN_READ_ONLY_TRANSACTION
  // 1290: ER_OPTION_PREVENTS_STATEMENT (returned by Aurora during failover)
  // 1836: ER_READ_ONLY_MODE
  return (
    err.errno === Errors.ER_OPTION_PREVENTS_STATEMENT ||
    err.errno === Errors.ER_CANT_EXECUTE_IN_READ_ONLY_TRANSACTION ||
    err.errno === Errors.ER_READ_ONLY_MODE
  );
}

function spliceConnection(queue, connection) {
  const len = queue.length;
  for (let i = 0; i < len; i++) {
    if (queue.get(i) === connection) {
      queue.removeOne(i);
      break;
    }
  }
}

class BasePool extends EventEmitter {
  constructor(options) {
    super();
    this.config = options.config;
    this.config.connectionConfig.pool = this;
    this._allConnections = new Queue();
    this._freeConnections = new Queue();
    this._connectionQueue = new Queue();
    this._closed = false;
    // connections running only pool.query()/pool.execute() commands
    this._sharedConnections = [];
    this._statementCosts = new Map();
    if (this.config.maxIdle < this.config.connectionLimit) {
      // create idle connection timeout automatically release job
      this._removeIdleTimeoutConnections();
    }
  }

  /**
   * Creates a per-connection copy of the pool connection config.
   *
   * Commands like `changeUser` mutate `connection.config` in place. Sharing a
   * single config object between every pooled connection made those mutations
   * leak into connections created later. The prototype is preserved so the
   * copy is still a `ConnectionConfig`.
   */
  _createConnectionConfig() {
    const { connectionConfig } = this.config;

    return Object.create(
      Object.getPrototypeOf(connectionConfig),
      Object.getOwnPropertyDescriptors(connectionConfig)
    );
  }

  getConnection(cb) {
    const _getConnection = (cb) => {
      if (this._closed) {
        return process.nextTick(() => cb(new Error('Pool is closed.')));
      }
      let connection;
      if (this._freeConnections.length > 0) {
        connection = this._freeConnections.pop();
        this.emit('acquire', connection);
        return process.nextTick(() => {
          connection._released = false;
          cb(null, connection);
        });
      }
      if (
        this.config.connectionLimit === 0 ||
        this._allConnections.length < this.config.connectionLimit
      ) {
        connection = new PoolConnection(this, {
          config: this._createConnectionConfig(),
        });
        this._allConnections.push(connection);
        return connection.connect((err) => {
          if (this._closed) {
            return cb(new Error('Pool is closed.'));
          }
          if (err) {
            return cb(err);
          }
          this.emit('connection', connection);
          this.emit('acquire', connection);
          return cb(null, connection);
        });
      }
      if (!this.config.waitForConnections) {
        return process.nextTick(() => {
          const err = new Error('No connections available.');
          err.code = 'POOL_CONNLIMIT';
          cb(err);
        });
      }
      if (
        this.config.queueLimit &&
        this._connectionQueue.length >= this.config.queueLimit
      ) {
        return process.nextTick(() => {
          const err = new Error('Queue limit reached.');
          err.code = 'POOL_ENQUEUELIMIT';
          cb(err);
        });
      }
      this.emit('enqueue');
      this._connectionQueue.push(cb);
      if (!cb.sharable) {
        this._drainOneSharedConnection();
      }
      return undefined;
    };
    const config = this.config.connectionConfig;
    traceCallback(
      poolConnectChannel,
      _getConnection,
      0,
      () => {
        const server = getServerContext(config);
        return {
          database: config.database || '',
          serverAddress: server.serverAddress,
          serverPort: server.serverPort,
        };
      },
      null,
      cb
    );
  }

  _isSharable(text) {
    return (
      Pipelining.isSessionNeutral(
        text,
        this.config.connectionConfig.multipleStatements
      ) && Pipelining.isCharsetIndependent(text)
    );
  }

  // Only statements seen to answer quickly share a connection: a slow one
  // would hold up every command queued behind it.
  _isKnownFast(text) {
    if (!(this.config.fastMs < Infinity)) {
      return true;
    }
    const cost = this._statementCosts.get(text);
    return cost !== undefined && cost < this.config.fastMs;
  }

  _recordCost(text, ms) {
    if (!(this.config.fastMs < Infinity)) {
      return;
    }
    const costs = this._statementCosts;
    const previous = costs.get(text);
    if (previous === undefined && costs.size >= 1000) {
      costs.clear();
    }
    // a slow run counts at once, fast runs bring the cost down gradually
    costs.set(
      text,
      previous === undefined || ms > previous ? ms : previous * 0.9 + ms * 0.1
    );
  }

  _leastBusySharedConnection(limit) {
    let best = null;
    for (const connection of this._sharedConnections) {
      if (
        connection._shares < limit &&
        !connection._draining &&
        (best === null || connection._shares < best._shares)
      ) {
        best = connection;
      }
    }
    return best;
  }

  // the busiest connection that still has room, so that few connections carry
  // deep pipelines
  _busiestSharedConnection(limit) {
    let best = null;
    for (const connection of this._sharedConnections) {
      if (
        connection._shares < limit &&
        !connection._draining &&
        (best === null || connection._shares > best._shares)
      ) {
        best = connection;
      }
    }
    return best;
  }

  _share(connection) {
    if (connection._shares === 0) {
      connection._draining = false;
      this._sharedConnections.push(connection);
      connection._lastReplyAt = performance.now();
    }
    connection._shares++;
    return connection;
  }

  _removeShared(connection) {
    const index = this._sharedConnections.indexOf(connection);
    if (index !== -1) {
      this._sharedConnections.splice(index, 1);
    }
  }

  _releaseShare(connection, unusable) {
    if (unusable) {
      connection._unusable = true;
      this._removeShared(connection);
    }
    connection._lastReplyAt = performance.now();
    if (--connection._shares > 0) {
      this._serveQueuedCommands();
      return;
    }
    this._removeShared(connection);
    connection._draining = false;
    if (connection._unusable) {
      connection.destroy();
    } else {
      connection.release();
    }
    if (this._hasExclusiveWaiter()) {
      this._drainOneSharedConnection();
    }
  }

  // commands waiting for a connection go to a shared one as soon as it has room
  // Pool commands waiting for a connection join a shared one as soon as one
  // has room, ahead of callers waiting for a whole connection: those are
  // served by a connection that drains.
  _serveQueuedCommands() {
    let i = 0;
    while (i < this._connectionQueue.length) {
      const waiting = this._connectionQueue.get(i);
      if (!waiting.sharable) {
        i++;
        continue;
      }
      const connection = this._leastBusySharedConnection(
        this.config.connectionConfig.pipelining
      );
      if (connection === null) {
        return;
      }
      this._connectionQueue.removeOne(i);
      waiting(null, connection);
    }
  }

  _hasExclusiveWaiter() {
    for (let i = 0; i < this._connectionQueue.length; i++) {
      if (!this._connectionQueue.get(i).sharable) {
        return true;
      }
    }
    return false;
  }

  _drainOneSharedConnection() {
    let best = null;
    for (const connection of this._sharedConnections) {
      if (connection._draining) {
        return;
      }
      if (best === null || connection._shares < best._shares) {
        best = connection;
      }
    }
    if (best !== null) {
      best._draining = true;
    }
  }

  // Runs one pool command: cb(err, connection, done), where done(unusable) gives
  // the connection back.
  _withConnection(sql, cb) {
    const text = typeof sql === 'string' ? sql : sql && sql.sql;
    if (
      this.config.sharing === null ||
      !this._isSharable(text) ||
      !this._isKnownFast(text)
    ) {
      this.getConnection((err, connection) => {
        if (err) {
          cb(err);
          return;
        }
        const started = performance.now();
        cb(null, connection, (unusable) => {
          this._recordCost(text, performance.now() - started);
          if (unusable) {
            connection.destroy();
          } else {
            connection.release();
          }
        });
      });
      return;
    }
    const run = (err, connection) => {
      if (err) {
        cb(err);
        return;
      }
      this._share(connection);
      const queuedAt = performance.now();
      cb(null, connection, (unusable) => {
        // the time since the reply before it is this command's own cost
        this._recordCost(
          text,
          performance.now() - Math.max(queuedAt, connection._lastReplyAt)
        );
        this._releaseShare(connection, unusable);
      });
      this._serveQueuedCommands();
    };
    run.sharable = true;
    if (!this._closed) {
      const canOpen =
        this.config.connectionLimit === 0 ||
        this._allConnections.length < this.config.connectionLimit;
      const depth = this.config.connectionConfig.pipelining;
      let connection = null;
      if (this.config.sharing === 'concentrate') {
        connection = this._busiestSharedConnection(depth);
      } else if (this._freeConnections.length === 0 && !canOpen) {
        connection = this._leastBusySharedConnection(depth);
      }
      if (connection !== null) {
        run(null, connection);
        return;
      }
    }
    this.getConnection(run);
  }

  releaseConnection(connection) {
    let cb;
    if (!connection._pool) {
      // The connection has been removed from the pool and is no longer good.
      if (this._connectionQueue.length) {
        cb = this._connectionQueue.shift();
        process.nextTick(this.getConnection.bind(this, cb));
      }
      return;
    }

    // Reset connection state if configured
    if (this.config.resetOnRelease && connection.reset) {
      connection.reset((err) => {
        if (err) {
          // If reset fails, remove connection from pool
          connection._pool = null;
          spliceConnection(this._allConnections, connection);
          connection.destroy();

          // Try to create a new connection for waiting callbacks
          if (this._connectionQueue.length) {
            cb = this._connectionQueue.shift();
            process.nextTick(this.getConnection.bind(this, cb));
          }
          return;
        }

        // Reset successful, continue with normal release flow
        this._handleSuccessfulRelease(connection);
      });
    } else {
      this._handleSuccessfulRelease(connection);
    }
  }

  _handleSuccessfulRelease(connection) {
    let cb;
    if (this._connectionQueue.length) {
      cb = this._takeWaiterFor();
      process.nextTick(() => {
        connection._released = false;
        cb(null, connection);
      });
    } else {
      this._freeConnections.push(connection);
      this.emit('release', connection);
    }
  }

  // a released connection goes to the first caller waiting for a whole one,
  // else to the first pool command
  _takeWaiterFor() {
    for (let i = 0; i < this._connectionQueue.length; i++) {
      if (!this._connectionQueue.get(i).sharable) {
        const cb = this._connectionQueue.get(i);
        this._connectionQueue.removeOne(i);
        return cb;
      }
    }
    return this._connectionQueue.shift();
  }

  [Symbol.dispose]() {
    if (!this._closed) {
      this.end();
    }
  }

  end(cb) {
    if (this._closed) {
      if (typeof cb !== 'function') {
        return;
      }
      if (this._endCallbacks) {
        this._endCallbacks.push(cb);
      } else {
        process.nextTick(cb);
      }
      return;
    }
    this._closed = true;
    clearTimeout(this._removeIdleTimeoutConnectionsTimer);
    this._endCallbacks = typeof cb === 'function' ? [cb] : [];
    while (this._connectionQueue.length > 0) {
      const queuedCallback = this._connectionQueue.shift();
      process.nextTick(() => queuedCallback(new Error('Pool is closed.')));
    }
    let calledBack = false;
    let closedConnections = 0;
    let connection;
    const endCB = function (err) {
      if (calledBack) {
        return;
      }
      if (err || ++closedConnections >= this._allConnections.length) {
        calledBack = true;
        const callbacks = this._endCallbacks;
        this._endCallbacks = null;
        let threw = false;
        let thrown;
        for (const callback of callbacks) {
          try {
            callback(err);
          } catch (callbackError) {
            if (!threw) {
              threw = true;
              thrown = callbackError;
            }
          }
        }
        if (err && typeof cb !== 'function') {
          throw err;
        }
        if (threw) {
          throw thrown;
        }
        return;
      }
    }.bind(this);
    if (this._allConnections.length === 0) {
      endCB();
      return;
    }
    for (let i = 0; i < this._allConnections.length; i++) {
      connection = this._allConnections.get(i);
      connection._realEnd(endCB);
    }
  }

  query(sql, values, cb) {
    const cmdQuery = BaseConnection.createQuery(
      sql,
      values,
      cb,
      this.config.connectionConfig
    );
    if (typeof cmdQuery.namedPlaceholders === 'undefined') {
      cmdQuery.namedPlaceholders =
        this.config.connectionConfig.namedPlaceholders;
    }
    this._withConnection(cmdQuery.sql, (err, conn, done) => {
      if (err) {
        if (typeof cmdQuery.onResult === 'function') {
          cmdQuery.onResult(err);
        } else {
          cmdQuery.emit('error', err);
        }
        return;
      }
      try {
        let queryError = null;
        const origOnResult = cmdQuery.onResult;
        if (origOnResult) {
          cmdQuery.onResult = function (err, rows, fields) {
            queryError = err || null;
            origOnResult(err, rows, fields);
          };
        } else {
          cmdQuery.once('error', (err) => {
            queryError = err;
          });
        }
        conn.query(cmdQuery).once('end', () => {
          done(isReadOnlyError(queryError));
        });
      } catch (e) {
        done(false);
        if (typeof cmdQuery.onResult === 'function') {
          cmdQuery.onResult(e);
        } else {
          cmdQuery.emit('error', e);
        }
      }
    });
    return cmdQuery;
  }

  execute(sql, values, cb) {
    // TODO construct execute command first here and pass it to connection.execute
    // so that polymorphic arguments logic is there in one place
    if (typeof values === 'function') {
      cb = values;
      values = [];
    }
    this._withConnection(sql, (err, conn, done) => {
      if (err) {
        return cb(err);
      }
      try {
        let unusable = false;
        conn
          .execute(sql, values, (err, rows, fields) => {
            unusable = isReadOnlyError(err);
            cb(err, rows, fields);
          })
          .once('end', () => {
            done(unusable);
          });
      } catch (e) {
        done(false);
        return cb(e);
      }
    });
  }

  _removeConnection(connection) {
    this._removeShared(connection);
    // Remove connection from all connections
    spliceConnection(this._allConnections, connection);
    // Remove connection from free connections
    spliceConnection(this._freeConnections, connection);
    this.releaseConnection(connection);
  }

  _removeIdleTimeoutConnections() {
    if (this._removeIdleTimeoutConnectionsTimer) {
      clearTimeout(this._removeIdleTimeoutConnectionsTimer);
    }

    this._removeIdleTimeoutConnectionsTimer = setTimeout(() => {
      try {
        while (
          this._freeConnections.length > this.config.maxIdle ||
          (this._freeConnections.length > 0 &&
            Date.now() - this._freeConnections.get(0).lastActiveTime >
              this.config.idleTimeout)
        ) {
          if (this.config.connectionConfig.gracefulEnd) {
            this._freeConnections.get(0).end();
          } else {
            this._freeConnections.get(0).destroy();
          }
        }
      } finally {
        this._removeIdleTimeoutConnections();
      }
    }, 1000);
  }

  format(sql, values) {
    return SqlString.format(
      sql,
      values,
      this.config.connectionConfig.stringifyObjects,
      this.config.connectionConfig.timezone,
      configuredSqlMode(this.config.connectionConfig)
    );
  }

  escape(value) {
    return SqlString.escape(
      value,
      this.config.connectionConfig.stringifyObjects,
      this.config.connectionConfig.timezone,
      configuredSqlMode(this.config.connectionConfig)
    );
  }

  escapeId(value) {
    return SqlString.escapeId(value, false);
  }
}

module.exports = BasePool;
