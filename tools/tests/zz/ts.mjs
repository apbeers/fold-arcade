// timeline: node ts.mjs <test file> : each output line with the time since the last and since start
import { spawn } from 'node:child_process'; import { createInterface } from 'node:readline';
const t0=Date.now(); let last=t0; const p=spawn('node',process.argv.slice(2),{stdio:['ignore','pipe','inherit']});
createInterface({input:p.stdout}).on('line',l=>{const n=Date.now(); if(n-last>(+process.env.MIN||300)) console.log(String(n-last).padStart(6),String(n-t0).padStart(7),l.slice(0,130)); last=n;});
p.on('exit',()=>console.log('exit',Date.now()-last,'after last line; total',Date.now()-t0));
