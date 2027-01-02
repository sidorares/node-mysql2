declare interface FieldPacket {
  readonly constructor: {
    name: 'FieldPacket';
  };
  readonly catalog: string;
  readonly charsetNr?: number;
  readonly db?: string;
  readonly schema?: string;
  readonly characterSet?: number;
  readonly decimals: number;
  readonly default?: any;
  readonly flags: number | string[];
  readonly length?: number;
  readonly name: string;
  readonly orgName: string;
  readonly orgTable: string;
  readonly protocol41?: boolean;
  readonly table: string;
  readonly type?: number;
  readonly columnType?: number;
  readonly zerofill?: boolean;
  readonly typeName?: string;
  readonly encoding?: string;
  readonly columnLength?: number;
  /**
   * MariaDB extended data type name (e.g. `uuid`, `inet4`, `inet6`, `point`),
   * available when the server supports the MARIADB_CLIENT_EXTENDED_METADATA
   * capability (MariaDB 10.5+)
   */
  readonly extendedTypeName?: string;
  /**
   * MariaDB extended format name (e.g. `json`), available when the server
   * supports the MARIADB_CLIENT_EXTENDED_METADATA capability (MariaDB 10.5+)
   */
  readonly extendedFormat?: string;
}

export { FieldPacket };
