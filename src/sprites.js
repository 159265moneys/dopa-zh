export const ANIMATIONS = {
  idle:{row:0,frames:[0,0,0,1,1,1,0,0,0,2,3,3],fps:8,loop:true},
  shoot:{row:1,frames:[0,1,2,3],fps:18,loop:false},
  celebrate:{row:2,frames:[0,1,2,3],fps:10,loop:true},
  miss:{row:3,frames:[0,1,2,3],fps:9,loop:false},
};
export class SpriteAnimator {
  constructor() {
    this.actors=new Map();this.images={};this.reduced=false;
    for(const name of ['fox','alien','robot']) {
      const image=new Image();image.onload=()=>this.update(0);image.src=`./assets/characters/${name}-sheet.png`;this.images[name]=image;
    }
  }
  mount(element,name) {
    element.classList.remove('sprite-actor');element.style.removeProperty('background-image');element.style.removeProperty('background-position');
    this.actors.set(element,{name,state:'idle',time:0,next:null,key:''});this.update(0);
  }
  play(element,state,next=null) {
    const actor=this.actors.get(element);if(!actor)return;
    actor.state=state;actor.time=0;actor.next=next;actor.key='';
  }
  update(dt) {
    for(const [element,actor] of this.actors) {
      actor.time+=dt;
      let animation=ANIMATIONS[actor.state];
      if(actor.next&&actor.time>=animation.frames.length/animation.fps){actor.state=actor.next;actor.next=null;actor.time=0;animation=ANIMATIONS[actor.state];}
      const step=Math.floor(actor.time*animation.fps);
      const frame=animation.frames[this.reduced?0:animation.loop?step%animation.frames.length:Math.min(step,animation.frames.length-1)];
      const image=this.images[actor.name];if(!image.complete||!image.naturalWidth)continue;
      const key=`${actor.name}:${animation.row}:${frame}`;
      if(actor.key===key&&element.classList.contains('sprite-actor'))continue;
      actor.key=key;element.classList.add('sprite-actor');element.dataset.animation=actor.state;element.dataset.spriteFrame=String(frame);
      element.style.backgroundImage=`url('${image.src}')`;element.style.backgroundPosition=`${frame*100/3}% ${animation.row*100/3}%`;
    }
  }
}
