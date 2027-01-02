# Changelog

## [3.27.1](https://github.com/sidorares/node-mysql2/compare/v3.27.0...v3.27.1) (2027-01-02)


### Bug Fixes

* accept UTC as a timezone ([#4854](https://github.com/sidorares/node-mysql2/issues/4854)) ([81dc49f](https://github.com/sidorares/node-mysql2/commit/81dc49f564a511f75b1135870387a867f1bd28bd))
* bind a BigInt for a BIT placeholder as an integer ([#4798](https://github.com/sidorares/node-mysql2/issues/4798)) ([0dcb752](https://github.com/sidorares/node-mysql2/commit/0dcb752ac1f8630af9d42eb28c45bff6241c07c1))
* bind an invalid Date as NULL in execute() ([#4852](https://github.com/sidorares/node-mysql2/issues/4852)) ([d5e0357](https://github.com/sidorares/node-mysql2/commit/d5e03572e450f1c3a2567c3c8a5026e5b1328b8e))
* **binlog:** pass an explicit encoding to every binlog string read and write ([#4800](https://github.com/sidorares/node-mysql2/issues/4800)) ([b494633](https://github.com/sidorares/node-mysql2/commit/b494633e6efc65273756929bf731f92eb3f106df))
* **binlog:** read query event status variables and XID events by their wire layout ([#4799](https://github.com/sidorares/node-mysql2/issues/4799)) ([4cd86ea](https://github.com/sidorares/node-mysql2/commit/4cd86ea18823fe8b7443de1ccc644aa7cbf98dea))
* **binlog:** stream binlogs written with binlog_checksum=CRC32 ([#4809](https://github.com/sidorares/node-mysql2/issues/4809)) ([30fe9ea](https://github.com/sidorares/node-mysql2/commit/30fe9eab70f2e2b17aaf13e90a1ce52fda8f336d))
* connect from the address given in `localAddress` ([#4877](https://github.com/sidorares/node-mysql2/issues/4877)) ([8ac6495](https://github.com/sidorares/node-mysql2/commit/8ac6495cb4756a24b249bba2fb9fcff781a1cf5b))
* **promise:** expose the current connection state ([#4864](https://github.com/sidorares/node-mysql2/issues/4864)) ([1e21beb](https://github.com/sidorares/node-mysql2/commit/1e21beb6a76c0ad8d1c56005bb39a4b86d242740))
* send TypedParameter.DATE() in the 4-byte date form ([#4849](https://github.com/sidorares/node-mysql2/issues/4849)) ([ccc3f22](https://github.com/sidorares/node-mysql2/commit/ccc3f22269ff5d301d75bff9f9e551e7956ea8c5))
* **stream:** include the result set index on fields and OK packets ([#4859](https://github.com/sidorares/node-mysql2/issues/4859)) ([a781a04](https://github.com/sidorares/node-mysql2/commit/a781a04ae43a5ca4a0ca358d750508f3a307a799))
* **typings:** expose metadata on callback prepared statements ([#4860](https://github.com/sidorares/node-mysql2/issues/4860)) ([86bcbd5](https://github.com/sidorares/node-mysql2/commit/86bcbd5ffc1b780d70d0d062d06adc0d69e38bf3))


### Performance Improvements

* **connect:** share the DNS lookup in flight between connections to the same host ([#4814](https://github.com/sidorares/node-mysql2/issues/4814)) ([a3b95ba](https://github.com/sidorares/node-mysql2/commit/a3b95ba8b7fa14c61004269c1881c25392a900df))

## [3.27.0](https://github.com/sidorares/node-mysql2/compare/v3.26.7...v3.27.0) (2026-12-15)


### Features

* opt-in command pipelining per connection ([#4707](https://github.com/sidorares/node-mysql2/issues/4707)) ([0543790](https://github.com/sidorares/node-mysql2/commit/0543790779d4a3613c129d2ddee4627381ca3143))


### Bug Fixes

* **changeUser:** respect explicit passwords instead of inheriting the previous ones ([#4782](https://github.com/sidorares/node-mysql2/issues/4782)) ([1433343](https://github.com/sidorares/node-mysql2/commit/14333436b7e33995a1840d376d1cc3f389e7bbdd))
* **pool-cluster:** report unavailable node errors asynchronously ([#4781](https://github.com/sidorares/node-mysql2/issues/4781)) ([f4ddbde](https://github.com/sidorares/node-mysql2/commit/f4ddbde0599ebbb7b4a42f3069f093be99bae109))
* **pool:** call back without an error when ending a closed pool ([#4793](https://github.com/sidorares/node-mysql2/issues/4793)) ([da55049](https://github.com/sidorares/node-mysql2/commit/da55049dcd0253c4d3226f94f6767c8f9aa5456c))
* **query:** fail only the query whose attributes cannot be encoded ([#4789](https://github.com/sidorares/node-mysql2/issues/4789)) ([acb7263](https://github.com/sidorares/node-mysql2/commit/acb72635bace681255294621dd9ea7bba84dfc1d))
* run synchronously completing commands in a loop ([#4790](https://github.com/sidorares/node-mysql2/issues/4790)) ([9f87337](https://github.com/sidorares/node-mysql2/commit/9f8733779e3a1bc7f801eaf715a0036c91e49f62))
* **typings:** allow indexing Types with FieldPacket.type ([#4582](https://github.com/sidorares/node-mysql2/issues/4582)) ([266bcef](https://github.com/sidorares/node-mysql2/commit/266bcefac153798dfe816372c11bfe7576c147ba)), closes [#3279](https://github.com/sidorares/node-mysql2/issues/3279)

## [3.26.7](https://github.com/sidorares/node-mysql2/compare/v3.26.6...v3.26.7) (2026-12-14)


### Bug Fixes

* **connection:** allow createQuery() without a config ([#4743](https://github.com/sidorares/node-mysql2/issues/4743)) ([53db633](https://github.com/sidorares/node-mysql2/commit/53db6336d9964f55f8007d21ec4fa0f510c450c6))
* honor per-query date and big number options set to false ([#4778](https://github.com/sidorares/node-mysql2/issues/4778)) ([53f845c](https://github.com/sidorares/node-mysql2/commit/53f845c3b470dbddf705202d7cb012286bf6d09c))
* keep connection attributes after changeUser ([#4777](https://github.com/sidorares/node-mysql2/issues/4777)) ([598d04e](https://github.com/sidorares/node-mysql2/commit/598d04efd5cfb4f7a472e965f79ce632d027f324))
* parse nested geometry collections without recursion ([#4788](https://github.com/sidorares/node-mysql2/issues/4788)) ([c82bd5b](https://github.com/sidorares/node-mysql2/commit/c82bd5b5d20fc7a0ff814ba24bd0e63c097a9aff))
* **pool:** defer the queue limit error and set the mysqljs error codes ([#4776](https://github.com/sidorares/node-mysql2/issues/4776)) ([853a2a9](https://github.com/sidorares/node-mysql2/commit/853a2a93c39e861a5ee3398283598be4833fffa2))

## [3.26.6](https://github.com/sidorares/node-mysql2/compare/v3.26.5...v3.26.6) (2026-12-10)


### Bug Fixes

* support session state change tracking ([#4772](https://github.com/sidorares/node-mysql2/issues/4772)) ([8417be5](https://github.com/sidorares/node-mysql2/commit/8417be540739d07daed986c6472b373bc55a3007))


### Performance Improvements

* **compression:** inflate each compressed packet in a single zlib pass ([#4775](https://github.com/sidorares/node-mysql2/issues/4775)) ([db3639d](https://github.com/sidorares/node-mysql2/commit/db3639da02e6a22b2dc98487ba0d457f6ea1892e))

## [3.26.5](https://github.com/sidorares/node-mysql2/compare/v3.26.4...v3.26.5) (2026-12-09)


### Bug Fixes

* **security:** cap the size of packets received from the server ([642e916](https://github.com/sidorares/node-mysql2/commit/642e91660a8dfc611f069fb0e53cf04238a65026))
* support collations with an id above 255 ([#4765](https://github.com/sidorares/node-mysql2/issues/4765)) ([421a5bd](https://github.com/sidorares/node-mysql2/commit/421a5bdadda441c543b1199012c9a3b45ab34c8a))
* **typeCast:** only warn about BINARY JSON when the column charset is binary ([#4758](https://github.com/sidorares/node-mysql2/issues/4758)) ([3bbd289](https://github.com/sidorares/node-mysql2/commit/3bbd289acece79d64ff7f1e5d0944a54924f22b2))

## [3.26.4](https://github.com/sidorares/node-mysql2/compare/v3.26.3...v3.26.4) (2026-12-09)


### Bug Fixes

* **security:** wait for authCallback before dispatching client commands ([6e46a5b](https://github.com/sidorares/node-mysql2/commit/6e46a5bc1abf3d08e6eb8a89d32f2eb7a96ab25b))

## [3.26.3](https://github.com/sidorares/node-mysql2/compare/v3.26.2...v3.26.3) (2026-12-09)


### Bug Fixes

* move past a DATE value of unexpected length ([6ccd9a4](https://github.com/sidorares/node-mysql2/commit/6ccd9a49dc511557c52b17d4ac16da02964a5015))
* **security:** reject packet values that run past the end of their packet ([3fcc4aa](https://github.com/sidorares/node-mysql2/commit/3fcc4aae1d1076870a1f72aa06b962de7b4ce925))

## [3.26.2](https://github.com/sidorares/node-mysql2/compare/v3.26.1...v3.26.2) (2026-12-09)


### Bug Fixes

* expose `Types`, `Charsets`, `CharsetToEncoding` and `TypedParameter` as ESM named exports ([#4755](https://github.com/sidorares/node-mysql2/issues/4755)) ([3fa7968](https://github.com/sidorares/node-mysql2/commit/3fa7968e7aab68dcf5e0cc7540896aa5025b813e))
* **security:** only treat own table keys as existing in nestTables rows ([7fef25b](https://github.com/sidorares/node-mysql2/commit/7fef25b6fb8b859b29a3a252475475bc01a91a79))
* **security:** read the client charset back when it may be stale ([66f19c9](https://github.com/sidorares/node-mysql2/commit/66f19c902dbea68146065129856228b33c88d081))

## [3.26.1](https://github.com/sidorares/node-mysql2/compare/v3.26.0...v3.26.1) (2026-12-03)


### Bug Fixes

* **compression:** check packet order on compressed packets, not inner ones ([#4749](https://github.com/sidorares/node-mysql2/issues/4749)) ([e14945a](https://github.com/sidorares/node-mysql2/commit/e14945a86a22e2bb2c8f8378bd1c737c65110061)), closes [#778](https://github.com/sidorares/node-mysql2/issues/778)
* **compression:** stop "packets out of order" warnings after sending 16MB or more ([#4747](https://github.com/sidorares/node-mysql2/issues/4747)) ([68b64e3](https://github.com/sidorares/node-mysql2/commit/68b64e3d6976ddfbe75245e1060329af0e9d1148)), closes [#4746](https://github.com/sidorares/node-mysql2/issues/4746)
* **pool-cluster:** use the pool's rowsAsArray and infileStreamFactory in query() ([#4731](https://github.com/sidorares/node-mysql2/issues/4731)) ([233f699](https://github.com/sidorares/node-mysql2/commit/233f6995ee1e8222eedc918cee1bcaaebf113216))
* **promise:** remove PoolCluster query() and execute(), which always reject ([#4736](https://github.com/sidorares/node-mysql2/issues/4736)) ([88f603b](https://github.com/sidorares/node-mysql2/commit/88f603bf23d0fec96d90f0ec903af4a35c43f027))

## [3.26.0](https://github.com/sidorares/node-mysql2/compare/v3.25.0...v3.26.0) (2026-11-30)


### Features

* require opt-in to retrieve the server RSA public key without TLS ([cdf1b82](https://github.com/sidorares/node-mysql2/commit/cdf1b82e4a454405cf2bf7ffc8404228e4cd8963))


### Bug Fixes

* keep escaped SQL intact on non-UTF-8 connection charsets ([4bd4699](https://github.com/sidorares/node-mysql2/commit/4bd46999e1d2342b7e1406be26d0cdbb5270210b))
* **ssl:** reject plaintext packets before the TLS handshake completes ([abcf681](https://github.com/sidorares/node-mysql2/commit/abcf681ab305f4075d6c7b7bc07129cd86040f55))


### Performance Improvements

* **benchmarks:** add real-world benchmark harness for Node, Bun and Bun.SQL ([#4712](https://github.com/sidorares/node-mysql2/issues/4712)) ([b7806f1](https://github.com/sidorares/node-mysql2/commit/b7806f11b4fd9b17a514a4fc1bd07eba1112a832))

## [3.25.0](https://github.com/sidorares/node-mysql2/compare/v3.24.6...v3.25.0) (2026-11-29)


### Features

* always escape for the `NO_BACKSLASH_ESCAPES` SQL mode with the `noBackslashEscapes` option ([#4718](https://github.com/sidorares/node-mysql2/issues/4718)) ([782afb9](https://github.com/sidorares/node-mysql2/commit/782afb9920b12de4091e68db13743e562f7bc5e5))
* expand an object marked in placeholders ([#4669](https://github.com/sidorares/node-mysql2/issues/4669)) ([f0feca2](https://github.com/sidorares/node-mysql2/commit/f0feca211bcb5d63b3dc9c25fba875e7bbe50ab5))
* read named placeholders with SQL Escaper, following the SQL mode ([#4719](https://github.com/sidorares/node-mysql2/issues/4719)) ([78884e2](https://github.com/sidorares/node-mysql2/commit/78884e281ad6137182d6ab1cfd9ec23a19a8055f))
* reject excess prepared-statement bind parameters ([#4591](https://github.com/sidorares/node-mysql2/issues/4591)) ([9906f1e](https://github.com/sidorares/node-mysql2/commit/9906f1e2a7c55b75cd80b15e1b577295f0e58199)), closes [#4589](https://github.com/sidorares/node-mysql2/issues/4589)
* require the columns `expand()` may expand ([#4720](https://github.com/sidorares/node-mysql2/issues/4720)) ([539ac50](https://github.com/sidorares/node-mysql2/commit/539ac5018cfb3358e386cf086a8fbaa763a5b35c))
* **ssl:** forward ecdhCurve, sigalgs, secureOptions, pfx and crl to the secure context ([#4711](https://github.com/sidorares/node-mysql2/issues/4711)) ([d96287a](https://github.com/sidorares/node-mysql2/commit/d96287a45d6cc6afd0760df019df5130ff546eb8)), closes [#2394](https://github.com/sidorares/node-mysql2/issues/2394)


### Bug Fixes

* bind a plain Uint8Array parameter as BLOB ([#4676](https://github.com/sidorares/node-mysql2/issues/4676)) ([3df8fc4](https://github.com/sidorares/node-mysql2/commit/3df8fc44ffb2e0377b28534999c963cd543c56f1))
* bind typed array and DataView parameters as the bytes they view ([#4679](https://github.com/sidorares/node-mysql2/issues/4679)) ([8b62839](https://github.com/sidorares/node-mysql2/commit/8b62839efd7965c9c28fda84688476ea00565ed8))
* **config:** check own properties in getSSLProfile and getCharsetNumber ([#4694](https://github.com/sidorares/node-mysql2/issues/4694)) ([727c412](https://github.com/sidorares/node-mysql2/commit/727c4120ad0ca192a7fca8a44d237986be472cd9))
* consume the response after a LOCAL INFILE failure ([#4661](https://github.com/sidorares/node-mysql2/issues/4661)) ([a7839ff](https://github.com/sidorares/node-mysql2/commit/a7839ffdebb4efee1219969049f34cfe677b8f51))
* decode MariaDB JSON in binary columns as UTF-8 ([#4663](https://github.com/sidorares/node-mysql2/issues/4663)) ([25c88d2](https://github.com/sidorares/node-mysql2/commit/25c88d2dc42b76d6318378b55a69c1b1ffa354d9))
* encode JSON objects with shadowed constructors ([#4688](https://github.com/sidorares/node-mysql2/issues/4688)) ([da0f872](https://github.com/sidorares/node-mysql2/commit/da0f872bc112ae21e453d81d383118153baad0c9))
* escape values for the session's `NO_BACKSLASH_ESCAPES` SQL mode ([#4684](https://github.com/sidorares/node-mysql2/issues/4684)) ([ef0dfa4](https://github.com/sidorares/node-mysql2/commit/ef0dfa494a4fd30d82fa8ce5af3d2e46049d85ea))
* honor per-query decimalNumbers and jsonStrings ([#4675](https://github.com/sidorares/node-mysql2/issues/4675)) ([a1234e6](https://github.com/sidorares/node-mysql2/commit/a1234e65e53f87494fc72fefd403c5982f5a2a76))
* keep a date or time's fraction digits under execute ([#4677](https://github.com/sidorares/node-mysql2/issues/4677)) ([51bc44d](https://github.com/sidorares/node-mysql2/commit/51bc44daab1db222aa9a46702bef78047d27c6a3))
* keep manually prepared statements out of the execute() cache ([#4715](https://github.com/sidorares/node-mysql2/issues/4715)) ([9635b34](https://github.com/sidorares/node-mysql2/commit/9635b344164955a90aa354ad4b466b3839ca9940))
* map hp8 to hproman8 and reject charsets without a matching encoder ([#4704](https://github.com/sidorares/node-mysql2/issues/4704)) ([ef31454](https://github.com/sidorares/node-mysql2/commit/ef31454fba83e0c8c7e0072f86bbbaa9aef844d8))
* only announce client capabilities that the server supports ([#4626](https://github.com/sidorares/node-mysql2/issues/4626)) ([f4f9714](https://github.com/sidorares/node-mysql2/commit/f4f971402e8158d4133dc64fd0ae0e8e1b39f2a3))
* **packets:** trim server TIME fractions in linear time ([#4716](https://github.com/sidorares/node-mysql2/issues/4716)) ([190870a](https://github.com/sidorares/node-mysql2/commit/190870a9c96e14628bf1443643720e46649a6f65))
* parse 16 and 17 digit floats like parseFloat ([#4687](https://github.com/sidorares/node-mysql2/issues/4687)) ([bd144d5](https://github.com/sidorares/node-mysql2/commit/bd144d54cbed483c1b03a81f7bd20edfbb1cf3a1))
* parse the flags option without a backtracking regular expression ([#4714](https://github.com/sidorares/node-mysql2/issues/4714)) ([ca2deb9](https://github.com/sidorares/node-mysql2/commit/ca2deb985f9606715c21239650fb317ef28734a1))
* **pool-cluster:** report query formatting errors instead of crashing ([#4717](https://github.com/sidorares/node-mysql2/issues/4717)) ([12c933e](https://github.com/sidorares/node-mysql2/commit/12c933eb8e05d45dcd079bfd47a062ed1edf5ae3))
* reject bind parameters that have no encoding ([#4690](https://github.com/sidorares/node-mysql2/issues/4690)) ([8e9cf2e](https://github.com/sidorares/node-mysql2/commit/8e9cf2e147858729b5268293b40beade8efb7f70))
* release a LOCAL INFILE stream when its load ends ([#4685](https://github.com/sidorares/node-mysql2/issues/4685)) ([f11f669](https://github.com/sidorares/node-mysql2/commit/f11f669c98f6fc7e31dc5e51a291b3cf7b86450d))
* resolve the connection typeCast before the parser cache key ([#4681](https://github.com/sidorares/node-mysql2/issues/4681)) ([4cc59ff](https://github.com/sidorares/node-mysql2/commit/4cc59ff99c7c23071d4709c8e6b767fdbe7051ed))
* typeCast false under execute, a throwing typeCast, and static parser parity ([#4683](https://github.com/sidorares/node-mysql2/issues/4683)) ([b39481f](https://github.com/sidorares/node-mysql2/commit/b39481fe8b1bbbe310adcc20aa28611434acadf6))


### Performance Improvements

* build date and time strings without arrays ([#4682](https://github.com/sidorares/node-mysql2/issues/4682)) ([f2bdc77](https://github.com/sidorares/node-mysql2/commit/f2bdc77f46fbec9b160f057b5dcd49dc3f808790))
* grow the prepared statement cache on demand ([#4710](https://github.com/sidorares/node-mysql2/issues/4710)) ([186505d](https://github.com/sidorares/node-mysql2/commit/186505d2bd01f3564a67f6917515747769d1709c)), closes [#4708](https://github.com/sidorares/node-mysql2/issues/4708)
* skip Long for safe BIGINT strings and reuse binary typeCast fields ([#4678](https://github.com/sidorares/node-mysql2/issues/4678)) ([caf5c5b](https://github.com/sidorares/node-mysql2/commit/caf5c5bbaaff60a6d16504296d03f2f81ecbc98e))

## [3.24.6](https://github.com/sidorares/node-mysql2/compare/v3.24.5...v3.24.6) (2026-10-13)


### Bug Fixes

* allocate a new LOCAL INFILE terminator packet per write ([#4580](https://github.com/sidorares/node-mysql2/issues/4580)) ([8c068ef](https://github.com/sidorares/node-mysql2/commit/8c068efa427f1a6afef250beda6716b8520f07d9)), closes [#4568](https://github.com/sidorares/node-mysql2/issues/4568)

## [3.24.5](https://github.com/sidorares/node-mysql2/compare/v3.24.4...v3.24.5) (2026-09-29)


### Bug Fixes

* strip the brackets from an IPv6 host in a connection URI ([#4570](https://github.com/sidorares/node-mysql2/issues/4570)) ([b1c39c8](https://github.com/sidorares/node-mysql2/commit/b1c39c88a743df6b9bbe73703c9da29eba067204))

## [3.24.4](https://github.com/sidorares/node-mysql2/compare/v3.24.3...v3.24.4) (2026-09-07)


### Performance Improvements

* per-query overhead, local dates, short strings, TLS context and compression ([#4522](https://github.com/sidorares/node-mysql2/issues/4522)) ([2387daf](https://github.com/sidorares/node-mysql2/commit/2387daf8dc8403783f4238aef4ba22e103cc2fec))
* reuse TLS sessions across connections to the same server ([#4529](https://github.com/sidorares/node-mysql2/issues/4529)) ([9178c82](https://github.com/sidorares/node-mysql2/commit/9178c824cf4a7c04c0e04b0586661c56b694056f))

## [3.24.3](https://github.com/sidorares/node-mysql2/compare/v3.24.2...v3.24.3) (2026-09-01)


### Bug Fixes

* **typings:** PoolCluster node events emit a string nodeId ([#4513](https://github.com/sidorares/node-mysql2/issues/4513)) ([1281e1e](https://github.com/sidorares/node-mysql2/commit/1281e1eab672b2bde0b859efa38be5ed5a6946a5))

## [3.24.2](https://github.com/sidorares/node-mysql2/compare/v3.24.1...v3.24.2) (2026-08-24)


### Bug Fixes

* correct length-coded number size for the 3-byte range ([#4500](https://github.com/sidorares/node-mysql2/issues/4500)) ([de56272](https://github.com/sidorares/node-mysql2/commit/de5627288bc76be4ec92a8f08796b2814d26e8aa))
* **promise:** honour `trace: false` on every promise-API method ([#4502](https://github.com/sidorares/node-mysql2/issues/4502)) ([1dcd8ef](https://github.com/sidorares/node-mysql2/commit/1dcd8efe6c2a7079d3cc1db92e7a94008b7ed5b9)), closes [#4501](https://github.com/sidorares/node-mysql2/issues/4501)

## [3.24.1](https://github.com/sidorares/node-mysql2/compare/v3.24.0...v3.24.1) (2026-08-24)


### Performance Improvements

* single-pass utf8 string encoding for outgoing packets ([#4495](https://github.com/sidorares/node-mysql2/issues/4495)) ([183e947](https://github.com/sidorares/node-mysql2/commit/183e947e753c6bdd1a0c1d2db84ed6ae2e3000af))

## [3.24.0](https://github.com/sidorares/node-mysql2/compare/v3.23.4...v3.24.0) (2026-08-23)


### Features

* typed parameters, and adopt integer types the server reports ([#4488](https://github.com/sidorares/node-mysql2/issues/4488)) ([8ec20f1](https://github.com/sidorares/node-mysql2/commit/8ec20f1fa6348b2edd2402e9b7f301d99e2b9b98))


### Bug Fixes

* zero dates come back as "undefined 00:00:00" with dateStrings ([#4491](https://github.com/sidorares/node-mysql2/issues/4491)) ([5bf7bda](https://github.com/sidorares/node-mysql2/commit/5bf7bda73cca5bbea4cdcd27ad8223a10ae41ecf))


### Performance Improvements

* remove per-query and per-row allocation hotspots ([#4486](https://github.com/sidorares/node-mysql2/issues/4486)) ([c86fe5a](https://github.com/sidorares/node-mysql2/commit/c86fe5a721048a5419e775e3d6ce2defec14a774))
* serialize COM_STMT_EXECUTE in a single exact-size pass ([#4494](https://github.com/sidorares/node-mysql2/issues/4494)) ([f3a60bc](https://github.com/sidorares/node-mysql2/commit/f3a60bca1f1b29634e8956116784bfd6e0ab2db6))

## [3.23.4](https://github.com/sidorares/node-mysql2/compare/v3.23.3...v3.23.4) (2026-08-19)


### Bug Fixes

* keep leading zeros in TIME fractional seconds ([#4481](https://github.com/sidorares/node-mysql2/issues/4481)) ([3cccf4a](https://github.com/sidorares/node-mysql2/commit/3cccf4ab27218f4a16ccb256842a41e4bb3f03b6))
* **typings:** align callback Pool and PoolConnection types with runtime ([#4478](https://github.com/sidorares/node-mysql2/issues/4478)) ([8b1f829](https://github.com/sidorares/node-mysql2/commit/8b1f829d3706404ab372cf97bd77ebcf86578d97))

## [3.23.3](https://github.com/sidorares/node-mysql2/compare/v3.23.2...v3.23.3) (2026-08-10)


### Bug Fixes

* honor query-level `namedPlaceholders` as `false` ([#4460](https://github.com/sidorares/node-mysql2/issues/4460)) ([20f732b](https://github.com/sidorares/node-mysql2/commit/20f732bbcb33b2e2d184130b94424b20c3745a50))
* keep connectTimeout active until the handshake completes ([#4458](https://github.com/sidorares/node-mysql2/issues/4458)) ([508a731](https://github.com/sidorares/node-mysql2/commit/508a731eb077f6eba1a794a2e3506f04226a4f21))
* **pool:** give each pooled connection its own config copy ([#4473](https://github.com/sidorares/node-mysql2/issues/4473)) ([361d232](https://github.com/sidorares/node-mysql2/commit/361d232c4b6bd3afd048427da0c4af012488d031))
* **pool:** propagate query dispatch errors instead of throwing ([#4459](https://github.com/sidorares/node-mysql2/issues/4459)) ([7ce6943](https://github.com/sidorares/node-mysql2/commit/7ce69431a06ed8d36903f4dde94f8062367349ea))
* replace `denque` with a local ring buffer queue ([#4472](https://github.com/sidorares/node-mysql2/issues/4472)) ([88f3d9e](https://github.com/sidorares/node-mysql2/commit/88f3d9e87dd60398ed9a82e97e66ad72a9810ae8))

## [3.23.2](https://github.com/sidorares/node-mysql2/compare/v3.23.1...v3.23.2) (2026-07-27)


### Bug Fixes

* correct connectAttributes typo in ChangeUser packet ([#4423](https://github.com/sidorares/node-mysql2/issues/4423)) ([f64ce07](https://github.com/sidorares/node-mysql2/commit/f64ce07b5e143a50094b1be72faffea4a3baed28)), closes [#2140](https://github.com/sidorares/node-mysql2/issues/2140)
* don't leave a failed `execute` as the active command ([#4425](https://github.com/sidorares/node-mysql2/issues/4425)) ([fbd64b6](https://github.com/sidorares/node-mysql2/commit/fbd64b6683a432c7d1c1e79cf1c3317f2916cd17))

## [3.23.1](https://github.com/sidorares/node-mysql2/compare/v3.23.0...v3.23.1) (2026-07-19)


### Bug Fixes

* **security:** fix unbounded decompression of server-supplied compressed packets, reported by alanturing881 ([7c48343](https://github.com/sidorares/node-mysql2/commit/7c48343c95ecc80d30d6ebfa67875947b7d848d2))
* **parser:** call typeCast for NULL values in the binary protocol ([#4394](https://github.com/sidorares/node-mysql2/issues/4394)) ([01f1092](https://github.com/sidorares/node-mysql2/commit/01f10926baec7dffd73629feebbb56e98e616782))

## [3.23.0](https://github.com/sidorares/node-mysql2/compare/v3.22.6...v3.23.0) (2026-07-13)


### Features

* return unsafe integers inside JSON columns as exact strings with supportBigNumbers ([#4388](https://github.com/sidorares/node-mysql2/issues/4388)) ([a26ff14](https://github.com/sidorares/node-mysql2/commit/a26ff14089c093d28522acf7bd8d7dbb827ae0cc))
* **sql-escaper:** add Temporal support when escaping values ([#4392](https://github.com/sidorares/node-mysql2/issues/4392)) ([6b933f6](https://github.com/sidorares/node-mysql2/commit/6b933f6d248b8fb5f3004d85d9562e9f5abdd16f))
* support MariaDB data types (UUID, INET4, INET6, VECTOR, JSON) via extended type metadata; run CI against MariaDB ([#4373](https://github.com/sidorares/node-mysql2/issues/4373)) ([5034e57](https://github.com/sidorares/node-mysql2/commit/5034e5771929ce7499f6257035600dc88a442c71))

## [3.22.6](https://github.com/sidorares/node-mysql2/compare/v3.22.5...v3.22.6) (2026-07-07)


### Bug Fixes

* **sql-escaper:** resolve multi statement and expand object regressions ([#4380](https://github.com/sidorares/node-mysql2/issues/4380)) ([1b927a9](https://github.com/sidorares/node-mysql2/commit/1b927a92c1c0e59b00d3552786215fe249ef550f))

## [3.22.5](https://github.com/sidorares/node-mysql2/compare/v3.22.4...v3.22.5) (2026-06-06)


### Bug Fixes

* keep 00:00:00 time for TIMESTAMP in binary protocol with dateStrings ([#4327](https://github.com/sidorares/node-mysql2/issues/4327)) ([2af33a1](https://github.com/sidorares/node-mysql2/commit/2af33a117ac4fdee1f87537cb876df89a02ab2aa))

## [3.22.4](https://github.com/sidorares/node-mysql2/compare/v3.22.3...v3.22.4) (2026-05-26)


### Bug Fixes

* **pool:** reject queued requests on end ([#4291](https://github.com/sidorares/node-mysql2/issues/4291)) ([fbff09c](https://github.com/sidorares/node-mysql2/commit/fbff09cb58eeae11179c05ef1ef6a07a78d53a29))

## [3.22.3](https://github.com/sidorares/node-mysql2/compare/v3.22.2...v3.22.3) (2026-04-24)


### Bug Fixes

* allow resetOnRelease in connection config validation ([#4278](https://github.com/sidorares/node-mysql2/issues/4278)) ([e72f923](https://github.com/sidorares/node-mysql2/commit/e72f923d20bcdf776ee4f29ed48c69ee47ebd483))

## [3.22.2](https://github.com/sidorares/node-mysql2/compare/v3.22.1...v3.22.2) (2026-04-21)


### Bug Fixes

* **promise:** point rejection stacks at caller for promise API ([#4267](https://github.com/sidorares/node-mysql2/issues/4267)) ([c79a3f3](https://github.com/sidorares/node-mysql2/commit/c79a3f323f2919b33a11daa2177b818f37dc7996))

## [3.22.1](https://github.com/sidorares/node-mysql2/compare/v3.22.0...v3.22.1) (2026-04-17)


### Bug Fixes

* async stack traces not pointing to correct source, regression introduced by [#4257](https://github.com/sidorares/node-mysql2/issues/4257) ([#4265](https://github.com/sidorares/node-mysql2/issues/4265)) ([5b6206c](https://github.com/sidorares/node-mysql2/commit/5b6206c8818647e4babe706778fc00dcbd9983bd))
* **packet:** return INVALID_DATE for zero dates with numeric timezone offset ([#1019](https://github.com/sidorares/node-mysql2/issues/1019)) ([#4258](https://github.com/sidorares/node-mysql2/issues/4258)) ([cb5adcc](https://github.com/sidorares/node-mysql2/commit/cb5adccb3aed07ccb25a8f8e07c2cb3ffba90dd0))

## [3.22.0](https://github.com/sidorares/node-mysql2/compare/v3.21.1...v3.22.0) (2026-04-10)


### Features

* disable mysql_clear_password plugin by default ([#4236](https://github.com/sidorares/node-mysql2/issues/4236)) ([884bec5](https://github.com/sidorares/node-mysql2/commit/884bec56288d827939d0dd3f1f4ae476fbc8dbeb)), closes [#1617](https://github.com/sidorares/node-mysql2/issues/1617)
* implement COM_RESET_CONNECTION with pool integration ([#4148](https://github.com/sidorares/node-mysql2/issues/4148)) ([49a64cc](https://github.com/sidorares/node-mysql2/commit/49a64cca26b32917ed671b3dbb4ac56d7316315b))


### Performance Improvements

* defer Error object creation to error handlers in promise wrappers ([#4257](https://github.com/sidorares/node-mysql2/issues/4257)) ([ab131de](https://github.com/sidorares/node-mysql2/commit/ab131de5611c70d7ef68b7c880ba693b47a687d2))

## [3.21.1](https://github.com/sidorares/node-mysql2/compare/v3.21.0...v3.21.1) (2026-04-09)


### Bug Fixes

* limit client flags to server capabilities ([#4227](https://github.com/sidorares/node-mysql2/issues/4227)) ([e1930b8](https://github.com/sidorares/node-mysql2/commit/e1930b80d9c80d7a482758e37305db215098c71e))
* use Number.isSafeInteger for supportBigNumbers boundary check ([#4225](https://github.com/sidorares/node-mysql2/issues/4225)) ([295264b](https://github.com/sidorares/node-mysql2/commit/295264b2df30ac4a378fd65d7d0e40911f70d184))

## [3.21.0](https://github.com/sidorares/node-mysql2/compare/v3.20.0...v3.21.0) (2026-04-09)


### Features

* add support for query attributes ([#4223](https://github.com/sidorares/node-mysql2/issues/4223)) ([d732f78](https://github.com/sidorares/node-mysql2/commit/d732f78088b6fbe1d7454224035f1533cdc103da))
* **types:** export ExecuteValues and QueryValues from entry point ([9fafd6f](https://github.com/sidorares/node-mysql2/commit/9fafd6f7a84f057371bcc77663de224e1e8b82fc))

## [3.20.0](https://github.com/sidorares/node-mysql2/compare/v3.19.1...v3.20.0) (2026-03-15)


### Features

* add TracingChannel support for native APM instrumentation ([#4178](https://github.com/sidorares/node-mysql2/issues/4178)) ([c06afc2](https://github.com/sidorares/node-mysql2/commit/c06afc254d3201b65c644b6cfc03f54e1edc5114))


### Bug Fixes

* explicitly specify  in auth plugins ([#4175](https://github.com/sidorares/node-mysql2/issues/4175)) ([#4187](https://github.com/sidorares/node-mysql2/issues/4187)) ([5ac5563](https://github.com/sidorares/node-mysql2/commit/5ac5563c8c7d59da358e3f4ddbde2921eb5e0741))
* prevent double release from corrupting the connection pool ([#4186](https://github.com/sidorares/node-mysql2/issues/4186)) ([7e57db6](https://github.com/sidorares/node-mysql2/commit/7e57db62f47b8bb968c15fb1ba0402927d47015a))
* restore `PoolConnection` as subclass of `Connection` ([#4183](https://github.com/sidorares/node-mysql2/issues/4183)) ([97855a6](https://github.com/sidorares/node-mysql2/commit/97855a603d9e5472c292d732af68ca6aa8cc350d))

## [3.19.1](https://github.com/sidorares/node-mysql2/compare/v3.19.0...v3.19.1) (2026-03-09)


### Bug Fixes

* bound `null`-terminated string read to packet end (fixes a potential OOB read reported by Doruk Tan Ozturk (peaktwilight)) ([#4161](https://github.com/sidorares/node-mysql2/issues/4161)) ([91c5229](https://github.com/sidorares/node-mysql2/commit/91c5229dff2293953635b93f753b45bff31deac4))
* handle malformed geometry payloads (fixes a potential DoS vulnerability reported by Doruk Tan Ozturk (peaktwilight)) ([#4164](https://github.com/sidorares/node-mysql2/issues/4164)) ([1869215](https://github.com/sidorares/node-mysql2/commit/186921573096f5b9feccef93cf61f335e5372080))
* prevent query param override of `URL`-defined connection options (fixes a potential config injection vulnerability reported by Doruk Tan Ozturk (peaktwilight)) ([#4162](https://github.com/sidorares/node-mysql2/issues/4162)) ([3123b4e](https://github.com/sidorares/node-mysql2/commit/3123b4e686e4e7c3893b20773376aff2c31840f7))
* validate buffer bounds in geometry parser (fixes a potential DoS vulnerability reported by Doruk Tan Ozturk (peaktwilight)) ([#4159](https://github.com/sidorares/node-mysql2/issues/4159)) ([7c2ae00](https://github.com/sidorares/node-mysql2/commit/7c2ae002a5e1708d0a0a757bedd00c7e16ae2eee))

## [3.19.0](https://github.com/sidorares/node-mysql2/compare/v3.18.2...v3.19.0) (2026-03-05)


### Features

* use server's preferred auth method to eliminate auth switch roundtrip ([#4140](https://github.com/sidorares/node-mysql2/issues/4140)) ([b57c671](https://github.com/sidorares/node-mysql2/commit/b57c671c36ec5ce393ae84f821ead823913d730f))


### Bug Fixes

* fix precision loss for large decimal values ([#4135](https://github.com/sidorares/node-mysql2/issues/4135)) ([099beea](https://github.com/sidorares/node-mysql2/commit/099beeae0b9300a75162dde004c3e4e79eef99f0))

## [3.18.2](https://github.com/sidorares/node-mysql2/compare/v3.18.1...v3.18.2) (2026-02-26)


### Bug Fixes

* **types:** add `supportBigNumbers`, `bigNumberStrings`, `dateStrings`, and `timezone` options to `QueryOptions` ([#4127](https://github.com/sidorares/node-mysql2/issues/4127)) ([b274e72](https://github.com/sidorares/node-mysql2/commit/b274e725afcb2c52c73867f9fa68e9dd1cf7890a))
* **types:** extend `QueryValues` to callback-based methods ([#4129](https://github.com/sidorares/node-mysql2/issues/4129)) ([2ad5f0b](https://github.com/sidorares/node-mysql2/commit/2ad5f0b2eb693935f9d807c60818533dd45e1f6c))
* **types:** improve `ExecuteValues` "nested" params ([#4133](https://github.com/sidorares/node-mysql2/issues/4133)) ([3f94950](https://github.com/sidorares/node-mysql2/commit/3f94950dea6fed36d6fc0a0a53feeb3a99fa01e3))
* **types:** support `Raw` and `Uint8Array` params ([#4132](https://github.com/sidorares/node-mysql2/issues/4132)) ([bde9aec](https://github.com/sidorares/node-mysql2/commit/bde9aec815d723e6f632dfb272e78566111648c0))

## [3.18.1](https://github.com/sidorares/node-mysql2/compare/v3.18.0...v3.18.1) (2026-02-25)


### Bug Fixes

* **types:** ensure optional params in `query` and `execute` methods ([#4123](https://github.com/sidorares/node-mysql2/issues/4123)) ([3f4bbca](https://github.com/sidorares/node-mysql2/commit/3f4bbca38e8dcab4344841653cd26493b44a84f3))

## [3.18.0](https://github.com/sidorares/node-mysql2/compare/v3.17.5...v3.18.0) (2026-02-23)


### Features

* add `Symbol.dispose` and `Symbol.asyncDispose` support for Connections, Pools, and Pool Clusters ([#4112](https://github.com/sidorares/node-mysql2/issues/4112)) ([1e612dc](https://github.com/sidorares/node-mysql2/commit/1e612dc615c4fcfe4bf41079d689c690ac717b66))

## [3.17.5](https://github.com/sidorares/node-mysql2/compare/v3.17.4...v3.17.5) (2026-02-23)


### Bug Fixes

* add missing charset encoding for UTF8MB4_0900_BIN ([#3855](https://github.com/sidorares/node-mysql2/issues/3855)) ([c9a0dcd](https://github.com/sidorares/node-mysql2/commit/c9a0dcd90feba6dc802e1eb929a112310a6cef36))
* **deps:** include `@types/node` as a peer dependency ([#4108](https://github.com/sidorares/node-mysql2/issues/4108)) ([5f8ac97](https://github.com/sidorares/node-mysql2/commit/5f8ac97175f89888fec64304c9ce5d39a4ef473c))
* fix wrong length number write to packet ([#3177](https://github.com/sidorares/node-mysql2/issues/3177)) ([0e06e02](https://github.com/sidorares/node-mysql2/commit/0e06e02e376be549757046622d425095ed9e577b))
* **pool:** resolve potential memory leak ([#4111](https://github.com/sidorares/node-mysql2/issues/4111)) ([8aa2052](https://github.com/sidorares/node-mysql2/commit/8aa205221683ea9160baa869a3b5db2a2c24741c))

## [3.17.4](https://github.com/sidorares/node-mysql2/compare/v3.17.3...v3.17.4) (2026-02-20)


### Bug Fixes

* types for query values ([#3985](https://github.com/sidorares/node-mysql2/issues/3985)) ([a9c8d09](https://github.com/sidorares/node-mysql2/commit/a9c8d090e027e7597559e608e6e831d8d714c642))

## [3.17.3](https://github.com/sidorares/node-mysql2/compare/v3.17.2...v3.17.3) (2026-02-19)


### Bug Fixes

* fix `PoolConnection.end` callback and promise resolution ([#3937](https://github.com/sidorares/node-mysql2/issues/3937)) ([18ff2c6](https://github.com/sidorares/node-mysql2/commit/18ff2c6e802f4b827bfd9d6066af377b220404df))

## [3.17.2](https://github.com/sidorares/node-mysql2/compare/v3.17.1...v3.17.2) (2026-02-16)


### Bug Fixes

* distinguish delimiters in queries from SQL comments ([#4084](https://github.com/sidorares/node-mysql2/issues/4084)) ([454ba10](https://github.com/sidorares/node-mysql2/commit/454ba10fa2c38f746a9d7cdc0fd86ee0ffb9d863))
* **pool:** discard connection on error 1290 (Aurora read-only failure) ([#4075](https://github.com/sidorares/node-mysql2/issues/4075)) ([9188963](https://github.com/sidorares/node-mysql2/commit/91889638fcedb77457b17cf522a8ded843698802))
* **pool:** handle all read-only errors during Aurora failover ([#4082](https://github.com/sidorares/node-mysql2/issues/4082)) ([ce98d8e](https://github.com/sidorares/node-mysql2/commit/ce98d8e8f20164ed0f78b58eb79ccedf44262d18))

## [3.17.1](https://github.com/sidorares/node-mysql2/compare/v3.17.0...v3.17.1) (2026-02-13)


### Bug Fixes

* expand object params after `ON DUPLICATE KEY UPDATE` preceded by `SET` ([#4076](https://github.com/sidorares/node-mysql2/issues/4076)) ([4d2b930](https://github.com/sidorares/node-mysql2/commit/4d2b9307507f2219492a253c10b5e36a1a4febde))

## [3.17.0](https://github.com/sidorares/node-mysql2/compare/v3.16.3...v3.17.0) (2026-02-10)


### Bug Fixes

* **security:** resolve a potential SQL injection bypass through objects ([#4054](https://github.com/sidorares/node-mysql2/issues/4054)) ([7f133cc](https://github.com/sidorares/node-mysql2/commit/7f133cc0a75f82e35a9dabc8102d1e7470df1117))

## [3.16.3](https://github.com/sidorares/node-mysql2/compare/v3.16.2...v3.16.3) (2026-02-03)


### Bug Fixes

* **constants:** remove unsupported CLIENT_DEPRECATE_EOF flag from constants ([#4033](https://github.com/sidorares/node-mysql2/issues/4033)) ([46c3f60](https://github.com/sidorares/node-mysql2/commit/46c3f6036c07aa02b71adfc97b803e1066a8758b))

## [3.16.2](https://github.com/sidorares/node-mysql2/compare/v3.16.1...v3.16.2) (2026-01-26)


### Bug Fixes

* **types:** add missing `ConnectionState` type to Promise Connection interface ([#4034](https://github.com/sidorares/node-mysql2/issues/4034)) ([2927949](https://github.com/sidorares/node-mysql2/commit/2927949ded2b7e3b33cb6439bf0222d78016350c))

## [3.16.1](https://github.com/sidorares/node-mysql2/compare/v3.16.0...v3.16.1) (2026-01-15)


### Bug Fixes

* **named-placeholders:** improve handling of mixed/nested quotes in query parsing ([#4011](https://github.com/sidorares/node-mysql2/issues/4011)) ([3e00cd7](https://github.com/sidorares/node-mysql2/commit/3e00cd75b86c9f927bcf766529bd842bb936abf0))

## [3.16.0](https://github.com/sidorares/node-mysql2/compare/v3.15.3...v3.16.0) (2025-12-16)


### Features

* **BaseConnection:** add state getter to track connection lifecycle ([#3958](https://github.com/sidorares/node-mysql2/issues/3958)) ([a394487](https://github.com/sidorares/node-mysql2/commit/a3944878cc0f7e8e4476699f8390f7cad0963770))

## [3.15.3](https://github.com/sidorares/node-mysql2/compare/v3.15.2...v3.15.3) (2025-10-21)


### Bug Fixes

* skip SNI for IP addresses in TLS connection ([#3835](https://github.com/sidorares/node-mysql2/issues/3835)) ([6000eb2](https://github.com/sidorares/node-mysql2/commit/6000eb2fd8793756b59b628893acdaa8c6bdffc0))

## [3.15.2](https://github.com/sidorares/node-mysql2/compare/v3.15.1...v3.15.2) (2025-10-08)


### Bug Fixes

* fix sha256_password to work correctly over a TLS connection ([#3809](https://github.com/sidorares/node-mysql2/issues/3809)) ([fb9eae1](https://github.com/sidorares/node-mysql2/commit/fb9eae11f948a86151f64737fd74300437fd5bf3))

## [3.15.1](https://github.com/sidorares/node-mysql2/compare/v3.15.0...v3.15.1) (2025-09-24)


### Bug Fixes

* **typings:** missing callback to PoolCluster.end() ([#3819](https://github.com/sidorares/node-mysql2/issues/3819)) ([53a9bc2](https://github.com/sidorares/node-mysql2/commit/53a9bc24d236754e5fd99889f589b34966e2510d))

## [3.15.0](https://github.com/sidorares/node-mysql2/compare/v3.14.5...v3.15.0) (2025-09-16)


### Features

* gracefully end pool connections [#3148](https://github.com/sidorares/node-mysql2/issues/3148) ([#3776](https://github.com/sidorares/node-mysql2/issues/3776)) ([e72247f](https://github.com/sidorares/node-mysql2/commit/e72247f759b2648dce5c5b005c81536a5b639512))

## [3.14.5](https://github.com/sidorares/node-mysql2/compare/v3.14.4...v3.14.5) (2025-09-08)


### Bug Fixes

* **types:** restrict StreamOptions.objectMode to true ([#3686](https://github.com/sidorares/node-mysql2/issues/3686)) ([#3784](https://github.com/sidorares/node-mysql2/issues/3784)) ([c091f1b](https://github.com/sidorares/node-mysql2/commit/c091f1ba7399eb1be57a8df61f5fd9b01e659be6))

## [3.14.4](https://github.com/sidorares/node-mysql2/compare/v3.14.3...v3.14.4) (2025-09-01)


### Bug Fixes

* destroy connection when stream errors ([#3769](https://github.com/sidorares/node-mysql2/issues/3769)) ([cc34a83](https://github.com/sidorares/node-mysql2/commit/cc34a833af18cbf3447a33143ab9dd0db32eb5ef))
* fix backpressure when using TLS ([#1752](https://github.com/sidorares/node-mysql2/issues/1752)) ([64ea4cd](https://github.com/sidorares/node-mysql2/commit/64ea4cdd38dd12fe6967bbcfb8b989188e482417))
* **stream:** resume connection when stream errors or is destroyed ([#3775](https://github.com/sidorares/node-mysql2/issues/3775)) ([9642a1e](https://github.com/sidorares/node-mysql2/commit/9642a1e53469ec2c37f9e27850ae19a0da9871fd))

## [3.14.3](https://github.com/sidorares/node-mysql2/compare/v3.14.2...v3.14.3) (2025-07-29)


### Bug Fixes

* resolve parser cache collision with dual typeCast connections ([#3644](https://github.com/sidorares/node-mysql2/issues/3644)) ([ce2ad75](https://github.com/sidorares/node-mysql2/commit/ce2ad75a3223366a04f71008d6095111608a28c6))

## [3.14.2](https://github.com/sidorares/node-mysql2/compare/v3.14.1...v3.14.2) (2025-07-10)


### Bug Fixes

* pass columnType to readDateTimeString ([#3700](https://github.com/sidorares/node-mysql2/issues/3700)) ([1ee48cc](https://github.com/sidorares/node-mysql2/commit/1ee48cce69eb7d89c52ac2c0369d28b324bb7848))

## [3.14.1](https://github.com/sidorares/node-mysql2/compare/v3.14.0...v3.14.1) (2025-04-27)


### Miscellaneous Chores

* release 3.14.1 ([9d097f8](https://github.com/sidorares/node-mysql2/commit/9d097f8dc2105b549e052172bf32fcf360fba742))

## [3.14.0](https://github.com/sidorares/node-mysql2/compare/v3.13.0...v3.14.0) (2025-03-19)


### Features

* add `RegExp` support to PoolCluster ([#3451](https://github.com/sidorares/node-mysql2/issues/3451)) ([2d5050d](https://github.com/sidorares/node-mysql2/commit/2d5050d59c28b269d1ef52b70a726777a34ecf1c))

## [3.13.0](https://github.com/sidorares/node-mysql2/compare/v3.12.0...v3.13.0) (2025-03-06)


### Features

* **`disableEval`:** add static parsers ([#3365](https://github.com/sidorares/node-mysql2/issues/3365)) ([51da653](https://github.com/sidorares/node-mysql2/commit/51da653448855a57f87fa686a10fd8aa482da498))
* support Cloudflare Workers ([#2289](https://github.com/sidorares/node-mysql2/issues/2289)) ([a79253d](https://github.com/sidorares/node-mysql2/commit/a79253d17e5308a71501bbe8ed4df12f5805f0fd))


### Bug Fixes

* `PromisePoolCluster.of` returns `PromisePoolCluster` instead of `PoolNamespace` ([#3261](https://github.com/sidorares/node-mysql2/issues/3261)) ([be22202](https://github.com/sidorares/node-mysql2/commit/be22202e87afce0558dd079c79e0e18f45cd73ad))
* **query:** support `VECTOR` packets in static parser ([#3379](https://github.com/sidorares/node-mysql2/issues/3379)) ([603c246](https://github.com/sidorares/node-mysql2/commit/603c24630da0f999a01227d44cf2633d703e40ed))

## [3.12.0](https://github.com/sidorares/node-mysql2/compare/v3.11.5...v3.12.0) (2024-12-23)


### Features

* **PoolCluster:** `restoreNodeTimeout` implementation ([#3218](https://github.com/sidorares/node-mysql2/issues/3218)) ([9a38601](https://github.com/sidorares/node-mysql2/commit/9a3860186c12452c8e4b60d700d4e1599cc7aefa))

## [3.11.5](https://github.com/sidorares/node-mysql2/compare/v3.11.4...v3.11.5) (2024-11-28)


### Bug Fixes

* 1040 datetime fields returned without time part when time is 00:00:00 ([#3204](https://github.com/sidorares/node-mysql2/issues/3204)) ([bded498](https://github.com/sidorares/node-mysql2/commit/bded4980065319e58a4f87d828cc355fb79f5bd3))
* circular dependencies ([#3081](https://github.com/sidorares/node-mysql2/issues/3081)) ([d5a76e6](https://github.com/sidorares/node-mysql2/commit/d5a76e6c49fbb1bfea405ad809e3076fe5bda39d))
* Deno `v2` requires `commonjs` type explicitly ([#3209](https://github.com/sidorares/node-mysql2/issues/3209)) ([cdc9415](https://github.com/sidorares/node-mysql2/commit/cdc9415c7cbe5806996b05415841b283ae0bd85d))

## [3.11.4](https://github.com/sidorares/node-mysql2/compare/v3.11.3...v3.11.4) (2024-11-05)


### Bug Fixes

* **types:** correct TypeCast's Next callback to return unknown ([#3129](https://github.com/sidorares/node-mysql2/issues/3129)) ([401db79](https://github.com/sidorares/node-mysql2/commit/401db79b88cae8731a9eb334e456528134f821f9))

## [3.11.3](https://github.com/sidorares/node-mysql2/compare/v3.11.2...v3.11.3) (2024-09-14)


### Bug Fixes

* **typings:** synchronize types of sqlstring ([#3047](https://github.com/sidorares/node-mysql2/issues/3047)) ([81be01b](https://github.com/sidorares/node-mysql2/commit/81be01b1bce30cac3f6fcc130aaf859349c5d3d2))

## [3.11.2](https://github.com/sidorares/node-mysql2/compare/v3.11.1...v3.11.2) (2024-09-11)


### Bug Fixes

* resolve LRU conflicts, cache loss and premature engine breaking change ([#2988](https://github.com/sidorares/node-mysql2/issues/2988)) ([2c3c858](https://github.com/sidorares/node-mysql2/commit/2c3c858fd0425b29f488a7cd24df749539c93aa2))

## [3.11.1](https://github.com/sidorares/node-mysql2/compare/v3.11.0...v3.11.1) (2024-09-10)


### Bug Fixes

* **createPoolCluster:** add pattern and selector to promise-based `getConnection` ([#3017](https://github.com/sidorares/node-mysql2/issues/3017)) ([ab7c49f](https://github.com/sidorares/node-mysql2/commit/ab7c49f24fad7b241cdc0046ead9917bbddccced)), closes [#1381](https://github.com/sidorares/node-mysql2/issues/1381)
* update connection cleanup process to handle expired connections and exceeding `config.maxIdle` ([#3022](https://github.com/sidorares/node-mysql2/issues/3022)) ([b091cf4](https://github.com/sidorares/node-mysql2/commit/b091cf49d4165e991cb7c51dd6074be1c996a98e))

## [3.11.0](https://github.com/sidorares/node-mysql2/compare/v3.10.3...v3.11.0) (2024-07-27)


### Features

* fully support VECTOR type results ([9576742](https://github.com/sidorares/node-mysql2/commit/9576742f56f234ac50bfd099bc84c8f593971e74))

## [3.10.3](https://github.com/sidorares/node-mysql2/compare/v3.10.2...v3.10.3) (2024-07-15)


### Bug Fixes

* handshake SSL error with AWS RDS ([#2857](https://github.com/sidorares/node-mysql2/issues/2857)) ([de071bb](https://github.com/sidorares/node-mysql2/commit/de071bb1d7738693793ff3ea24d5f933f6fa4792))

## [3.10.2](https://github.com/sidorares/node-mysql2/compare/v3.10.1...v3.10.2) (2024-07-01)


### Bug Fixes

* **typeCast:** ensure the same behavior for `field.string()` with `query` and `execute` ([#2820](https://github.com/sidorares/node-mysql2/issues/2820)) ([27e38ea](https://github.com/sidorares/node-mysql2/commit/27e38ea3f084f445a8e5a4909341b5e740bdf474))

## [3.10.1](https://github.com/sidorares/node-mysql2/compare/v3.10.0...v3.10.1) (2024-06-13)


### Bug Fixes

* setMaxParserCache throws TypeError ([#2757](https://github.com/sidorares/node-mysql2/issues/2757)) ([aa8604a](https://github.com/sidorares/node-mysql2/commit/aa8604a32b28c2024da006edce30d88ad22d8a06))

## [3.10.0](https://github.com/sidorares/node-mysql2/compare/v3.9.9...v3.10.0) (2024-05-30)


### Features

* add jsonStrings option ([#2642](https://github.com/sidorares/node-mysql2/issues/2642)) ([9820fe5](https://github.com/sidorares/node-mysql2/commit/9820fe51b48cadd48024956e62d9fceac2e5a880))


### Bug Fixes

* **stream:** reads should emit the dataset number for each dataset ([#2628](https://github.com/sidorares/node-mysql2/issues/2628)) ([4dab4ca](https://github.com/sidorares/node-mysql2/commit/4dab4cad2c3b9b165d6118636a179b5443e50442))

## [3.9.9](https://github.com/sidorares/node-mysql2/compare/v3.9.8...v3.9.9) (2024-05-29)


### Bug Fixes

* **connection config:** remove keepAliveInitialDelay default value ([#2712](https://github.com/sidorares/node-mysql2/issues/2712)) ([688ebab](https://github.com/sidorares/node-mysql2/commit/688ebab84961ae82863f811fa772cfd26fbadc0e))

## [3.9.8](https://github.com/sidorares/node-mysql2/compare/v3.9.7...v3.9.8) (2024-05-26)


### Bug Fixes

* **security:** sanitize fields and tables when using nestTables ([#2702](https://github.com/sidorares/node-mysql2/issues/2702)) ([efe3db5](https://github.com/sidorares/node-mysql2/commit/efe3db527a2c94a63c2d14045baba8dfefe922bc))
* support deno + caching_sha2_password FULL_AUTHENTICATION_PACKET flow ([#2704](https://github.com/sidorares/node-mysql2/issues/2704)) ([2e03694](https://github.com/sidorares/node-mysql2/commit/2e0369445ba1581b427f78689a935ac3debfbf07))
* **typings:** typo from `jonServerPublicKey` to `onServerPublicKey` ([#2699](https://github.com/sidorares/node-mysql2/issues/2699)) ([8b5f691](https://github.com/sidorares/node-mysql2/commit/8b5f6911b69b766a3732fa160049d263460da74b))

## [3.9.7](https://github.com/sidorares/node-mysql2/compare/v3.9.6...v3.9.7) (2024-04-21)


### Bug Fixes

* **security:** sanitize timezone parameter value to prevent code injection ([#2608](https://github.com/sidorares/node-mysql2/issues/2608)) ([7d4b098](https://github.com/sidorares/node-mysql2/commit/7d4b098c7e29d5a6cb9eac2633bfcc2f0f1db713))

## [3.9.6](https://github.com/sidorares/node-mysql2/compare/v3.9.5...v3.9.6) (2024-04-18)


### Bug Fixes

* binary parser sometimes reads out of packet bounds when results contain null and typecast is false ([#2601](https://github.com/sidorares/node-mysql2/issues/2601)) ([705835d](https://github.com/sidorares/node-mysql2/commit/705835d06ff437cf0bf3169dac0a5f68002c4f87))

## [3.9.5](https://github.com/sidorares/node-mysql2/compare/v3.9.4...v3.9.5) (2024-04-17)


### Bug Fixes

* revert breaking change in results creation ([#2591](https://github.com/sidorares/node-mysql2/issues/2591)) ([f7c60d0](https://github.com/sidorares/node-mysql2/commit/f7c60d01a49666130f51d3847ccfdd3d6e3d33e9))

## [3.9.4](https://github.com/sidorares/node-mysql2/compare/v3.9.3...v3.9.4) (2024-04-09)


### Bug Fixes

* **docs:** improve the contribution guidelines ([#2552](https://github.com/sidorares/node-mysql2/issues/2552)) ([8a818ce](https://github.com/sidorares/node-mysql2/commit/8a818ce0f30654eba854759e6409c0ac856fc448))
* **security:** improve results object creation ([#2574](https://github.com/sidorares/node-mysql2/issues/2574)) ([4a964a3](https://github.com/sidorares/node-mysql2/commit/4a964a3910a4b8de008696c554ab1b492e9b4691))
* **security:** improve supportBigNumbers and bigNumberStrings sanitization ([#2572](https://github.com/sidorares/node-mysql2/issues/2572)) ([74abf9e](https://github.com/sidorares/node-mysql2/commit/74abf9ef94d76114d9a09415e28b496522a94805))

## [3.9.3](https://github.com/sidorares/node-mysql2/compare/v3.9.2...v3.9.3) (2024-03-26)


### Bug Fixes

* **security:** improve cache key formation ([#2424](https://github.com/sidorares/node-mysql2/issues/2424)) ([0d54b0c](https://github.com/sidorares/node-mysql2/commit/0d54b0ca6498c823098426038162ef10df02c818))
  * Fixes a potential parser cache poisoning attack vulnerability reported by Vsevolod Kokorin (Slonser) of Solidlab
* update Amazon RDS SSL CA cert ([#2131](https://github.com/sidorares/node-mysql2/pull/2131)) ([d9dccfd](https://github.com/sidorares/node-mysql2/commit/d9dccfd837d701f377574b85a05586be89015460))

## [3.9.2](https://github.com/sidorares/node-mysql2/compare/v3.9.1...v3.9.2) (2024-02-26)


### Bug Fixes

* **stream:** premature close when it is paused ([#2416](https://github.com/sidorares/node-mysql2/issues/2416)) ([7c6bc64](https://github.com/sidorares/node-mysql2/commit/7c6bc642addb3e6fee1b1fdc84f83a72ff11ca4a))
* **types:** expose TypeCast types ([#2425](https://github.com/sidorares/node-mysql2/issues/2425)) ([336a7f1](https://github.com/sidorares/node-mysql2/commit/336a7f1259c63d2dfe070fe400b141e89255844e))

## [3.9.1](https://github.com/sidorares/node-mysql2/compare/v3.9.0...v3.9.1) (2024-01-29)


### Bug Fixes

* **types:** support encoding for string type cast ([#2407](https://github.com/sidorares/node-mysql2/issues/2407)) ([1dc2011](https://github.com/sidorares/node-mysql2/commit/1dc201144daceab0b12193ada0f13dbb25e917f6))

## [3.9.0](https://github.com/sidorares/node-mysql2/compare/v3.8.0...v3.9.0) (2024-01-26)


### Features

* introduce typeCast for `execute` method ([#2398](https://github.com/sidorares/node-mysql2/issues/2398)) ([baaa92a](https://github.com/sidorares/node-mysql2/commit/baaa92a228d32012f7da07826674f7a736e3791d))

## [3.8.0](https://github.com/sidorares/node-mysql2/compare/v3.7.1...v3.8.0) (2024-01-23)


### Features

* **perf:** cache iconv decoder ([#2391](https://github.com/sidorares/node-mysql2/issues/2391)) ([b95b3db](https://github.com/sidorares/node-mysql2/commit/b95b3dbe4bb34e36d0d1be6948e4d8a169d28eed))


### Bug Fixes

* **stream:** premature close when using `for await` ([#2389](https://github.com/sidorares/node-mysql2/issues/2389)) ([af47148](https://github.com/sidorares/node-mysql2/commit/af4714845603f70e3c1ef635f6c0750ff1987a9e))
* The removeIdleTimeoutConnectionsTimer did not clean up when the … ([#2384](https://github.com/sidorares/node-mysql2/issues/2384)) ([18a44f6](https://github.com/sidorares/node-mysql2/commit/18a44f6a0a0b7ef41cc874d7a7bb2d3db83ea533))
* **types:** add missing types to TypeCast ([#2390](https://github.com/sidorares/node-mysql2/issues/2390)) ([78ce495](https://github.com/sidorares/node-mysql2/commit/78ce4953e9c66d6cf40ffc2d252fa3701a2d4fe2))

## [3.7.1](https://github.com/sidorares/node-mysql2/compare/v3.7.0...v3.7.1) (2024-01-17)


### Bug Fixes

* add condition which allows code in callback to be reachable ([#2376](https://github.com/sidorares/node-mysql2/issues/2376)) ([8d5b903](https://github.com/sidorares/node-mysql2/commit/8d5b903f5c24ef6378d4aa98d3fd4e13d39be4db))

## [3.7.0](https://github.com/sidorares/node-mysql2/compare/v3.6.5...v3.7.0) (2024-01-07)


### Features

* **docs:** release documentation website ([#2339](https://github.com/sidorares/node-mysql2/issues/2339)) ([c0d77c0](https://github.com/sidorares/node-mysql2/commit/c0d77c02d2f4ad22b46a712d270fc2654d26de4e))

## [3.6.5](https://github.com/sidorares/node-mysql2/compare/v3.6.4...v3.6.5) (2023-11-22)


### Bug Fixes

* add decodeuricomponent to parse uri encoded special characters in host, username, password and database keys ([#2277](https://github.com/sidorares/node-mysql2/issues/2277)) ([fe573ad](https://github.com/sidorares/node-mysql2/commit/fe573addffa64a842ae37994fcd8879cefa933f2))

## [3.6.4](https://github.com/sidorares/node-mysql2/compare/v3.6.3...v3.6.4) (2023-11-21)


### Bug Fixes

* malformed FieldPacket ([#2280](https://github.com/sidorares/node-mysql2/issues/2280)) ([8831e09](https://github.com/sidorares/node-mysql2/commit/8831e092024f8d26fe9272adec8e1a5f115735aa))
* move missing options to `ConnectionOptions ` ([#2288](https://github.com/sidorares/node-mysql2/issues/2288)) ([5cd7639](https://github.com/sidorares/node-mysql2/commit/5cd76396d962da070452800597a6f86829b35bd4))

## [3.6.3](https://github.com/sidorares/node-mysql2/compare/v3.6.2...v3.6.3) (2023-11-03)


### Bug Fixes

* correctly pass values when used with sql-template-strings library ([#2266](https://github.com/sidorares/node-mysql2/issues/2266)) ([6444f99](https://github.com/sidorares/node-mysql2/commit/6444f9953ddb08b1b98cd0d7eb0d939d25d3971a))

## [3.6.2](https://github.com/sidorares/node-mysql2/compare/v3.6.1...v3.6.2) (2023-10-15)


### Bug Fixes

* sql-template-strings/tag compatibility ([#2238](https://github.com/sidorares/node-mysql2/issues/2238)) ([f2efe5a](https://github.com/sidorares/node-mysql2/commit/f2efe5a2ddf9e10a83bf24da2af744061b2ae597))

## [3.6.1](https://github.com/sidorares/node-mysql2/compare/v3.6.0...v3.6.1) (2023-09-06)


### Bug Fixes

* EventEmitter on method signatures to use spread syntax ([#2200](https://github.com/sidorares/node-mysql2/issues/2200)) ([5d21b81](https://github.com/sidorares/node-mysql2/commit/5d21b8127b8b6aa4b0308b6482d707d150403990))

## [3.6.0](https://github.com/sidorares/node-mysql2/compare/v3.5.2...v3.6.0) (2023-08-04)


### Features

* add conn-level `infileStreamFactory` option ([#2159](https://github.com/sidorares/node-mysql2/issues/2159)) ([5bed0f8](https://github.com/sidorares/node-mysql2/commit/5bed0f8f195f615844d5dbe322ebfe47b76ba2f5))

## [3.5.2](https://github.com/sidorares/node-mysql2/compare/v3.5.1...v3.5.2) (2023-07-14)


### Bug Fixes

* Update events that are propagated from pool cluster to include remove ([#2114](https://github.com/sidorares/node-mysql2/issues/2114)) ([927d209](https://github.com/sidorares/node-mysql2/commit/927d20945d664c55209fd95b05b2c68904f51acc))

## [3.5.1](https://github.com/sidorares/node-mysql2/compare/v3.5.0...v3.5.1) (2023-07-10)


### Bug Fixes

* improvements to allow to use Bun and tls  ([#2119](https://github.com/sidorares/node-mysql2/issues/2119)) ([fd44a2a](https://github.com/sidorares/node-mysql2/commit/fd44a2ab9c08961a898edcfef5ba0035467a28ce))
* missing `ResultSetHeader[]` to `query` and `execute` ([f649486](https://github.com/sidorares/node-mysql2/commit/f649486fdd0e95ad9f46c002e385986b52224f68))

## [3.5.0](https://github.com/sidorares/node-mysql2/compare/v3.4.5...v3.5.0) (2023-07-06)


### Features

* improved inspection of columns ([#2112](https://github.com/sidorares/node-mysql2/issues/2112)) ([69277aa](https://github.com/sidorares/node-mysql2/commit/69277aa0430d951d61c485d2cd228c3cd9d4a33c))

## [3.4.5](https://github.com/sidorares/node-mysql2/compare/v3.4.4...v3.4.5) (2023-07-05)


### Bug Fixes

* handle prepare response with actual number of parameter definition less than reported in the prepare header. Fixes [#2052](https://github.com/sidorares/node-mysql2/issues/2052) ([b658be0](https://github.com/sidorares/node-mysql2/commit/b658be0cfbfdec378d71a9d9e70de4a52180cd2d))

## [3.4.4](https://github.com/sidorares/node-mysql2/compare/v3.4.3...v3.4.4) (2023-07-04)


### Bug Fixes

* add `ProcedureCallPacket` to `execute` overloads ([3566ef7](https://github.com/sidorares/node-mysql2/commit/3566ef77a1a45d2cb18b1e32e0a5f4fc325a26cd))
* add `ProcedureCallPacket` to `query` overloads ([352c3bc](https://github.com/sidorares/node-mysql2/commit/352c3bc5504d6cb8d9837771a2fa8673db7eb001))
* add `ProcedureCallPacket` to promise-based `execute` overloads ([8292416](https://github.com/sidorares/node-mysql2/commit/829241604cfd4cd45b6f5bfd7c36082287da5ca0))
* add `ProcedureCallPacket` to promise-based `query` overloads ([0f31a41](https://github.com/sidorares/node-mysql2/commit/0f31a41dcfe65d2953447c7f1a8b5c892f2ceed9))
* create `ProcedureCallPacket` typings ([09ad1d2](https://github.com/sidorares/node-mysql2/commit/09ad1d276fcad6c9e3963d54b56c39c26a57b690))

## [3.4.3](https://github.com/sidorares/node-mysql2/compare/v3.4.2...v3.4.3) (2023-06-30)


### Bug Fixes

* remove acquireTimeout invalid option ([#2095](https://github.com/sidorares/node-mysql2/issues/2095)) ([eb311db](https://github.com/sidorares/node-mysql2/commit/eb311dbb988a4d3adada9774d43a79806a453745))

## [3.4.2](https://github.com/sidorares/node-mysql2/compare/v3.4.1...v3.4.2) (2023-06-26)


### Bug Fixes

* changing type files to declaration type files ([98e6f3a](https://github.com/sidorares/node-mysql2/commit/98e6f3a0b1f2d523dc8cb62c67e49d9589c469eb))

## [3.4.1](https://github.com/sidorares/node-mysql2/compare/v3.4.0...v3.4.1) (2023-06-24)


### Bug Fixes

* `createPool` uri overload ([98623dd](https://github.com/sidorares/node-mysql2/commit/98623dd7fc82cfbe556fc4b92828d382b86625d8))
* `PoolCluster` typings ([3902ca6](https://github.com/sidorares/node-mysql2/commit/3902ca6534fd64a798c5b2dc29402fe396d4a67c))
* create promise-based `PoolCluster` typings ([7f38496](https://github.com/sidorares/node-mysql2/commit/7f38496097fa6d9cfbced604fe0ddc392b1b1979))
* missing `parserCache` in `promise.js` ([7f35cf5](https://github.com/sidorares/node-mysql2/commit/7f35cf5f6e69cc8aa3d2008bf5b0434c4d7ee5ac))
* missing constants in `promise.js` ([4ce2c70](https://github.com/sidorares/node-mysql2/commit/4ce2c70313ecbe2c4c5fd73f34b4ce7d32a9c83c))
* missing keys for `Types` constant ([86655ec](https://github.com/sidorares/node-mysql2/commit/86655ec6ad8ab8deae11a3c4919ae2ee553f4120))
* missing typings for `Charsets` constants ([01f77a0](https://github.com/sidorares/node-mysql2/commit/01f77a0db471682e7c4f523bde1189fc5d11d43d))
* missing typings for `CharsetToEncoding` constants ([609229a](https://github.com/sidorares/node-mysql2/commit/609229a973031615cb93b5678b5932cf3714480f))
* missing typings for `parserCache` ([891a523](https://github.com/sidorares/node-mysql2/commit/891a523939120666e8d85db634262889657aff45))
* missing typings for `Types` constant ([04601dd](https://github.com/sidorares/node-mysql2/commit/04601ddbd1430b37a7a7ab8d8d63ad27bd00bb54))
* rename file of typings `Charsets` constants ([51c4196](https://github.com/sidorares/node-mysql2/commit/51c4196d50472eb18e440ea0291f2b571a3e7585))

## [3.4.0](https://github.com/sidorares/node-mysql2/compare/v3.3.5...v3.4.0) (2023-06-19)


### Features

* support STATE_GTIDS session track information ([2b1520f](https://github.com/sidorares/node-mysql2/commit/2b1520f4c5c11cda30d69e8b8b20ff03ec469099))

## [3.3.5](https://github.com/sidorares/node-mysql2/compare/v3.3.4...v3.3.5) (2023-06-12)


### Bug Fixes

* `createPool` `promise` as `PromisePool` ([#2060](https://github.com/sidorares/node-mysql2/issues/2060)) ([ff3c36c](https://github.com/sidorares/node-mysql2/commit/ff3c36ca8b092f8ab16fc81400f6c63524cd971d))
* keepAliveInitialDelay not taking effect ([#2043](https://github.com/sidorares/node-mysql2/issues/2043)) ([585911c](https://github.com/sidorares/node-mysql2/commit/585911c5d5d4b933e32e5a646574af222b63f530))

## [3.3.4](https://github.com/sidorares/node-mysql2/compare/v3.3.3...v3.3.4) (2023-06-11)


### Bug Fixes

* `PromisePoolConnection` import name ([76db54a](https://github.com/sidorares/node-mysql2/commit/76db54a91e2f9861605d5975158701233879d02c))
* `releaseConnection` types and promise ([4aac9d6](https://github.com/sidorares/node-mysql2/commit/4aac9d6a1b379253fa90195ffdc98886b3b87a1b))

## [3.3.3](https://github.com/sidorares/node-mysql2/compare/v3.3.2...v3.3.3) (2023-05-27)


### Bug Fixes

* add package.json to exports ([#2026](https://github.com/sidorares/node-mysql2/issues/2026)) ([09fd305](https://github.com/sidorares/node-mysql2/commit/09fd3059cd91c655e494e40dc4365e58ed069b13))

## [3.3.2](https://github.com/sidorares/node-mysql2/compare/v3.3.1...v3.3.2) (2023-05-23)


### Bug Fixes

* respect enableKeepAlive option ([#2016](https://github.com/sidorares/node-mysql2/issues/2016)) ([f465c3e](https://github.com/sidorares/node-mysql2/commit/f465c3edc707d34a11d9b1796b9472824fdb35df))

## [3.3.1](https://github.com/sidorares/node-mysql2/compare/v3.3.0...v3.3.1) (2023-05-11)


### Bug Fixes

* LRU constructor ([#2004](https://github.com/sidorares/node-mysql2/issues/2004)) ([fd3d117](https://github.com/sidorares/node-mysql2/commit/fd3d117da82cc5c5fa5a3701d7b33ca77691bc61))
* Missing types in "mysql" import ([#1995](https://github.com/sidorares/node-mysql2/issues/1995)) ([b8c79d0](https://github.com/sidorares/node-mysql2/commit/b8c79d055762e927da147d08fb375cd11d303868))

## [3.3.0](https://github.com/sidorares/node-mysql2/compare/v3.2.4...v3.3.0) (2023-05-06)


### Features

* Added updated/new error codes gathered from MySQL 8.0 source code ([#1990](https://github.com/sidorares/node-mysql2/issues/1990)) ([85dc6e5](https://github.com/sidorares/node-mysql2/commit/85dc6e56310db1d78078588f48714f574873eec3))

## [3.2.4](https://github.com/sidorares/node-mysql2/compare/v3.2.3...v3.2.4) (2023-04-25)


### Bug Fixes

* **server:** Added missing encoding argument to server-handshake ([#1976](https://github.com/sidorares/node-mysql2/issues/1976)) ([a4b6b22](https://github.com/sidorares/node-mysql2/commit/a4b6b223434d1cbdb5af9141cf3bd085459bb6b8))

## [3.2.3](https://github.com/sidorares/node-mysql2/compare/v3.2.2...v3.2.3) (2023-04-16)


### Bug Fixes

* **types:** add decimalNumbers to createConnection/createPool typings. fixes [#1803](https://github.com/sidorares/node-mysql2/issues/1803) ([#1817](https://github.com/sidorares/node-mysql2/issues/1817)) ([bb48462](https://github.com/sidorares/node-mysql2/commit/bb48462db7b83bd4825a3d53e192e5363139ec3c))

## [3.2.2](https://github.com/sidorares/node-mysql2/compare/v3.2.1...v3.2.2) (2023-04-16)


### Bug Fixes

* `ConnectionOptions` conflict between `mysql` and `mysql/promise` ([#1955](https://github.com/sidorares/node-mysql2/issues/1955)) ([eca8bda](https://github.com/sidorares/node-mysql2/commit/eca8bda9305ab07cf0e46f16f3f13bf1fd82787d))

## [3.2.1](https://github.com/sidorares/node-mysql2/compare/v3.2.0...v3.2.1) (2023-04-13)


### Bug Fixes

* Add typings for Connection.promise(). ([#1949](https://github.com/sidorares/node-mysql2/issues/1949)) ([e3ca310](https://github.com/sidorares/node-mysql2/commit/e3ca3107cbae0050d307f02514598aff4e8ecd60))
* PoolConnection redundancy when extending Connection interface in TypeScript ([7c62d11](https://github.com/sidorares/node-mysql2/commit/7c62d1177e79b5063a11fa15a2ac4e3dc3e2a2ed))

## [3.2.0](https://github.com/sidorares/node-mysql2/compare/v3.1.2...v3.2.0) (2023-03-03)


### Features

* maxVersion ssl option to tls.createSecureContext ([0c40ef9](https://github.com/sidorares/node-mysql2/commit/0c40ef9f596fa3bc4f046f523c3595fe7065fde3))

## [3.1.2](https://github.com/sidorares/node-mysql2/compare/v3.1.1...v3.1.2) (2023-02-08)


### Bug Fixes

* update `lru-cache` reset method to clear ([114f266](https://github.com/sidorares/node-mysql2/commit/114f266b18802e52d6b130c2cf379f61a996c2b0))

## [3.1.1](https://github.com/sidorares/node-mysql2/compare/v3.1.0...v3.1.1) (2023-02-07)


### Bug Fixes

* remove accidental log in caching_sha2_password.js ([c1202b6](https://github.com/sidorares/node-mysql2/commit/c1202b673c8ba9f709c3ebc0d1717ccffca1bd4b))

## [3.1.0](https://github.com/sidorares/node-mysql2/compare/v3.0.1...v3.1.0) (2023-01-30)


### Features

* cleanup buffer/string conversions in hashing/xor helpers that were failing in Bun ([a2392e2](https://github.com/sidorares/node-mysql2/commit/a2392e27de64630affb6e3f6af26f5c59e2e95f9))


### Bug Fixes

* when port is pased as a string convert it to a number (Bun's net.connect does not automatically convert this) ([703ecb2](https://github.com/sidorares/node-mysql2/commit/703ecb2f788cf32acb1b49c7786ff6845640e215))

## [3.0.1](https://github.com/sidorares/node-mysql2/compare/v3.0.0...v3.0.1) (2023-01-13)


### Miscellaneous Chores

* release 3.0.1 ([d5a6b2c](https://github.com/sidorares/node-mysql2/commit/d5a6b2ccccc7db4176c880e83c70ccd0be4ad81e))

## [3.0.0](https://github.com/sidorares/node-mysql2/compare/v3.0.0-rc.1...v3.0.0) (2023-01-12)

* named-placeholders library is updated to use newer `lru-cache` dependency, allowing it do dedupe and be shared between mysql2 and named-placeholders - https://github.com/sidorares/node-mysql2/issues/1711, https://github.com/mysqljs/named-placeholders/pull/19
* `chai` and `mocha` moved to devDependencies #1774
* Amazon RDS ssl certificates updated including AWS China #1754
* `TCP_NODELAY` flag enabled, avoiding long connect timeout in some scenarios #1751
* typing improvements: #1675, #1674
* fix:  ensure pooled connections get released #1666

### Miscellaneous Chores

* release 3.0.0 ([11692b2](https://github.com/sidorares/node-mysql2/commit/11692b223ff26784089f444ca6291295bd0e405e))

## [3.0.0-rc.1](https://github.com/sidorares/node-mysql2/compare/v2.3.3...v3.0.0-rc.1) (2022-11-06)


### Bug Fixes

* **typings:** Add the infileStreamFactory option to the type definition ([bf9cc4c](https://github.com/sidorares/node-mysql2/commit/bf9cc4c41e72f4a9014659a22b131739524bda1c))
* webpack projects no longer show warning for cardinal dependency ([26c56ae](https://github.com/sidorares/node-mysql2/commit/26c56ae64846814eb8234c0d352871a7b6651d66))


### Miscellaneous Chores

* v3.0.0-rc.1 changes ([1b684bb](https://github.com/sidorares/node-mysql2/commit/1b684bbf8047200e5de5dd18874872880237de2f))

3.0.0-rc.1 ( 6/11/2021 )
  - fix .ping() return value signature #1650
  - documentation: clarify `SUM()` and `AVG()`
    return types difference with mysqljs/myql    #1649
  - misc: add release-please action              #1631, #1647
  - fix: .end() callback is not called
    when connection is in closed state           #1642, #1638
  - typescript: getConnection typings fix        #1620
  - fix uncatchable exception                    #1359
  - add mysql_clear_password built in support    #1552
  - typescript: typings unit test, variouts type
    improvements, server protocol additions      #1610, #1610
  - typescript: more complete way of adding
    typings for the Server module                #1606
  - typescript, documentation: improve prepared
    typings statements                           #1493
  - typescript: add type declarations for Prepare
    & PrepareStatementInfo                       #1565
  - fix: webpack projects no longer show warning
    for cardinal dependency                      #1589
  - typescript: accept Buffer and Buffer[] in
    typings for key, cert, and ca                #1599
  - fix: use rotatingXor instead of xor in
    sha256_password plugin                       #1592, #1044
  - documentation: add Simplified Chinese        #1572
  - fix: add type as an alias to columnType      #1546, #1549
  - Update collation list up to MySQL 8.0.26     #1410
  - typescript: Add minVersion for ssl option.   #1517
  - Add support for multi-factor authentication  #1436
  - typescript: add namedPlaceholders option to
    QueryOptions interface                       #1475
  - fix: update how the ECONNRESET error is
    caught when connection already closing       #1438


2.3.3 ( 14/11/2021 )
  - no changes compared to 2.3.3-rc.0

2.3.3-rc.0 ( 5/11/2021 )
  - fix ColumnDefinition.db is broken when
    encoding is not utf-8                         #1423
  - typeCast: Fix field.length to be number       #1427, #1426
  - initiall support for coverage reporting in CI #1425
  - fix performance regression for results with   #1445, #1432
    large (300+) number of columns


2.3.2 ( 16/10/2021 )
  - fix regression causing typeCast + JSON field
    to error                                      #1418, #1420

2.3.1 ( 15/10/2021 )
  - Update error codes up to mysql 8.0.26          #1411
  - perf: optimize Query.row call                  #1408
  - build: update to node 12/14/16, migrate from
    travis-ci and appveyor to GH actions, add perf
    benchmarking workflow                          #1406, #1399
  - perf: avoid leaking TextRow/BinaryRow object   #1402
  - perf: optimize string decoding by removing
    the use of slice()                             #1401
  - perf: cache lazy-evaluated fields              #1400
  - fix: clear timeout after error                 #1390
  - TS: adds the optional column changedRows to
    ResultSetHeader                                #1377

2.3.0 ( 5/08/2021 )
  - Add PoolCluster promise wrappers               #1369, #1363
  - support for connect and query timeouts         #1364
  - add missing query() method on PoolCluster      #1362
  - fix incorrect parsing of passwords
    containing ":"                                 #1357
  - handle errors generated by asynchronous
    authentication plugins                         #1354
  - add proper handshake fatal error handling      #1352
  - fix tests to work with the latest MySQL
    server versions (up to 8.0.25)                 #1338
  - expose SQL query in errors                     #1295
  - typing and readme docs for rowAsArray          #1288
  - allow unnamed placeholders even if the
    namedPlaceholders flag is enabled              #1251
  - better ESM support                             #1217

2.2.5 ( 21/09/2020 )
  - typings: add ResultSetHeader                   #1213

2.2.4 ( 21/09/2020 )
  - use bundled types/mysql instead of dependency  #1211

2.2.3 ( 21/09/2020 )
  - use github:types/mysql as base for types       #1208

2.2.2 ( 19/09/2020 )
  - Add the authPlugins types to ConnectionOptions #1206

2.2.1 ( 18/09/2020 )
  - update package.json files entry to include
    type definition files                          #1205

2.2.0 ( 18/09/2020 )
  - added TS type definitions                      #1204, #1028
  - better error handling for invalid JSON row
    responses                                      #915
  - fix for iconv-lite and some bundlers issues    #1187
  - error early when callbacks incorrectly passed  #1025
    to a promise wrapper
  - add support for sha256_password authentication #1153, #1152
    plugin
  - handle backpressure when loading data from     #1167
    file
  - Pass in the callback when ending the pool      #1170
    connection
  - allow using `dateStrings` with specific types  #1200
  - Fix incompatibility with code minimizers       #1191
  - fix with connect timeout timer cleanup after   #950
    error
  - Add ES Module Support                          #1169, #1100
  - Release connection on exception                #1108
  - Add table to parser cache key                  #1142, #1143
  - Fix Connection.connect callback may never      #1136, #1137
    be executed
  - "cardinal" no longer is a required dependency   #1135
  - Fix incompatibility when zero parameter        #1129, #1130

2.1.0
  - added `enableKeepAlive` connection option      #1081, #683

2.0.2
  - Fix for clearing connection timeout state when
    connection is re-attempted (failure or success) #1075
  - Avoid setting numeric config options to NaN     #1074, #721
  - PoolCluster#end now accepts a callback function #1065, #1063

2.0.1
  - Add missing authPlugins assignment in
    ConnectionConfig                                 #1052
  - Fix 4.1 auth on old servers not
    supporting PLUGIN_AUTH                           #1062, #1054, #1053

2.0.0
  - Mysql8 caching_sha2_password - fix bug in
    authenticating when password is longer
    than 19 chars                                     #1044 #1045
  - Support ConnectionConfig.flags as an array        #1003

2.0.0-alpha1
  - MAJOR: new `authPlugins` api replacing
    `authSwitchHandler`, added caching_sha2_password
    and mysql_native_password as default plugins.
    Added tests for mysql 8 and ssl. Mysql 8 server
    now supported with default settings.              #1021, #906, #991
  - MAJOR: LOCAL INFILE does not automatically read   #1034
    from the local fs and now requires an explicit
    `infileStreamFactory` to be specified in query options.
  - Update to 2019 CA Amazon RDS certificates         #1032
  - Update SSL Profile for AWS Serverless Aurora      #1026
  - fix pool ignoring namedPlaceholders config        #1022

1.7.0
  - Fix crashing when session info packet does not
    start with length-coded string                    #1004, #989
  - build: drop node 4 and 6 and add node v12         #997
  - Add support for timezone connection option        #996, #15, #262,
                                                      #642, #877, #888
  - Make mysql2 compatible with minification          #992, #890, #899,
                                                      #890
  - fix serialisation of '00:00:00' time              #968, #967
  - Allow to set minVersion ssl option                #961, #960
  - Fix a MaxListenersExceededWarning with stream
    local infile                                      #965

1.6.5 (08/02/2019)
  - allow to use namedPlaceholders flag per query     #879
  - migrate to more modern code style ( classes /
   arrow functions )                                  #861, #870
  - be more defencive about ssl config object         #895
  - fix(debug): remove usage of callee                #882

1.6.4 (08/11/2018)
 - revert changes breaking node v4 and add v4 to
   build matrix                                       #872, #873

1.6.3 (06/10/2018)
 - Don't treat selector-making function as a class.   #869, #871

1.6.2 (05/10/2018)
 - Fix "Socket ended by other party" error            #447, #867, #868
 - replace var with let/const                         #849
 - Fix "close emitted before end" error               #711, #859
 - fix docs                                           #856
 - migrate to es6 classes where appropriate           #848

1.6.1 (02/08/2018)
 - Fix missing Promise option in checks for Pool      #826

1.6.0 (01/08/2018)
 - Fixed `PromiseConnection.ping()` ignoring errors   #813
 - Added a uri parameter to the connection config     #815
 - Added a `.promise()` method shortcut on Pool,
   Connection and PoolConnection                      #810
 - Added more functions from node-mysql:
   `createQuery`, `raw`, `escape`, `escapeId`,
   `format`                                           #799
 - Added `acquire` and `release` and release events
   on Connection                                      #783
 - Added support for a Japanese charset `ujis`        #772
 - Improved error handling on `ECONNRESET`            #768
 - Drop support for Node 4                            #791

1.5.3 (19/03/2018)
 - fix incorrect denque dependency                     #740
 - build: bump to node 8.10 and 6.16
 - use strich lru-cache version                        #751
 - bump sqlstring to 2.3.1
 - remove noAssert flag from Buffer functions          #748

1.5.2 (06/02/2018)
 - perf: Store Compiled Packet Parsers in a global
   cache                                               #722, #723
 - Improve performance of removing connections from
   pools                                               #720
 - use source parameters types with execute, fix
   crash when parameter is undefined                   #718, #705
 - PromisePool to always use the specified promises
   library                                             #697

1.5.1 (19/11/2017)
 - Fix empty buffer incorrectly returned instead of
   NULL value                                          #668, #671
 - promise wrapper: pass sqlMessage from original
   error                                               #682, #678

1.5.0 (13/11/2017)
 - Added sqlMessage to Error callback object           #665
 - Normalized sqlState to a string of 5 chars          #667
   as Mysql specifies it
 - Remove destroyed promise pool connections from
   pool                                                #674, #672
 - Expose escape & format methods on connection pool   #669, #663
 - Support fractional seconds variable precision for
   the temporal types                                  #660, #659
 - fix null values breaking typeCast behaviour         #652

1.4.2 ( 27/08/2017 )
 - fix null value incorrectly returned as empty
   string from int values in text protocol             #637

 - build: bump to node 8.4
 - promise wrapper: use promise implementation passed
   to PromisePool                                      #631, #632

1.4.1 ( 16/08/2017 )
 - add missing encodings                               #628, #630
 - (binary protocol) Fix parsing microsecond in
   datatime type                                       #629
 - (promise wrapper) Fix handling of errors in promise
   prepared statement execute                          #622

1.4.0 ( 30/07/2017 )
 - fix DATETIME going into incorrect state when
   milliseconds part present                           #618
 - (promise wrapper) add changeUser                    #615, #614, #613
 - redo event delegation in promise wrappers to be     #577, #620, #577, #568
   lazy, self-cleaning

1.3.6 ( 12/07/2017 )
 - fix crash when initial packet from server is error  #607

1.3.5 ( 15/06/2017 )
 - update iconv-lite to 0.4.18 to fix node 8 cesu8
   encoding regression. Add node 8 to  build matrix     #591

1.3.4 ( 13/06/2017 )
 - use safe-buffer in string decoder                    #589, #585
 - allow to use pool.execute() without parameters       #589

1.3.3 ( 8/06/2017 )
 - fix node encodings lookup in string parser           #583, #582
 - fix connection not released to the pool on error     #579, #551, #540, #508, #569
 - better stack traces in promise wrapper               #580, #530

1.3.2 ( 31/05/2017 )
 - fix PromiseConnection.prepare and add                 #574, #575
   PromisePreparedStatementInfo

1.3.1 ( 31/05/2017 )
 - move lint-staged to devDependencies                   #573

1.3.0 ( 29/05/2017 )
 - Make Promise Pool wrapper extend EventEmitter         #567, #468
 - build: integrate prettier                             #563
 - do not send 23 unallocated bytes over wire            #547
 - fix: PromiseConnection missing interface functions
   from Connection                                       #531, #495


1.2.0 ( 17/02/2017 )
 - add new MySQL 5.6/8.0 charsets                        #494
 - build: drop support for node 0.10 and 0.12
 - fix: Connection not released when Pool.Execute
   called without values                                 #509, #485, #488, #475

1.1.2 ( 15/11/2016 )
 - (fix) memory leak introduced with iconv
   encoder/decoder cache                                 #459, #458
 - remove use of domains                                 #451, #449
 - (fix) handle correctly packets over 0xffffff bytes
   long + compressed protocol rewrite                    #421, #248, #419, #426
 - (perf) replace double-ended-queue with denqueue       #444
 - (feat) automatically track client encoding change     #437, #389
 - (feat) add support for CLIENT_SESSION_TRACK info      #388, #436

1.1.1 ( 06/10/2016 )
 - (fix) do not crash when result of execute().stream()
   is paused                                             #174, #424
 - (fix) do not call .destroy() on stream when connect timeout
   is fired (destroy() method exist only on Net stream
   but not on custom streams)                             #417, #414
 - (internal) parser generator now uses generate-function
   package to prepare dynamically generated parser func   #412, #167
 - (docs) fix readme test/code errors                     #413
 - (tests) use docker+mysql 5.7 on travis                 #410
 - (fix) use correct encoding for JSON type (despite
   reported by server BINARY enc utf8 should be used
   instead)                                               #410, #409
 - (docs) refactor readmy to be more friendly for first
   time readers


1.1.0 ( 20/09/2016 )
 - promise wrappers: fix object form parameters being
   ignored                                                #405
 - listen for errors in socket.write, prevent from crash
   when server disconnects mid query. In LOAD INFILE
   command disconnect from input stream when there is
   error                                                  #404 #289 #57 #38
 - ensure prepare+execute commands are enqueued one after
   another (previously execute was appended at the end
   of the queue)                                          #404
 - add linting to readme and docs code                    #403 405
 - build: bump to node 6.6
 - (SEMVER MINOR) use LRU cache to store prepared
   statements add maxPreparedStatements options parameter #401
 - (SEMVER MINOR) support connectTimeout option           #396 #376
 - (SEMVER MINOR) support changedRows in insert results   #400 #299
 - (SEMVER MINOR) allow to use nestTables as connection
   options in addition to query/execute option            #399

1.0.0 ( 16/09/2016 )
 - set default server encoding so that strings from server
   can be decoded before initiol connection handshake packet
   is sent
 - add files section to package.json                      #398

1.0.0-rc.13 ( 14/09/2016 )
 - text protocol: fix a bug the prevented row parser
   from being used                                        #397

1.0.0-rc-12 ( 06/09/2016 )
 - support for non-utf8 server, results, and client
   encodings                                               #302, #374
 - replace deprecated Buffer APIs with Buffer.from
   and Buffer.allocUnsafe                                  #381, #380
 - build: bump to node v6.5

1.0.0-rc-11 ( 14/08/2016 )
 - pool: support namedPlaceholder flag in `pool.query`
   and `pool.execute` helpers                              #369
 - pool: do not emit error on query command if callback    #372
   was passed
 - pool: propagate connection time error back
   to .getConnection()                                     #372

1.0.0-rc-10 ( 09/08/2016 )
 - ssl: do not use deprecated tls.createSecurePair
   if TLSSocket is available                                #367, 363

 - use supportBigNumbers and bigNumberStrings flags in
   parser
 - pass supportBigNumbers and bigNumberStrings from
   `query({sql, ...opts})` and `execute({sql, ...opts})`
   type of calls
 - use supportBigNumbers and bigNumberStrings as part of
   parser key
 - binary protocol: use long.js to calculate resulting
   number from two 32 byte valuse
 - text protocol: fix in detecting potentially big number.
   Split parseLong* into functions with and without big
   number checks, use no check version if type is < long    #366

   documentation:
 - Split documentation into `/documentation` folder with sub
   docs inside this folder
 - Use badge for license
 - Added `.npmignore`                                       #365

 - handle correctly negative insert IDs                     #364, #341, #336
 - build: add v6.3 to matrix
 - docs: add CONTRIBUTING.md                                #138, #359

1.0.0-rc-9 ( 01/08/2016 )
 - remember and send credentials for initial
   AuthSwitch request                                       #331, #357
 - fix re-emitting error event during initial handshake     #356

1.0.0-rc-8 ( 22/07/2016 )
 - enabled use of global typeCast                           #347, #351
 - custom typeCast: fix incorrect buffer() and geometry()   #349
   functions
 - documentation: fix async/await example                   #342

1.0.0-rc-7 ( 03/07/2016 )
 - fix incorrect MockBuffer property assignment             #333
 - implement typeCast option                                #338

1.0.0-rc-6 ( 29/06/2016 )
 - AuthSwitch support and partial support for
   plugin-based authentication                               #331

1.0.0-rc-5 ( 16/06/2016 )
 - Fix incorrect releasing of dead pool connections          #326, #325
 - Allow pool options to be specified as URL params          #327

1.0.0-rc.4 ( 14/06/2016 )
 - fix double-interpolation in pool.query                    #323, #324

1.0.0-rc.3 ( 08/06/2016 )
 - switch to external sqlstring labrary, same
   as used by node-mysql                                     6b559c565f88cf471e52c4e6bbb9ebd631673cb8
 - new built-in Promise api                                  #269
 - server: allow to listen to all packets via 'packet' event #297
 - fix broken rowAsArray flag                                05585aa2420327e5cdbb4d160a22fba30f8a4a39

1.0.0-rc.2 (02/06/2016)
 - add eslintrc                                              #268
 - callbacks on pool.query are never called                  #281 #182 #218
 - allow namedParameters for queries on pool as well         #281
 - (semver-major) server: pass handshake packet in
   'connect' event instead of 'true'                         2c066aca203785bb92ebc3381289813de464e144
 - server: fix packet length calculation for
   multibyte characters input                                #295

1.0.0-rc.1 (17/02/2016)

- (semver-major) remove 'number of statements'
   from callback parameter                                   #192, #266, #45, #46
- fix in deserealisation of binary datetime packet           #260
- return null date as null, not INVALID_DATE.                #244, #247
- fix incorrect name for flag ( binary protocol )            #245, #246
- completely refactored compression protocol support         #252, #173
- server: add serialisation of NULL strings                  #232
- security: SSL does not verify remote certificate           #103, #171
- Allow parameters in query(options) object                  #216, #230
- Pool query now returns query reference                     #183 #230
- perf: use double-ended queue in the pool instead of arrays #227 #228 #156
- JSON type support                                          #207 #208
- build: add node 4.2 and 5.1 to matrix
- Make SSL ciphers configurable                              #190 #103
- Emit enqueue event if conn is queued                       #177 #189
- call command callback if stream was disconnected mid
  command                                                    #202, 204
- use correct variable in error reporting                    #197
- build: add mariadb to tests.                               #191
- add support for named placeholders for field & tables      #176, 205
- update error codes from node-mysql                         #201 209
- bump named-placeholders to 1.0.0, fixes problems with
  placeholders inside quotation ( https://github.com/sidorares/named-placeholders/issues/2 )
- catch exceptions during named placeholders processing      #187


0.15.8 - 22/06/2015
- Add .escapeId() to Connection and Pool                     #180
- Build: iojs 2.2.1 & 2.3.0
- Binary protocol: fix crash when server return null
  for 'NOT NULL' column                                      #178

0.15.7 - ?

0.15.6 - 04/06/2015
- Include errno in error object                              #168
- server: fix fields in OK and column header packets
  (fix errors when connecting with node-mysql)
- build: add iojs 1.8.x to matrix

0.15.5 - 08/04/2015
- fix broken 'stream rows' functionality                     #165, #166
- add io.js 1.6 to build matrix

0.15.4 - 11/03/2015
- added COM_QUIT command, sent from conn.end()               #163, #150
- io.js 1.5
- don't crash on unexpected protocol packets, emit           #164, #160
  connection error event instead

0.15.3 - 24/02/2015
 - multiple results support in binary protocol               #157 #26 #27
 - add io.js 1.4 to CI matrix

0.15.2 - 24/02/2015
 - update Amazon RDS certificates                           #154
 - add io.js 1.3 to CI matrix
 - fix packet parser bug                                     #155

0.15.1 - 18/02/2015
 - add io.js 1.0 - 1.2 to build matrix
 - add windows CI using Appveyor                             #151 #152

0.15.0 - 1/10/2015
 - connection.threadId
 - connection.changeUser()                                   #63
 - named placeholders                                        #117
 - new prepared statements api                               #132 #139
 - support LOAD INFILE                                       #64 #142
 - refactored faster packet parser                           #140
 - lazy parse rarely used column definition fields           #137

0.14.1 - 9/12/2014
 - stream connection option now can be a function            #80
 - bugfix/prepared statements: fix case when no columns
   in statement header but there are columns in results      #130

0.14.0 - 26/11/2014
  - added connection.pause() and connection.resume()         #129

0.13.0
  - connection errors sent to all commands in queue
  - server-side authentication support                       #122
  - server.listen() is now chainable (returns server)
  - allow to login using sha1(password)                      #124
  - Query.sql as alias to Query.query                        #121

0.12.5 - 30/07/2014
  - add 'execute' pool method similar to Pool##query         #114
  - more debug output behind debug flag

0.12.4 - 17/07/2014
  - 'debug' connection option now result in lots of
     debug output                                            #112 #77
  - send correctly compression flag if compression is on      #102


0.12.3 - 11/07/2014
  - fix node 0.8 - incompatible dependency version

0.12.2 - 11/07/2014

  - output milliseconds in date type                         #107
  - deserialise length coded int with > 24 bit numbers
    to js int / float (and not throw "Bignts not supported") #108
  - support for Bigint numbers in insertId

0.12.1 - 30/04/2014

  - 'dateStrings' connection option support                  #99
  - use anonymous function for packet routing instead
    of .bind() 3-5% speed improvement
  - GEOMETRY type support in binary protocol                 #97

0.12.0 - 29/04/2014

  - route connection time errors from handshake command to
    connection                                               #96

  - support for nestTables and rowsAsArray options in query()
    and execute()                                            #95, #94

  - bugfix: date as parameter in prepared statement,
    day of week was used incorrectly
    instead of day of month                                  #89     ab28dfca839728dfe40d941091902185d7c19b57

   - GEOMETRY type support ported from node-mysql            #93     ebd30fd12b3b7f53d97b9d09f947b12f61e0c2c5

0.11.8

  - add DATE type support                                    #84     1d49651d8e40bf43b79937d9de9b2909126b892c
  - faster DATE parsing in text protocol                             cdfed2881462798bd85fbf906ea604875a3bd625


0.11.7
  - initial implementation of binlog protocol            #83 #78      c8d45da6fc13a56d95ce6d57c3c8aa9524548770
  - interpret null DOUBLE values as null instead 0 #85               4c03b23f30949be0608d9543d69243944d79bb4a
  - use srcEscape for null values (bunary parser)                    ef50bcafa452588eda4a40037b41f6b961085046

0.11.6
  - minor cleanups

0.11.5
  - fix for non-utf strings serialisation (binary protocol only)     cf9594aaab5b3d51a112bd1f43b39a55f508eef7

0.11.4
  - support YEAR type in prepared statements                         a0f33b5a4de4529130b3c4137f7a1dd3c02aed9e

0.11.3
  - add transaction helpers                             #56, #76     cc0a9f9b721900d3a22c7fc84a5244c74cd33dd5

0.11.2

  - wrap callbacks in nextTick for exception safety                  b73ac9868804b603a0ab6df6129cf3682476d118
  - domains support                                          #73     36cba61359c83018a847ac4e7748d920b6f863c4

0.11.1

  - buxfix: connection.connect callback was called more than once
                                                             #72      0352eefdafc0986f1ec79c0ce285f722ca12af16

0.11.0
  - Bundle Amazon RDS cert and allow to connect using                 e6af097b5facc089f1999c1fb076ada0ce2e7e99
    'Amazon RDS' as ssl value

0.10.7

  - Amazon RDS+ssl example and public CA cert                         709394a4afbbaf0500439e72caec5d37e949fe26
  - pool updated from node-mysql                   #71, #68, #61      db561dbe10a55bb0f9893eb0e2c4b429edd6ee3a

0.10.6
  - handle TIMESTAMP type                                    #59      6dd6fc82d95a16e18092c4db4e8da225b37e9314
  - rename pool's connection.end() to connection.release()   #53      c63b2442e3c0fb5ea3953725ba9c1b3e08b2b831

0.10.5

  - node-mysql compatibility: remove 'number of results in response'
    callback argument (Brian White)                          #46       40af0530403a3892743d32974055c5ea23cbd3ec
  - node 0.11 (use on('data') instead of ondata )                      39906c78b85a77e468694814a50f99714d7bbbd6
  - fix again ssl (#41)                                                713051bf997a186774b618cde583707320a1d551

0.10.4
  - node-mysql compatibility: remove 'number of results in response'
    callback argument (Brian White)                          #45       c9cb926360da5e4028f7d2f83f4b4e94897cd8b8
  - 'resultIndex' parameter for non-multiple results query             8879bdde397b6cd730d234383fa322becd1134de

0.10.3
  - various ssl fixes and refactoring (ssl was broken for some time)   213d375f7263cb6f5e724fdac3ea156ccee4bbd4
  - Server protocol: handle null values serialisation
     (Michael Muturi Njonge)                                 #36       831b2a100795f36649f0c3d79b7839a95f771a05

0.10.2
  - return DECIMAL and NEWDECIMAL as string in binary prot   #40       969fba6ff1dbf14d53d3efc9f94083b8306cf0b5

0.10.1
  - Added ping command                                       #38       cbca8648d1282fb57e55b3735c3b4d9a46d89d7b

0.9.2
  - correctly parse NULL result for string and number        #35       0a4ac65ec812f75861dc00c9243921d5d6602914
  - do not pollute global namespace from evaled parser       #11       4b6ddaf0f70150945d0fea804db9106f343a0e51

0.9.1
  - PoolClaster ported from node-mysql                       #34

0.8.21
  - Fix in error message parsing (Noam Wasersprung)          #31       6cc80a67eaa3baac7dd8eee7182c9eb00977e81a
  - return insert/delete header for insert/delete commands   #32       72aa8fe70981d7410a10edb9d7921e5d6ce1d3ca

0.8.20
  - Make packet parser work with 0.11 ondata(buffer) with no start,end 9005fd1
  - Allow to use Date-like objects as date parameters (Amir Livneh)    6138dad0581fd5e2c45e1ce0b999e334db8979cf

0.8.19
  - Multiple results support in text protocol #15                      4812adaf1aa5b1dfa775a6cf0fa3bae54a7827d0
  - Use connection flags from createConnection parameters/url string   9218f055ceeb95ae7205348e06c07b89b799d031
