export const ANIMATIONS = {
  idle:{row:0,frames:[0,0,0,1,1,1,0,0,0,2,3,3],fps:8,loop:true},
  shoot:{row:1,frames:[0,1,2,3],fps:18,loop:false},
  celebrate:{row:2,frames:[0,1,2,3],fps:10,loop:true},
  miss:{row:3,frames:[0,1,2,3],fps:9,loop:false},
};
export const CAST_META = Object.freeze({
  fox:Object.freeze({id:'fox',name:'FOXY',label:'フォクシー',sheet:'./assets/characters/fox-sheet.png',rarity:'normal',muzzle:{x:.74,y:.72}}),
  alien:Object.freeze({id:'alien',name:'LULU',label:'ルル',sheet:'./assets/characters/alien-sheet.png',rarity:'normal',muzzle:{x:.27,y:.72}}),
  robot:Object.freeze({id:'robot',name:'BEEP',label:'ビープ',sheet:'./assets/characters/robot-sheet.png',rarity:'normal',muzzle:{x:.75,y:.72}}),
  panda:Object.freeze({id:'panda',name:'BAOBAO',label:'パンダ',sheet:'./assets/chinese/panda-sheet.png',rarity:'silver',muzzle:{x:.27,y:.72}}),
  dragon:Object.freeze({id:'dragon',name:'JINLONG',label:'金龍',sheet:'./assets/chinese/dragon-sheet.png',rarity:'gold',muzzle:{x:.74,y:.72}}),
});
export const CAST_IDS = Object.freeze(Object.keys(CAST_META));
export function chooseCharacter({round=0,special=null,random=Math.random,last=null}={}) {
  let weights;
  if(special==='rainbow')weights={dragon:.8,panda:.2};
  else if(special==='gold')weights={dragon:.65,panda:.2,fox:.05,alien:.05,robot:.05};
  else if(special==='silver')weights={panda:.55,dragon:.1,fox:.12,alien:.12,robot:.11};
  else if(round>=5)weights={dragon:.5,panda:.3,fox:.07,alien:.07,robot:.06};
  else if(round>=4)weights={dragon:.38,panda:.32,fox:.1,alien:.1,robot:.1};
  else if(round>0)weights={dragon:.08+round*.05,panda:.22+round*.07,fox:.2,alien:.2,robot:.2};
  else weights={fox:.3,alien:.3,robot:.3,panda:.08,dragon:.02};
  const entries=Object.entries(weights).filter(([id])=>id!==last);
  const total=entries.reduce((sum,[,weight])=>sum+weight,0);
  const draw=random();let cursor=(Number.isFinite(draw)?Math.max(0,Math.min(.999999,draw)):0)*total;
  for(const [id,weight] of entries){cursor-=weight;if(cursor<0)return id;}
  return entries.at(-1)?.[0]||'fox';
}
export class SpriteAnimator {
  constructor() {
    this.actors=new Map();this.images={};this.reduced=false;
    this.ready=Promise.all(CAST_IDS.map(name=>new Promise(resolve=>{
      const image=new Image();
      image.onload=()=>{this.update(0);resolve({name,loaded:true});};
      image.onerror=()=>resolve({name,loaded:false});
      this.images[name]=image;image.src=CAST_META[name].sheet;
    })));
  }
  mount(element,name) {
    if(!CAST_META[name])name='fox';
    const image=this.images[name];
    this.actors.set(element,{name,state:'idle',time:0,next:null,key:''});
    // The atlas and its 4x4 dimensions change together, including before image decoding.
    element.classList.add('sprite-actor');element.dataset.character=name;
    element.style.backgroundImage=`url('${image.src}')`;element.style.backgroundPosition='0% 0%';
    element.dataset.animation='idle';element.dataset.spriteFrame='0';this.update(0);
  }
  play(element,state,next=null) {
    const actor=this.actors.get(element);if(!actor||!ANIMATIONS[state])return;
    actor.state=state;actor.time=0;actor.next=ANIMATIONS[next]?next:null;actor.key='';
    this.update(0);
  }
  update(dt) {
    const elapsed=Number.isFinite(dt)?Math.max(0,dt):0;
    for(const [element,actor] of this.actors) {
      actor.time+=elapsed;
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
