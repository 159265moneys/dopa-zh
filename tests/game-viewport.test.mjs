import test from 'node:test';
import assert from 'node:assert/strict';
import {createViewportLayout,installGameViewport} from '../src/game-viewport.js';

const full={width:393,height:852,layoutHeight:852};
function visibleBounds(result,viewport) {
  const width=393*result.scale,height=result.boardHeight*result.scale;
  const top=result.top+result.boardHeight*(1-result.scale)/2-(viewport.pageTop||0);
  const left=result.left+393*(1-result.scale)/2-(viewport.pageLeft||0);
  return {top,left,bottom:top+height,right:left+width};
}

test('keeps the complete board inside the visual viewport after keyboard pan and document scroll',()=>{
  for(const width of [320,375,393,430])for(const height of [300,360,450,500])for(const pageTop of [0,84,420,620]) {
    const layout=createViewportLayout();layout({...full,width});
    const view={...full,width,height,pageTop,pageLeft:12,textFocused:true},result=layout(view),bounds=visibleBounds(result,view);
    assert.equal(result.keyboardOpen,true);
    assert.ok(Math.abs(bounds.top)<1e-8);
    assert.ok(Math.abs(bounds.left)<1e-8);
    assert.ok(Math.abs(bounds.bottom-height)<1e-8);
    assert.ok(Math.abs(bounds.right-width)<1e-8);
  }
});

test('losing focus during keyboard dismissal keeps the compact layout until space returns',()=>{
  const layout=createViewportLayout();layout(full);
  assert.equal(layout({...full,height:390,textFocused:true}).keyboardOpen,true);
  assert.equal(layout({...full,height:390}).keyboardOpen,true);
  assert.equal(layout({...full,height:550}).keyboardOpen,true);
  const closed=layout(full);assert.equal(closed.keyboardOpen,false);assert.equal(closed.boardHeight,852);
  assert.equal(layout({...full,height:390,textFocused:true}).keyboardOpen,true);
});

test('handles browsers resizing both viewports and does not treat toolbars or desktop focus as a keyboard',()=>{
  const layout=createViewportLayout();layout(full);
  assert.equal(layout({...full,textFocused:true}).keyboardOpen,false);
  assert.equal(layout({...full,height:780,textFocused:true}).keyboardOpen,false);
  assert.equal(layout({...full,height:400,layoutHeight:400,textFocused:true}).keyboardOpen,true);
  assert.equal(layout(full).keyboardOpen,false);
  assert.equal(layout({width:900,height:650,layoutHeight:650}).keyboardOpen,false);
});

function harness() {
  const win=new EventTarget(),doc=new EventTarget(),viewport=new EventTarget();
  Object.assign(viewport,{width:393,height:852,pageTop:0,pageLeft:0});
  const queued=new Map(),values={},classes=new Set();let serial=0,updates=0;
  Object.assign(win,{innerWidth:393,innerHeight:852,visualViewport:viewport,scrollY:0,scrollX:0,
    requestAnimationFrame:fn=>{queued.set(++serial,fn);return serial;},cancelAnimationFrame:id=>queued.delete(id)});
  doc.activeElement={id:''};
  const cabinet={style:{setProperty:(name,value)=>values[name]=value},classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name)}};
  const controller=installGameViewport({cabinet,win,doc,safeAreaFixture:true,onChange:()=>updates++});
  const emit=(target,type)=>target.dispatchEvent(new Event(type));
  const flush=()=>{const callbacks=[...queued.values()];queued.clear();callbacks.forEach(fn=>fn());};
  return{win,doc,viewport,cabinet,classes,values,controller,emit,flush,get updates(){return updates;},queued};
}

test('visual viewport scroll without resize updates the root position on the next frame',()=>{
  const h=harness();h.doc.activeElement={id:'kana-answer'};h.viewport.height=400;
  h.emit(h.viewport,'resize');h.flush();
  assert.ok(h.classes.has('keyboard-open'));assert.equal(h.cabinet.style.top,'0px');
  h.viewport.pageTop=420;h.emit(h.viewport,'scroll');h.flush();
  assert.equal(h.cabinet.style.top,'420px');assert.equal(h.cabinet.style.height,'400px');
  assert.equal(h.values['--safe-bottom'],'0px');
  h.doc.activeElement={id:''};h.emit(h.doc,'focusout');h.flush();assert.ok(h.classes.has('keyboard-open'));
  h.viewport.height=852;h.viewport.pageTop=0;h.emit(h.viewport,'resize');h.flush();
  assert.equal(h.cabinet.style.top,'0px');assert.equal(h.cabinet.style.height,'852px');
  assert.equal(h.values['--safe-bottom'],'34px');assert.equal(h.classes.has('keyboard-open'),false);
});

test('window scrolling and fallback offsets are handled and event bursts share one layout update',()=>{
  const h=harness();delete h.viewport.pageTop;delete h.viewport.pageLeft;
  h.viewport.offsetTop=84;h.viewport.offsetLeft=7;h.win.scrollY=300;h.win.scrollX=12;
  h.emit(h.win,'scroll');h.emit(h.viewport,'scroll');h.emit(h.viewport,'resize');
  assert.equal(h.queued.size,1);h.flush();
  assert.equal(h.cabinet.style.top,'384px');assert.equal(h.cabinet.style.left,'19px');assert.equal(h.updates,2);
  h.emit(h.win,'resize');h.controller.dispose();h.flush();
  h.emit(h.doc,'focusin');h.emit(h.viewport,'scroll');assert.equal(h.queued.size,0);
});

test('search fields share keyboard handling and the implementation works without VisualViewport',()=>{
  for(const id of ['vocabulary-search','py-search']) {
    const h=harness();h.doc.activeElement={id};h.viewport.height=410;h.emit(h.doc,'focusin');h.flush();
    assert.ok(h.classes.has('keyboard-open'),id);h.controller.dispose();
  }
  const win=new EventTarget(),doc=new EventTarget();Object.assign(win,{innerWidth:393,innerHeight:852,scrollY:120,scrollX:0});
  const cabinet={style:{setProperty(){}},classList:{toggle(){}}};
  installGameViewport({win,doc,cabinet});assert.equal(cabinet.style.top,'120px');
});
