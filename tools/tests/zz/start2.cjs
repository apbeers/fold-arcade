const R=process.argv[2]+'/tools/tests/lib/browser.cjs';
const { BASE, DUO_OPEN, launch, page, until } = require(R);
(async()=>{ const b=await launch({gl:true});
 for (const o of [{draws:'asked'},{fast3d:{shaders:false,shadows:false}},{draws:'asked'},{fast3d:{shaders:false,shadows:false}}]) { const t=Date.now(), out=[];const L=(w)=>out.push(w+' '+(Date.now()-t));
  const {ctx,p}=await page(b,DUO_OPEN,{duo:true,standalone:true,inner:869,...o});
  const dbg=(f)=>p.evaluate(async(f)=>new Function('d',f)((await import('/games/cragmoor/game.js'))._debug),f).catch(()=>null);
  await p.goto(BASE+'play.html?g=cragmoor'); L('goto');
  await until(()=>dbg('return !!d.S&&!!d.world'),20000,30); L('world');
  for(let i=0;i<10;i++) await p.evaluate(()=>new Promise(r=>requestAnimationFrame(r))); L('10 frames');
  for(let i=0;i<4&&(await dbg('return d.S.phase'))==='title';i++){ await p.keyboard.press('z'); await p.waitForTimeout(150);} L('pressed');
  await until(()=>dbg('return d.S.phase==="play"&&!d.S.player.frozen'),60000,30); L('play');
  const n=await p.evaluate(()=>new Promise(r=>{let n=0;const t=performance.now();(function f(){n++; if(performance.now()-t>3000) r(n/3); else requestAnimationFrame(f);})()})); 
  console.log(JSON.stringify(o).slice(0,25),out.join(', '),'fps',n.toFixed(1)); await ctx.close(); }
 await b.close(); })();
