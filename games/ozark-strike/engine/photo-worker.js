// Runs beside the game: turns one photo of the land into the packed form computers' graphics cards read directly
// (DXT1, with its smaller copies), so the big sharp photos take an eighth of the memory and never stall a frame.
function enc(px,w,h){const out=new Uint8Array(Math.max(1,w>>2)*Math.max(1,h>>2)*8);let o=0;const R=new Int32Array(16),G=new Int32Array(16),B=new Int32Array(16);
for(let y=0;y<h;y+=4)for(let x=0;x<w;x+=4){let r0=255,g0=255,b0=255,r1=0,g1=0,b1=0,k=0,sr=0,sg=0,sb=0;
for(let j=0;j<4;j++)for(let i=0;i<4;i++){const q=(Math.min(h-1,y+j)*w+Math.min(w-1,x+i))*4,r=px[q],g=px[q+1],b=px[q+2];R[k]=r;G[k]=g;B[k++]=b;sr+=r;sg+=g;sb+=b;
if(r<r0)r0=r;if(r>r1)r1=r;if(g<g0)g0=g;if(g>g1)g1=g;if(b<b0)b0=b;if(b>b1)b1=b}
sr>>=4;sg>>=4;sb>>=4;let cr=0,cb=0;for(k=0;k<16;k++){const g=G[k]-sg;cr+=(R[k]-sr)*g;cb+=(B[k]-sb)*g}
let i=(r1-r0)>>4;r0+=i;r1-=i;i=(g1-g0)>>4;g0+=i;g1-=i;i=(b1-b0)>>4;b0+=i;b1-=i;
if(cr<0){i=r0;r0=r1;r1=i}if(cb<0){i=b0;b0=b1;b1=i}
let c1=((r1*249+1014)>>11)<<11|((g1*253+505)>>10)<<5|((b1*249+1014)>>11),c0=((r0*249+1014)>>11)<<11|((g0*253+505)>>10)<<5|((b0*249+1014)>>11);
if(c1<c0){i=c0;c0=c1;c1=i;i=r0;r0=r1;r1=i;i=g0;g0=g1;g1=i;i=b0;b0=b1;b1=i}
let bits=0;if(c1!==c0){const dr=r1-r0,dg=g1-g0,db=b1-b0,s=3/(dr*dr+dg*dg+db*db||1);
for(k=15;k>=0;k--){let t=((R[k]-r0)*dr+(G[k]-g0)*dg+(B[k]-b0)*db)*s+.5|0;t=t<0?0:t>3?3:t;bits=bits<<2|(t===3?0:t===2?2:t===1?3:1)}}
out[o]=c1&255;out[o+1]=c1>>8;out[o+2]=c0&255;out[o+3]=c0>>8;out[o+4]=bits&255;out[o+5]=bits>>8&255;out[o+6]=bits>>16&255;out[o+7]=bits>>>24;o+=8}return out}
function half(p,w,h){const W=w>>1,H=h>>1,q=new Uint8ClampedArray(W*H*4);for(let y=0;y<H;y++)for(let x=0;x<W;x++){const a=(y*2*w+x*2)*4,b=a+w*4,o=(y*W+x)*4;for(let c=0;c<3;c++)q[o+c]=(p[a+c]+p[a+4+c]+p[b+c]+p[b+4+c]+2)>>2;q[o+3]=255}return q}
onmessage=async e=>{const{id,buf,max}=e.data;try{const bm=await createImageBitmap(buf);const size=Math.min(max,bm.width),cv=new OffscreenCanvas(size,size),c=cv.getContext('2d',{willReadFrequently:true});c.drawImage(bm,0,0,size,size);bm.close();
let p=c.getImageData(0,0,size,size).data,w=size;const mips=[];while(w>=4){mips.push({data:enc(p,w,w),width:w,height:w});if(w===4)break;p=half(p,w,w);w>>=1}
postMessage({id,mips,size},mips.map(m=>m.data.buffer))}catch(x){postMessage({id,err:String(x)})}}
