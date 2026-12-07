const sprite = name => { const img=new Image(); img.src=`./assets/sprites/${name}.png`;return img; };
export class Effects {
  constructor(canvas) {
    this.canvas=canvas;this.ctx=canvas.getContext('2d');this.particles=[];this.shots=[];
    this.images={star:sprite('star'),spark:sprite('spark'),impact:sprite('impact'),bullet:sprite('bullet'),lightning:sprite('lightning')};
    const dpr=Math.min(window.devicePixelRatio||1,2);
    canvas.width=393*dpr;canvas.height=852*dpr;this.ctx.scale(dpr,dpr);
    this.energy=0;this.reduced=false;this.ambient=0;this.protected=[];this.protectText=false;
  }
  clear({keepShots=false}={}) {this.particles=[];this.shots=keepShots?this.shots.map(s=>({...s,neutral:true})):[];this.energy=0;this.ctx.clearRect(0,0,393,852);}
  burst(x,y,tier=1) {
    const count=this.reduced?8:18+tier*9;
    for(let i=0;i<count;i++) {
      const angle=Math.random()*Math.PI*2,speed=90+Math.random()*(150+tier*40);
      this.particles.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed-50,life:.4+Math.random()*.7,max:1.2,size:10+Math.random()*(16+tier*3),rotation:Math.random()*6,spin:(Math.random()-.5)*14,kind:i%3?'spark':'star'});
    }
    this.particles.push({x,y,vx:0,vy:0,life:.3,max:.3,size:80+tier*20,rotation:0,spin:0,kind:'impact'});
    if(this.particles.length>220)this.particles.splice(0,this.particles.length-220);
  }
  shoot(from,to) {this.shots.push({from,to,life:0,duration:.17});this.burst(from.x,from.y,1);}
  update(dt) {
    const ctx=this.ctx;ctx.clearRect(0,0,393,852);
    ctx.save();
    if(this.protectText) {ctx.beginPath();ctx.rect(0,0,393,852);for(const r of this.protected)ctx.rect(r.x,r.y,r.width,r.height);ctx.clip('evenodd');}
    this.ambient+=dt;
    if(this.energy>0 && this.ambient>(this.reduced?.4:.1/this.energy)) {
      this.ambient=0;this.particles.push({x:Math.random()*393,y:800,vx:(Math.random()-.5)*35,vy:-60-Math.random()*120,life:2,max:2,size:8+Math.random()*12,rotation:0,spin:1,kind:Math.random()>.5?'star':'spark'});
    }
    for(const p of this.particles) {
      p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=p.max<1.5?170*dt:0;p.rotation+=p.spin*dt;
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.rotation);ctx.globalAlpha=Math.max(0,Math.min(1,p.life/.25));
      const img=this.images[p.kind];if(img.complete&&img.naturalWidth)ctx.drawImage(img,-p.size/2,-p.size/2,p.size,p.size);ctx.restore();
    }
    this.particles=this.particles.filter(p=>p.life>0);
    ctx.restore();
    for(const s of this.shots) {
      s.life+=dt;const p=Math.min(1,s.life/s.duration),x=s.from.x+(s.to.x-s.from.x)*p,y=s.from.y+(s.to.y-s.from.y)*p;
      ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(s.to.y-s.from.y,s.to.x-s.from.x));
      if(s.neutral){ctx.strokeStyle='#c1b8c9';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-25,0);ctx.lineTo(12,0);ctx.stroke();}
      else {const img=this.images.bullet;if(img.complete&&img.naturalWidth)ctx.drawImage(img,-40,-9,80,18);}
      ctx.restore();
      if(p===1&&!s.neutral)this.burst(s.to.x,s.to.y,2);
    }
    this.shots=this.shots.filter(s=>s.life<s.duration);
  }
}
