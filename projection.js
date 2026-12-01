'use strict';

// Store model faces once. Project each visible plane independently so browsers
// do not have to depth-sort an entire preserve-3d city on every footstep.
// The actor's curved skin is made of vertical strips. Project each strip's
// visible outline so a foreground barrier can hide just its feet or shoulder.
function exposedStrip(face,mask){
  const {w,h}=face,m=mask.model.multiply(face.m);
  const top=-m.m42/UNIT,fall=m.m22/UNIT;
  const edge=[];
  for(let i=4;i>=0;i--){
    const u=w*i/4;
    const column={x:-(m.m43+u*m.m13)/UNIT,y:(m.m41+u*m.m11)/UNIT};
    const horizon=yardHorizon(mask.eye,column,mask.boxes);
    edge.push([u,Math.max(0,Math.min(h,(top-horizon)/fall))]);
  }
  if(edge.every(p=>p[1]>=h-.02))return null;
  if(edge.every(p=>p[1]<=.02))return [];
  return [[0,0],[w,0],...edge];
}
const roundMatrixEntry=n=>Math.round(n*1e8)/1e8;
class SurfaceBatch{
  constructor(model,layer,mini=null){
    this.layer=layer;this.faces=[];this.mini=mini;
    if(mini){this.commands=[];mini.batches.add(this)}
    const walk=(parent,base)=>{
      for(const node of parent.children){
        const local=new DOMMatrix(node.style.transform||undefined);
        const matrix=base.multiply(local);
        if(node.classList.contains('mesh')){walk(node,matrix);continue}
        const w=parseFloat(node.style.width),h=parseFloat(node.style.height);
        const ground=node.matches('.street-floor,.terminal-floor')?1000:node.matches('.track-bed')?1100:
          node.matches('.rail,.rail-amber')?1200:node.matches('.contact-shadow,.ground-fx')?1300:node.matches('.pulse-streak')?210000:0;
        const m=matrix.translate(-w/2,-h/2);
        // Store the two plane axes and center once. A flat face never needs a full 4x4 product.
        this.faces.push({node,w,h,ground,m,out:null,uv:null,
          ux:m.m11,uy:m.m12,uz:m.m13,vx:m.m21,vy:m.m22,vz:m.m23,
          cx:matrix.m41,cy:matrix.m42,cz:matrix.m43,mini:mini?miniSurface(node):null});
      }
    };
    walk(model,new DOMMatrix());
  }
  dispose(){if(this.mini){this.mini.batches.delete(this);this.mini.dirty=true}for(const face of this.faces)face.out?.remove()}
  hide(){if(this.commands?.length){this.commands=[];this.mini.dirty=true}for(const face of this.faces)if(face.out&&!face.out.hidden)face.out.hidden=true}
  draw(view,focal,cx,cy,mask=null,opacity=1){
    const near=6,fx=cx/focal,fy=cy/focal;
    if(this.mini){this.commands=[];this.mini.dirty=true}
    const {m11,m12,m13,m21,m22,m23,m31,m32,m33,m41,m42,m43}=view;
    for(const face of this.faces){
      const {node,w,h,ux,uy,uz,vx,vy,vz}=face;
      const mx=m11*face.cx+m21*face.cy+m31*face.cz+m41;
      const my=m12*face.cx+m22*face.cy+m32*face.cz+m42;
      const mz=m13*face.cx+m23*face.cy+m33*face.cz+m43;
      const az=m13*ux+m23*uy+m33*uz,bz=m13*vx+m23*vy+m33*vz;
      const reach=(Math.abs(az)*w+Math.abs(bz)*h)*.5;
      if(mz-reach>=-near){if(face.out&&!face.out.hidden)face.out.hidden=true;continue}
      const ax=m11*ux+m21*uy+m31*uz,ay=m12*ux+m22*uy+m32*uz;
      const bx=m11*vx+m21*vy+m31*vz,by=m12*vx+m22*vy+m32*vz;
      const away=(ay*bz-az*by)*mx+(az*bx-ax*bz)*my+(ax*by-ay*bx)*mz;
      // Reject the whole rectangle against the four sides before allocating clip vertices.
      if(away>=-.00001||
        mx+fx*mz>(Math.abs(ax+fx*az)*w+Math.abs(bx+fx*bz)*h)*.5||
        -mx+fx*mz>(Math.abs(fx*az-ax)*w+Math.abs(fx*bz-bx)*h)*.5||
        my+fy*mz>(Math.abs(ay+fy*az)*w+Math.abs(by+fy*bz)*h)*.5||
        -my+fy*mz>(Math.abs(fy*az-ay)*w+Math.abs(fy*bz-by)*h)*.5){
        if(face.out&&!face.out.hidden)face.out.hidden=true;
        continue;
      }
      const x=mx-(w*ax+h*bx)*.5,y=my-(w*ay+h*by)*.5,z=mz-(w*az+h*bz)*.5;
      let masked=false,verts;
      const crossing=mz+reach>-near;
      if(mask?.boxes.length&&node.classList.contains('actor-skin')){
        const outline=exposedStrip(face,mask);
        if(outline){
          masked=true;verts=outline.map(([u,v])=>[u,v,x+u*ax+v*bx,y+u*ay+v*by,z+u*az+v*bz]);
          if(verts.every(p=>p[4]>-near)){if(face.out&&!face.out.hidden)face.out.hidden=true;continue}
        }
      }
      if(this.mini&&face.mini.outline&&!verts){
        verts=face.mini.outline.map(([su,sv])=>{
          const u=su*w,v=sv*h;return [u,v,x+u*ax+v*bx,y+u*ay+v*by,z+u*az+v*bz];
        });
      }
      if((crossing||this.mini)&&!verts){
        verts=[[0,0,x,y,z],[w,0,x+w*ax,y+w*ay,z+w*az],[w,h,x+w*ax+h*bx,y+w*ay+h*by,z+w*az+h*bz],[0,h,x+h*bx,y+h*by,z+h*bz]];
      }
      if(crossing){
        const clipped=[];
        for(let i=0;i<verts.length;i++){
          const a=verts[i],b=verts[(i+1)%verts.length],inside=a[4]<=-near;
          if(inside)clipped.push(a);
          if(inside!==(b[4]<=-near)){
            const t=(-near-a[4])/(b[4]-a[4]);
            clipped.push(a.map((v,j)=>v+(b[j]-v)*t));
          }
        }
        verts=clipped;
      }
      if(this.mini){
        if(verts.length<3)continue;
        let depth=mz;
        if(crossing||masked){depth=verts.reduce((sum,p)=>sum+p[4],0)/verts.length}
        const order=face.ground||200000+Math.round(depth*8);
        miniPaint(this,face,verts,cx,cy,focal,order,opacity);continue;
      }
      if(!face.out){
        face.out=node.cloneNode(true);
        Object.assign(face.out.style,{margin:'0',left:'0',top:'0',transformOrigin:'0 0',backfaceVisibility:'visible'});
        this.layer.append(face.out);
      }
      const out=face.out;if(out.hidden)out.hidden=false;
      if(masked||crossing){
        out.style.clipPath='polygon('+verts.map(p=>p[0].toFixed(2)+'px '+p[1].toFixed(2)+'px').join(',')+')';
      }else if(face.crossing)out.style.clipPath=node.style.clipPath;
      face.crossing=crossing||masked;
      if(face.opacity!==opacity){out.style.opacity=opacity===1?'':String(opacity);face.opacity=opacity}
      if(face.uv!==node.style.backgroundPosition){face.uv=node.style.backgroundPosition;out.style.backgroundPosition=face.uv}
      // CSS applies this homography to the original texture, including its UVs.
      // All output lives on the screen plane. Ordering depends on camera depth.
      const u=-az/focal,v=-bz/focal,q=-z/focal;
      const matrix=[ax+cx*u,ay+cy*u,0,u,bx+cx*v,by+cy*v,0,v,0,0,1,0,x+cx*q,y+cy*q,0,q];
      out.style.transform='matrix3d('+matrix.map(roundMatrixEntry).join(',')+')';
      let depth=mz;
      if(verts){depth=0;for(const p of verts)depth+=p[4];depth/=verts.length}
      const order=face.ground||200000+Math.round(depth*8);
      if(face.order!==order){out.style.zIndex=String(order);face.order=order}
    }
  }
}
