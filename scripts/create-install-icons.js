// Original Nearby install icon: a white route-shaped N on a teal field.
// Rasterized locally, without external artwork or packages.
import {writeFileSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
const crc32=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;};
function chunk(type,bytes){const name=Buffer.from(type),size=Buffer.alloc(4),check=Buffer.alloc(4);size.writeUInt32BE(bytes.length);check.writeUInt32BE(crc32(Buffer.concat([name,bytes])));return Buffer.concat([size,name,bytes,check]);}
function distance(x,y,ax,ay,bx,by){const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));return Math.hypot(x-ax-t*dx,y-ay-t*dy);}
for(const size of [192,512]){
 const bytes=Buffer.alloc(size*(1+size*3)),ihdr=Buffer.alloc(13);
 ihdr.writeUInt32BE(size,0);ihdr.writeUInt32BE(size,4);ihdr[8]=8;ihdr[9]=2;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  let hits=0;for(let sy=0;sy<4;sy++)for(let sx=0;sx<4;sx++){
   const u=(x+(sx+.5)/4)/size,v=(y+(sy+.5)/4)/size;
   if(Math.min(distance(u,v,.32,.68,.32,.32),distance(u,v,.32,.32,.68,.68),distance(u,v,.68,.68,.68,.32))<.049)hits++;
  }
  const a=hits/16,base=[20,77,71],white=[244,255,247],i=y*(size*3+1)+1+x*3;
  for(let c=0;c<3;c++)bytes[i+c]=Math.round(base[c]*(1-a)+white[c]*a);
 }
 const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(bytes)),chunk('IEND',Buffer.alloc(0))]);
 writeFileSync(new URL('../apps/web/install-icon-'+size+'.png',import.meta.url),png);
}
