'use strict';

// Rasterize the projected level into one small image. The HUD stays at display resolution.
const miniColors={
  'street-floor':'#78786a','terminal-floor':'#374347','track-bed':'#514e43',rail:'#b4b4a1','rail-amber':'#cb9659',
  facade:'#a49d88',brickwork:'#8c6959',vault:'#47565a','vault-ceiling':'#253335','yard-wall':'#858575',
  concrete:'#a4a395','container-steel':'#a45f49','rust-roof':'#705348','lamp-glass':'#f6d391',
  'crate-wood':'#9b805c','hot-coil':'#f6a24c',copper:'#ba7843',receiver:'#52656a',
  'alloy-light':'#bac1af',gunmetal:'#465357',rubber:'#303d3e',lens:'#71c0d7',enameled:'#425c5e',
  sector:'#8c653c','green-sign':'#52764e','green-orb':'#a6e98c','red-orb':'#f78365',
  'pulse-light':'#95e0eb','pulse-streak':'#ddffff',leather:'#665243',
  'train-chassis':'#474d48','train-roof':'#8b9185','train-side':'#a7b3a7','train-window':'#3d5960',
  'train-doorwell':'#34413c','train-step':'#a7a18c','train-number':'#46534d','train-destination':'#35453e',
  'train-door-light':'#efbd61','train-headlamp':'#ffefb4','train-wheel':'#383e3b',
  'coast-ground':'#aaa084','coast-shingle':'#8b897b','coast-bank':'#827d6c','coast-water':'#709197',
  'coast-deck':'#907b60','coast-interior':'#77634c','coast-timber':'#826b54','coast-cinnabar':'#a45b47',
  'coast-sage':'#739187','coast-ochre':'#b88e57','coast-cream':'#d3c7a7','coast-roof':'#64594d',
  'coast-door':'#536c60','coast-tar':'#464d47','coast-sign':'#47625b','coast-box':'#71513d',
  'coast-brass':'#e7b75c','coast-shutter':'#485e63','coast-hat':'#425055','coast-knit':'#56615c',
  'coast-oilskin':'#ae955f','coast-chrome':'#d9e0d4','coast-trousers':'#566362','coast-skin':'#cda582',
  'coast-beard':'#d2cbb8','coast-forest':'#455e56','coast-island':'#657d72','coast-hull':'#487e79',
  'coast-window':'#aec2b9','coast-net':'#737e66','coast-lamp':'#ffd391','coast-rod':'#3a4a4a','coast-cork':'#be9866',
  'coast-boots':'#3e4845','coast-spire':'#567078',rift:'#559db8',realHalo:'#ffc362',orb:'#86dffc',
  returnOrb:'#ffb65b',trap:'#ff806c',ring:'#ecc584','clock-face':'#d6caac','contact-shadow':'#52564a'
};
function miniSurface(node){
  let material='',color='#889184';
  for(const token of node.classList){if(miniColors[token]){material=token;color=miniColors[token]}}
  const shade=1-(Number(node.style.getPropertyValue('--shade'))||0)*.88;
  const rgb=[1,3,5].map(i=>Math.round(parseInt(color.slice(i,i+2),16)*shade));
  let outline;
  if(node.style.clipPath.startsWith('polygon(')){
    outline=node.style.clipPath.slice(8,-1).split(',').map(p=>p.trim().split(/\s+/).map(s=>parseFloat(s)/100));
  }
  const ring=['realHalo','rift','ring','trap'].includes(material);
  if(ring||['orb','returnOrb','clock-face','red-orb','green-orb'].includes(material)){
    outline=Array.from({length:14},(_,i)=>[.5+.485*Math.cos(i*Math.PI/7),.5+.485*Math.sin(i*Math.PI/7)]);
  }
  return {color:(0xff000000|(rgb[0]<<16)|(rgb[1]<<8)|rgb[2])>>>0,outline,ring,words:node.textContent,actor:node.dataset.atlas,material};
}
const miniFrameCache=new Map();
function miniFrame(name,index){
  const key=name+':'+index;
  if(miniFrameCache.has(key))return miniFrameCache.get(key);
  const art=miniArt[name],encoded=atob(art.cells[index]),pixels=new Uint32Array(art.w*art.h);
  let offset=0;
  for(let i=0;i<encoded.length;i+=2){
    const end=offset+encoded.charCodeAt(i);
    pixels.fill(art.palette[encoded.charCodeAt(i+1)],offset,end);offset=end;
  }
  const frame={pixels,w:art.w,h:art.h};miniFrameCache.set(key,frame);return frame;
}
class MiniLayer{
  constructor(layer){
    this.batches=new Set();this.dirty=true;
    this.output=document.createElement('img');this.output.alt='';this.output.className='mini-world';
    layer.append(this.output);
  }
  resize(w,h){
    if(w===this.width&&h===this.height)return;
    this.width=w;this.height=h;
    const ratio=Math.min(1,480/w,270/h);
    this.w=Math.max(1,Math.round(w*ratio));this.h=Math.max(1,Math.round(h*ratio));
    this.sx=this.w/w;this.sy=this.h/h;
    // A top-down 32-bit bitmap keeps every row aligned without copying or flipping pixels.
    this.bytes=new ArrayBuffer(56+4*this.w*this.h);
    const head=new DataView(this.bytes);
    head.setUint16(0,0x4d42,true);head.setUint32(2,this.bytes.byteLength,true);head.setUint32(10,56,true);
    head.setUint32(14,40,true);head.setInt32(18,this.w,true);head.setInt32(22,-this.h,true);
    head.setUint16(26,1,true);head.setUint16(28,32,true);
    this.pixels=new Uint32Array(this.bytes,56);this.sky=new Uint32Array(this.pixels.length);
    const boss=this.output.closest('#world').dataset.stage==='boss';
    const top=boss?[18,31,43]:[112,143,156],bottom=boss?[46,68,73]:[200,199,171];
    for(let y=0;y<this.h;y++){
      const t=Math.min(1,y/(this.h*.65)),[r,g,b]=top.map((v,i)=>Math.round(v+(bottom[i]-v)*t));
      this.sky.fill(0xff000000|(r<<16)|(g<<8)|b,y*this.w,(y+1)*this.w);
    }
    this.dirty=true;
  }
  dispose(){
    this.disposed=true;
    if(this.currentURL)URL.revokeObjectURL(this.currentURL);
    if(this.pendingURL)URL.revokeObjectURL(this.pendingURL);
  }
  present(){
    const url=URL.createObjectURL(new Blob([this.bytes],{type:'image/bmp'}));
    this.pendingURL=url;
    const img=new Image();
    img.onload=()=>{
      if(this.disposed)return;
      const previous=this.currentURL;
      this.output.src=url;this.currentURL=url;this.pendingURL=null;
      if(previous)URL.revokeObjectURL(previous);
    };
    img.onerror=()=>{URL.revokeObjectURL(url);this.pendingURL=null};
    img.src=url;
  }
  polygon(pts,ink){
    const ys=pts.map(p=>p[1]),first=Math.max(0,Math.ceil(Math.min(...ys)-.5)),last=Math.min(this.h,Math.ceil(Math.max(...ys)-.5));
    const edges=[];
    for(let y=first;y<last;y++){
      edges.length=0;const scan=y+.5;
      for(let i=0,j=pts.length-1;i<pts.length;j=i++){
        const a=pts[j],b=pts[i];
        if((a[1]>scan)!==(b[1]>scan))edges.push(a[0]+(scan-a[1])*(b[0]-a[0])/(b[1]-a[1]));
      }
      edges.sort((a,b)=>a-b);
      for(let i=0;i+1<edges.length;i+=2){
        const left=Math.max(0,Math.ceil(edges[i]-.5)),right=Math.min(this.w,Math.ceil(edges[i+1]-.5));
        if(right>left)this.pixels.fill(ink,y*this.w+left,y*this.w+right);
      }
    }
  }
  line(a,b,ink){
    const dx=b[0]-a[0],dy=b[1]-a[1];
    let start=0,end=1;
    for(const [p,q] of [[-dx,a[0]],[dx,this.w-1-a[0]],[-dy,a[1]],[dy,this.h-1-a[1]]]){
      if(!p){if(q<0)return;continue}
      const t=q/p;if(p<0)start=Math.max(start,t);else end=Math.min(end,t);
    }
    if(end<start)return;
    const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))*(end-start)));
    for(let i=0;i<=steps;i++){
      const t=start+(end-start)*i/steps;
      this.pixels[Math.round(a[1]+dy*t)*this.w+Math.round(a[0]+dx*t)]=ink;
    }
  }
  sprite(cmd){
    const {frame,x,y,w,h,u,v,du,dv,opacity}=cmd;
    const left=Math.max(0,Math.ceil(x-.5)),top=Math.max(0,Math.ceil(y-.5));
    const right=Math.min(this.w,Math.ceil(x+w-.5)),bottom=Math.min(this.h,Math.ceil(y+h-.5));
    for(let py=top;py<bottom;py++){
      const row=Math.min(frame.h-1,Math.max(0,Math.floor((v+(py+.5-y)*dv/h)*frame.h)))*frame.w;
      for(let px=left;px<right;px++){
        const column=Math.min(frame.w-1,Math.max(0,Math.floor((u+(px+.5-x)*du/w)*frame.w)));
        const ink=frame.pixels[row+column];
        if(ink&&(opacity>=1||((px+py)&3)<opacity*4))this.pixels[py*this.w+px]=ink;
      }
    }
  }
  label(text,pts){
    const xx=pts.map(p=>p[0]),yy=pts.map(p=>p[1]);
    const l=Math.min(...xx),r=Math.max(...xx),t=Math.min(...yy),b=Math.max(...yy);
    const size=Math.floor(Math.min((b-t)/11,(r-l)/(7*text.length)));
    if(size<1)return;
    const x=Math.round((l+r-text.length*7*size)/2),y=Math.round((t+b-10*size)/2);
    for(let n=0;n<text.length;n++){
      const glyph=miniGlyphs[text[n].toUpperCase()];if(!glyph)continue;
      for(let i=0;i<10;i++)for(let j=0;j<7;j++)if(glyph[i]&(1<<j)){
        const px=x+(n*7+j)*size,left=Math.max(0,px),right=Math.min(this.w,px+size);
        if(right<=left)continue;
        for(let py=Math.max(0,y+i*size);py<Math.min(this.h,y+(i+1)*size);py++)
          this.pixels.fill(0xffffefcf,py*this.w+left,py*this.w+right);
      }
    }
  }
  flush(){
    if(!this.dirty||this.pendingURL)return;
    this.dirty=false;this.pixels.set(this.sky);
    const paint=[];
    for(const batch of this.batches)for(const item of batch.commands)paint.push(item);
    paint.sort((a,b)=>a.order-b.order);this.visibleCount=paint.length;
    for(const item of paint){
      if(item.frame){this.sprite(item);continue}
      const {style,pts}=item;
      if(style.ring){for(let i=0;i<pts.length;i++)this.line(pts[i],pts[(i+1)%pts.length],style.color)}
      else this.polygon(pts,style.color);
      if(style.words)this.label(style.words,pts);
    }
    this.present();
  }
}
function miniPaint(batch,face,verts,cx,cy,focal,order,opacity){
  const style=face.mini,{sx,sy}=batch.mini;
  const pts=verts.map(p=>[(cx-p[2]*focal/p[4])*sx,(cy-p[3]*focal/p[4])*sy]);
  if(!style.actor){batch.commands.push({order,pts,style});return}
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity,u=1,v=1,um=0,vm=0;
  for(let i=0;i<pts.length;i++){
    l=Math.min(l,pts[i][0]);r=Math.max(r,pts[i][0]);t=Math.min(t,pts[i][1]);b=Math.max(b,pts[i][1]);
    const tx=verts[i][0]/face.w,ty=verts[i][1]/face.h;
    u=Math.min(u,tx);um=Math.max(um,tx);v=Math.min(v,ty);vm=Math.max(vm,ty);
  }
  if(r<=l||b<=t||um<=u||vm<=v)return;
  const {col,row,cols}=face.node.dataset,frame=miniFrame(style.actor,Number(row)*Number(cols)+Number(col));
  batch.commands.push({order,frame,x:l,y:t,w:r-l,h:b-t,u,v,du:um-u,dv:vm-v,opacity});
}
