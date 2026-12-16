const L=+process.argv[2];const sql=('SELECT `a`,'.repeat(200)).slice(0,L);const flat=Buffer.from(sql).toString();
const o={sql:flat,nestTables:undefined,rowsAsArray:false};const key=o=>`${typeof o.nestTables}/${o.nestTables}/${o.rowsAsArray}${o.sql}`;
const m=new Map([[key(o),1]]),m2=new Map([[flat,1]]);let x=0;
for(const [n,f] of [['key per call (today)',()=>{x+=m.get(key(o))}],['sql string as key',()=>{x+=m2.get(o.sql)}]]){for(let i=0;i<2e5;i++)f();const t=process.hrtime.bigint();for(let i=0;i<1e6;i++)f();console.log(L,'chars',n.padEnd(22),(Number(process.hrtime.bigint()-t)/1e6).toFixed(0),'ns')}
