// 100 rows x 40 columns of 10-byte text: eager objects vs prototype getters, by number of columns read
const C=40,R=100,used=+process.argv[2],mode=process.argv[3];
const row=Buffer.concat(Array.from({length:C},(_,i)=>Buffer.from('\n'+('v'+i+'xxxxxxxxxx').slice(0,10))));const bufs=Array.from({length:R},()=>Buffer.from(row));
const names=Array.from({length:C},(_,i)=>'c'+i);
const eager=new Function('b','return {'+names.map((n,i)=>`${n}:b.utf8Slice(${i*11+1},${i*11+11})`).join(',')+'}');
const Lazy=new Function('return class{constructor(b){this._b=b;const o=new Uint16Array('+C+');let p=0;for(let i=0;i<'+C+';i++){const l=b[p++];o[i]=p;p+=l}this._o=o}'+names.map((n,i)=>`get ${n}(){const s=this._o[${i}];return this._b.utf8Slice(s,s+this._b[s-1])}`).join('')+'}')();
const touch=new Function('r','return '+names.slice(0,used).map(n=>`r.${n}.length`).join('+'));
const f=()=>{let x=0;const out=new Array(R);for(let i=0;i<R;i++)out[i]=mode==='lazy'?new Lazy(bufs[i]):eager(bufs[i]);for(let i=0;i<R;i++)x+=touch(out[i]);return x};
let x=0;for(let i=0;i<3000;i++)x+=f();const t=process.hrtime.bigint();for(let i=0;i<3000;i++)x+=f();console.log('read',used,'of',C,mode.padEnd(6),(Number(process.hrtime.bigint()-t)/(3000*R)).toFixed(0),'ns/row');
