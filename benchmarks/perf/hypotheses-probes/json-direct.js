// decode 50 rows x 8 columns to objects + JSON.stringify, against JSON text built straight from decoded values
const rows=50;const names=['id','email','name','status','age','balance','city','created_at'];
const vals=r=>[String(r+1000),`user${r}@example.com`,`Some Name ${r}`,'active',String(20+r),'1234.56','Melbourne','2026-01-01 10:00:00'];
const num=[1,0,0,0,1,0,0,0];const bufs=Array.from({length:rows},(_,r)=>{const p=[];for(const v of vals(r)){p.push(Buffer.from([v.length]),Buffer.from(v))}return Buffer.concat(p)});
const lit=names.map((n,i)=>(i?',':'{')+JSON.stringify(n)+':');
function objects(){const out=[];for(const b of bufs){let o=0;const r={};for(let i=0;i<8;i++){const l=b[o++];if(num[i]){let n=0;for(let j=0;j<l;j++)n=n*10+b[o+j]-48;r[names[i]]=n}else r[names[i]]=b.utf8Slice(o,o+l);o+=l}out.push(r)}return Buffer.from(JSON.stringify(out))}
const esc=new Uint8Array(256);for(let i=0;i<32;i++)esc[i]=1;esc[34]=1;esc[92]=1;const litB=lit.map(x=>Buffer.from(x));const scratch=Buffer.allocUnsafe(1<<20);
function direct(){let w=0;scratch[w++]=91;for(let k=0;k<rows;k++){const b=bufs[k];let o=0;if(k)scratch[w++]=44;for(let i=0;i<8;i++){const L=litB[i];for(let j=0;j<L.length;j++)scratch[w++]=L[j];const l=b[o++];if(num[i]){for(let j=0;j<l;j++)scratch[w++]=b[o+j]}else{scratch[w++]=34;for(let j=0;j<l;j++){const c=b[o+j];if(esc[c])throw 0;scratch[w++]=c}scratch[w++]=34}o+=l}scratch[w++]=125}scratch[w++]=93;return Buffer.from(scratch.subarray(0,w))}
if(!objects().equals(direct()))throw new Error('output differs');
for(const [n,f] of [['objects + JSON.stringify',objects],['wire bytes to JSON',direct]]){for(let i=0;i<2e4;i++)f();const t=process.hrtime.bigint();for(let i=0;i<3e4;i++)f();console.log(n.padEnd(26),(Number(process.hrtime.bigint()-t)/3e7).toFixed(1),'us per 50 rows')}
