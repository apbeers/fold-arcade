const R=require('path').resolve('tools/tests/lib/browser.cjs');
const { BASE, DUO_OPEN, launch, page, until, frame } = require(R); const fs=require('fs');
const cpu=()=>{ let out={}; for(const d of fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x))) try{ const s=fs.readFileSync(`/proc/${d}/stat`,'utf8'), c=fs.readFileSync(`/proc/${d}/cmdline`,'utf8'); if(!/headless/.test(c)) continue; const f=s.slice(s.lastIndexOf(')')+2).split(' '); const k=(c.match(/--type=([\w-]+)/)||[,'main'])[1]; out[k]=(out[k]||0)+(+f[11])+(+f[12]); }catch{} return out; };
(async()=>{ const b=await launch({gl:true});
  const {ctx,p}=await page(b,DUO_OPEN,{duo:true,standalone:true,inner:869,draws:'asked',low:true});
  const dbg=(f)=>p.evaluate(async(f)=>new Function('d',f)((await import('/games/cragmoor/game.js'))._debug),f);
  const span=async(w,fn)=>{const a=cpu(),t=Date.now(); await fn(); const b2=cpu(), s=(Date.now()-t)/1000; console.log(w,s.toFixed(1)+'s', Object.keys(b2).map(k=>k+' '+(((b2[k]-(a[k]||0))/100)/s).toFixed(2)).join(', '));};
  await span('start',async()=>{ await p.goto(BASE+'play.html?g=cragmoor'); await until(()=>dbg('return !!d.S&&!!d.world'),20000,30);});
  for(const n of [1,2,3,4,5,6]) await span('title'+n,()=>p.waitForTimeout(2000)); console.log(JSON.stringify(await dbg('return [d.S.name,d.world.radius,d.world.chunks.size,d.world.ready]')));
  for(let i=0;i<4&&(await dbg('return d.S.phase'))==='title';i++){ await p.keyboard.press('z'); await p.waitForTimeout(300);}
  await until(()=>dbg('return d.S.phase==="play"&&!d.S.player.frozen'),60000,30);
  await span('play',()=>p.waitForTimeout(4000));
  await dbg('d.R.real=d.R.frame; d.R.frame=()=>{}'); await span('no R.frame',()=>p.waitForTimeout(3000));
  await dbg('document.querySelectorAll("canvas").forEach(c=>c.style.visibility="hidden")'); await span('canvases hidden',()=>p.waitForTimeout(3000));
 await b.close(); })();
