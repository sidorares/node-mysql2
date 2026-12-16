// first-use cost of a generated row parser per distinct result shape
const R=process.argv[2],N=+process.argv[3],rows=+process.argv[4];
const get=require(R+'/lib/parsers/text_parser.js');const st=require(R+'/lib/parsers/static_text_parser.js');
const CC=require(R+'/lib/connection_config.js');const Packet=require(R+'/lib/packets/packet.js');
const cfg=new CC({});const K=300;
const val=Buffer.from('12345678');const body=Buffer.concat(Array.from({length:N},()=>Buffer.concat([Buffer.from([8]),val])));const b=Buffer.concat([Buffer.alloc(4),body]);
const shapes=Array.from({length:K},(_,s)=>Array.from({length:N},(_,i)=>({name:`c${s}_${i}`,columnType:i%2?3:253,characterSet:45,encoding:'utf8',flags:0,decimals:0,table:'t'})));
for(const [n,f] of [['compiled',s=>new (get(s,CC.queryOptions(cfg,{}),cfg))(s)],['static',s=>st(s,CC.queryOptions(cfg,{}),cfg)]]){
 const ts=[];for(const s of shapes){const t=process.hrtime.bigint();const p=f(s);const o=CC.queryOptions(cfg,{});for(let r=0;r<rows;r++){p.next(new Packet(0,b,0,b.length),s,o)}ts.push(Number(process.hrtime.bigint()-t)/1e3)}
 ts.sort((a,b)=>a-b);console.log(N,'cols',rows,'rows',n.padEnd(9),'median',ts[K/2].toFixed(1),'us  p95',ts[Math.floor(K*.95)].toFixed(1))}
