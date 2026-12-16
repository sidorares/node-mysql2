// ns per value for ways to turn wire bytes into JS values; one variant per process
const variant=process.argv[2],N=4096;
const rnd=(()=>{let s=1;return()=>(s=Math.imul(s,48271)>>>0)/4294967296})();
function pack(strs){return {b:Buffer.concat(strs.flatMap(s=>[Buffer.from([s.length]),Buffer.from(s)])),n:strs.length,strs}}
const ints=pack(Array.from({length:N},()=>String(10000000+Math.floor(rnd()*89999999))));
const i4=pack(Array.from({length:N},()=>String(Math.floor(rnd()*9999))));
const dt=pack(Array.from({length:N},(_,i)=>new Date(1.7e12+i*60000).toISOString().slice(0,19).replace('T',' ')));
const dbl=Buffer.alloc(N*8);for(let i=0;i<N;i++)dbl.writeDoubleLE(rnd()*1e6,i*8);
const i32=Buffer.alloc(N*4);for(let i=0;i<N;i++)i32.writeInt32LE((rnd()*2**32)|0,i*4);
const dv=new DataView(dbl.buffer,dbl.byteOffset,dbl.length);
class P{constructor(b){this.buffer=b;this.offset=0}
 digit(){const l=this.buffer[this.offset++];let r=0;const e=this.offset+l;while(this.offset<e){r=r*10+(this.buffer[this.offset]-48);this.offset++}return r}
 swar(){const b=this.buffer;let o=this.offset;const l=b[o++];const e=o+l;let r=0;while(e-o>=4){r=r*10000+(b[o]*1000+b[o+1]*100+b[o+2]*10+b[o+3]-53328);o+=4}while(o<e)r=r*10+b[o++]-48;this.offset=e;return r}
 num(){const l=this.buffer[this.offset++];const s=this.buffer.latin1Slice(this.offset,this.offset+l);this.offset+=l;return Number(s)}
}
const two=(b,o)=>b[o]*10+b[o+1]-528;
const loops={
 'int8 digit loop':()=>{const p=new P(ints.b);let x=0;for(let i=0;i<N;i++)x+=p.digit();return x},
 'int8 4 digits at once':()=>{const p=new P(ints.b);let x=0;for(let i=0;i<N;i++)x+=p.swar();return x},
 'int8 via string':()=>{const p=new P(ints.b);let x=0;for(let i=0;i<N;i++)x+=p.num();return x},
 'int1-4 digit loop':()=>{const p=new P(i4.b);let x=0;for(let i=0;i<N;i++)x+=p.digit();return x},
 'int1-4 4 digits at once':()=>{const p=new P(i4.b);let x=0;for(let i=0;i<N;i++)x+=p.swar();return x},
 'double readDoubleLE':()=>{let x=0;for(let i=0;i<N;i++)x+=dbl.readDoubleLE(i*8);return x},
 'double DataView':()=>{let x=0;for(let i=0;i<N;i++)x+=dv.getFloat64(i*8,true);return x},
 'int32 readInt32LE':()=>{let x=0;for(let i=0;i<N;i++)x+=i32.readInt32LE(i*4);return x},
 'int32 inline shifts':()=>{let x=0;for(let i=0,o=0;i<N;i++,o+=4)x+=i32[o]|(i32[o+1]<<8)|(i32[o+2]<<16)|(i32[o+3]<<24);return x},
 'datetime Date.UTC':()=>{const b=dt.b;let x=0;for(let i=0,o=1;i<N;i++,o+=20){x+=new Date(Date.UTC(two(b,o)*100+two(b,o+2),two(b,o+5)-1,two(b,o+8),two(b,o+11),two(b,o+14),two(b,o+17))).getTime()}return x},
 'datetime last-day memo':()=>{const b=dt.b;let x=0,k=-1,d=0;for(let i=0,o=1;i<N;i++,o+=20){const y=two(b,o)*100+two(b,o+2),m=two(b,o+5),dd=two(b,o+8),q=y*512+m*32+dd;if(q!==k){k=q;d=Date.UTC(y,m-1,dd)}x+=new Date(d+two(b,o+11)*3600000+two(b,o+14)*60000+two(b,o+17)*1000).getTime()}return x},
 'datetime as string':()=>{const b=dt.b;let x=0;for(let i=0,o=1;i<N;i++,o+=20)x+=b.latin1Slice(o,o+19).length;return x},
};
if(!variant){const {execFileSync}=require('child_process');for(const k in loops)process.stdout.write(execFileSync(process.execPath,[__filename,k]));}
else{const f=loops[variant];let x=0;for(let i=0;i<2000;i++)x+=f();let best=1e9;for(let r=0;r<5;r++){const t=process.hrtime.bigint();for(let i=0;i<500;i++)x+=f();best=Math.min(best,Number(process.hrtime.bigint()-t)/(500*N))}console.log(variant.padEnd(26),best.toFixed(1),'ns  check',f())}
