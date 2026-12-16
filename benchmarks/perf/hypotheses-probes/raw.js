'use strict';

// A login through mysql2, then raw protocol access to the same socket.
const mysql = require('../../../promise.js');

class Raw {
  static async open(options) {
    const c = await mysql.createConnection({
      host: '127.0.0.1',
      user: 'root',
      database: 'test',
      ...options,
    });
    return new Raw(c.connection);
  }

  constructor(connection) {
    this.connection = connection;
    this.stream = connection.stream;
    this.stream.removeAllListeners('data');
    this.packets = [];
    this.waiting = null;
    this.rest = Buffer.alloc(0);
    this.closed = false;
    connection.on('error', () => {});
    this.stream.on('data', (d) => {
      this.rest = Buffer.concat([this.rest, d]);
      while (this.rest.length >= 4) {
        const n = this.rest.readUIntLE(0, 3);
        if (this.rest.length < n + 4) break;
        this.packets.push(this.rest.subarray(4, n + 4));
        this.rest = this.rest.subarray(n + 4);
      }
      this.wake();
    });
    this.stream.on('close', () => {
      this.closed = true;
      this.wake();
    });
  }

  wake() {
    const w = this.waiting;
    this.waiting = null;
    if (w) w();
  }

  async packet() {
    while (!this.packets.length) {
      if (this.closed) throw new Error('connection closed');
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('reply timeout')), 4000);
        this.waiting = () => {
          clearTimeout(t);
          resolve();
        };
      });
    }
    return this.packets.shift();
  }

  static command(body) {
    const b = Buffer.alloc(4 + body.length);
    b.writeUIntLE(body.length, 0, 3);
    body.copy(b, 4);
    return b;
  }

  static prepare(sql) {
    return Raw.command(Buffer.concat([Buffer.from([0x16]), Buffer.from(sql)]));
  }

  // every value is bound as a VARCHAR
  execute(id, values = []) {
    const attributes = Boolean(
      this.connection.serverCapabilityFlags &
      this.connection.config.clientFlags &
      (1 << 27)
    );
    const head = Buffer.alloc(10);
    head[0] = 0x17;
    head.writeUInt32LE(id, 1);
    head[5] = attributes ? 8 : 0;
    head.writeUInt32LE(1, 6);
    const parts = [head];
    if (values.length || attributes) {
      if (attributes) parts.push(Buffer.from([values.length]));
      if (values.length) {
        parts.push(Buffer.alloc((values.length + 7) >> 3), Buffer.from([1]));
        for (let i = 0; i < values.length; i++)
          parts.push(Buffer.from(attributes ? [0xfd, 0, 0] : [0xfd, 0]));
        for (const v of values) {
          const s = Buffer.from(String(v));
          parts.push(Buffer.from([s.length]), s);
        }
      }
    }
    return Raw.command(Buffer.concat(parts));
  }

  static error(p) {
    return {
      errno: p.readUInt16LE(1),
      message: p.subarray(9).toString().slice(0, 70),
    };
  }

  async prepareReply() {
    const p = await this.packet();
    if (p[0] === 0xff) return Raw.error(p);
    const out = {
      id: p.readUInt32LE(1),
      columns: p.readUInt16LE(5),
      params: p.readUInt16LE(7),
    };
    for (const n of [out.params, out.columns])
      if (n) for (let i = 0; i <= n; i++) await this.packet();
    return out;
  }

  async reply() {
    const p = await this.packet();
    if (p[0] === 0xff) return Raw.error(p);
    if (p[0] === 0) return { ok: true };
    const columns = p[0];
    for (let i = 0; i <= columns; i++) await this.packet();
    const rows = [];
    for (;;) {
      const r = await this.packet();
      if (r[0] === 0xff) return Raw.error(r);
      if (r[0] === 0xfe && r.length < 9) {
        const status = r.readUInt16LE(3);
        const result = { rows };
        // a CALL is followed by further results
        if (status & 8) result.more = await this.reply();
        return result;
      }
      rows.push(r.toString('latin1').replace(/[^\x20-\x7e]/g, '.'));
    }
  }

  async query(sql) {
    const attributes =
      this.connection.serverCapabilityFlags &
      this.connection.config.clientFlags &
      (1 << 27);
    this.stream.write(
      Raw.command(
        Buffer.concat([
          Buffer.from(attributes ? [3, 0, 1] : [3]),
          Buffer.from(sql),
        ])
      )
    );
    return this.reply();
  }

  async simple(code) {
    this.stream.write(Raw.command(Buffer.from([code])));
    return this.reply();
  }

  async prepareExecute(sql, id, values) {
    this.stream.write(
      Buffer.concat([Raw.prepare(sql), this.execute(id, values)])
    );
    const prepared = await this.prepareReply();
    return { prepared, executed: await this.reply() };
  }

  async prepareOnly(sql) {
    this.stream.write(Raw.prepare(sql));
    return this.prepareReply();
  }

  closeStatement(id) {
    const b = Buffer.alloc(5);
    b[0] = 0x19;
    b.writeUInt32LE(id, 1);
    this.stream.write(Raw.command(b));
  }

  destroy() {
    this.stream.destroy();
  }
}

module.exports = Raw;
