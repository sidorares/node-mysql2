// Are mysql2's hand-written converters still faster than the built-ins? Uses the real Packet methods.
// usage: <runtime> folklore.js [case]   (one fresh process per case)
const path=require('path');const R=path.resolve(__dirname,'../../..');const N=4096;
let s=1;const rnd=()=>(s=Math.imul(s,48271)>>>0)/4294967296;
const pack=strs=>Buffer.concat(strs.map(x=>{const b=Buffer.from(x);return Buffer.concat([Buffer.from([b.length]),b])}));
const gen=f=>pack(Array.from({length:N},(_,i)=>f(i)));const digits=n=>String(Math.floor((0.1+rnd()*0.9)*10**n));
const data={int1:()=>gen(()=>digits(1)),int4:()=>gen(()=>digits(4)),int8:()=>gen(()=>digits(8)),int13:()=>gen(()=>digits(13)),
 float:()=>gen(()=>(rnd()*1e4).toFixed(2)),float12:()=>gen(()=>(rnd()*1e4).toFixed(8)),
 datetime:()=>gen(i=>new Date(1.6e12+i*6e4).toISOString().slice(0,19).replace('T',' ')),
 str4:()=>gen(()=>Math.floor(rnd()*1e8).toString(36).padStart(4,'x').slice(0,4)),str8:()=>gen(()=>Math.floor(rnd()*1e12).toString(36).padStart(8,'x').slice(0,8)),
 str20:()=>gen(i=>('some text value '+i+'......').slice(0,20)),str20u:()=>gen(i=>('zażółć '+i+'............').slice(0,16))};
const raw=f=>p=>{const l=p.buffer[p.offset++];const o=p.offset;p.offset+=l;return f(p.buffer,o,o+l)};
const cases={};const add=(d,name,f)=>{cases[`${d} | ${name}`]=[d,f]};
for(const d of ['int1','int4','int8','int13']){add(d,'mysql2 digit loop',p=>p.parseLengthCodedInt(false));add(d,'Number(latin1Slice)',raw((b,o,e)=>Number(b.latin1Slice(o,e))));add(d,'+toString(latin1)',raw((b,o,e)=>+b.toString('latin1',o,e)))}
for(const d of ['float','float12']){add(d,'mysql2 digit loop',p=>p.parseLengthCodedFloat());add(d,'Number(latin1Slice)',raw((b,o,e)=>Number(b.latin1Slice(o,e))))}
add('datetime','mysql2 local',p=>p.parseDateTime('local'));add('datetime','mysql2 Z',p=>p.parseDateTime('Z'));
add('datetime','new Date(string)',raw((b,o,e)=>new Date(b.latin1Slice(o,e))));add('datetime','new Date(string+Z)',raw((b,o,e)=>new Date(b.latin1Slice(o,e)+'Z')));
for(const d of ['str4','str8','str20','str20u']){add(d,'mysql2',p=>p.readLengthCodedString('utf8'));add(d,'utf8Slice',raw((b,o,e)=>b.utf8Slice(o,e)));add(d,'toString',raw((b,o,e)=>b.toString('utf8',o,e)))}
const pick=process.argv[2];
if(!pick){const {spawnSync}=require('child_process');console.log(process.versions.bun?'bun '+process.versions.bun:'node '+process.version+' v8 '+process.versions.v8);
 for(const k in cases){const r=spawnSync(process.execPath,[__filename,k],{encoding:'utf8'});process.stdout.write(r.status===0?r.stdout:k+' failed\n')}}
else{const Packet=require(R+'/lib/packets/packet.js');const [d,f]=cases[pick];const b=data[d]();const p=new Packet(0,b,0,b.length);const out=new Array(N);
 const run=()=>{p.offset=0;for(let i=0;i<N;i++)out[i]=f(p)};for(let i=0;i<600;i++)run();let best=1e9;
 for(let r=0;r<7;r++){const t=process.hrtime.bigint();for(let i=0;i<150;i++)run();best=Math.min(best,Number(process.hrtime.bigint()-t)/(150*N))}console.log(pick.padEnd(34),best.toFixed(1))}
