// cost of loading the library in a fresh process: run several times
const t=process.hrtime.bigint();require(process.argv[2]);console.log(Number(process.hrtime.bigint()-t)/1e6,'ms',Object.keys(require.cache).length,'modules');
