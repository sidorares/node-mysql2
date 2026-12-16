// integers of 8-15 digits: digit loop vs 4-digit groups; results kept (array) or only summed
const N=4096,L=+process.argv[2],mode=process.argv[3],keep=process.argv[4]==='keep';
let s=7;const rnd=()=>(s=Math.imul(s,48271)>>>0)/4294967296;
const b=Buffer.concat(Array.from({length:N},()=>Buffer.from(String.fromCharCode(L)+String(Math.floor((0.1+rnd()*0.9)*10**L)))));
class P{constructor(b){this.buffer=b;this.offset=0}
 loop(){const l=this.buffer[this.offset++];let r=0;const e=this.offset+l;while(this.offset<e){r*=10;r+=this.buffer[this.offset]-48;this.offset++}return r}
 group(){const b=this.buffer;let o=this.offset;const l=b[o++];const e=o+l;let r=0;while(e-o>=4){r=r*10000+(b[o]*1000+b[o+1]*100+b[o+2]*10+b[o+3]-53328);o+=4}while(o<e)r=r*10+b[o++]-48;this.offset=e;return r}}
const p=new P(b),out=new Array(N);let x=0;const run=()=>{p.offset=0;if(keep)for(let i=0;i<N;i++)out[i]=p[mode]();else for(let i=0;i<N;i++)x+=p[mode]()};
p.offset=0;for(let i=0;i<N;i++){const o=p.offset,a=p.loop();p.offset=o;if(a!==p.group())throw new Error('mismatch')}
for(let i=0;i<800;i++)run();let best=1e9;for(let r=0;r<7;r++){const t=process.hrtime.bigint();for(let i=0;i<200;i++)run();best=Math.min(best,Number(process.hrtime.bigint()-t)/(200*N))}
console.log(process.version.padEnd(10),L,'digits',mode.padEnd(6),keep?'kept  ':'summed',best.toFixed(1));
