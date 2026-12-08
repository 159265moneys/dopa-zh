import test from 'node:test';
import assert from 'node:assert/strict';
import {installGameInteractionGuards} from '../src/game-interactions.js';

function harness() {
  const doc=new EventTarget();
  const remove=installGameInteractionGuards(doc);
  const fire=(type,properties={})=>{
    const event=new Event(type,{cancelable:true});
    for(const [key,value] of Object.entries(properties))Object.defineProperty(event,key,{value});
    doc.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const touch=(type,count)=>fire(type,{touches:Array(count).fill({})});
  return {doc,remove,fire,touch};
}

test('blocks selection, context menus, double-click defaults and file/image dragging',()=>{
  const {fire}=harness();
  for(const type of ['selectstart','contextmenu','dblclick','dragstart','dragover','drop'])assert.equal(fire(type),true,type);
});

test('rapid single-finger taps and ordinary scroll/input events stay native',()=>{
  const {fire,touch}=harness();
  for(let i=0;i<3;i++) {
    assert.equal(touch('touchstart',1),false);
    assert.equal(touch('touchmove',1),false);
    assert.equal(touch('touchend',0),false);
    assert.equal(fire('pointerdown'),false);
    assert.equal(fire('mousedown',{button:0}),false);
    assert.equal(fire('click'),false);
  }
  for(const type of ['wheel','beforeinput','input','compositionstart','compositionupdate','compositionend','paste'])assert.equal(fire(type),false,type);
});

test('multi-touch stays blocked through the last finger and releases for the next tap',()=>{
  const {touch}=harness();
  assert.equal(touch('touchstart',1),false);
  assert.equal(touch('touchstart',2),true);
  assert.equal(touch('touchmove',2),true);
  assert.equal(touch('touchend',1),true);
  assert.equal(touch('touchmove',1),true);
  assert.equal(touch('touchend',0),true);
  assert.equal(touch('touchstart',1),false);
  assert.equal(touch('touchend',0),false);
});

test('cancelled multi-touch cannot swallow later single-finger input',()=>{
  const {touch}=harness();
  assert.equal(touch('touchstart',2),true);
  assert.equal(touch('touchcancel',0),true);
  assert.equal(touch('touchstart',1),false);
});

test('blocks Safari gestures and trackpad zoom but keeps wheel scrolling',()=>{
  const {fire}=harness();
  for(const type of ['gesturestart','gesturechange','gestureend'])assert.equal(fire(type),true,type);
  assert.equal(fire('wheel',{ctrlKey:true}),true);
  assert.equal(fire('wheel',{metaKey:true}),true);
  assert.equal(fire('wheel',{deltaY:100}),false);
  assert.equal(fire('mousedown',{button:1}),true);
  assert.equal(fire('auxclick',{button:1}),true);
});

test('blocks zoom shortcuts and page selection without breaking editing, IME or game keys',()=>{
  const {fire}=harness();
  for(const modifier of ['ctrlKey','metaKey'])for(const key of ['+','=','-','_','0'])assert.equal(fire('keydown',{[modifier]:true,key}),true,key);
  assert.equal(fire('keydown',{ctrlKey:true,key:'Add',code:'NumpadAdd'}),true);
  assert.equal(fire('keydown',{metaKey:true,key:'a'}),true);
  const input={closest:()=>({tagName:'INPUT'})};
  for(const key of ['a','v','c','x','z'])assert.equal(fire('keydown',{metaKey:true,key,target:input}),false,key);
  for(const key of ['1','a','Enter','Escape','Tab','ArrowLeft','Backspace'])assert.equal(fire('keydown',{key}),false,key);
  assert.equal(fire('keydown',{ctrlKey:true,isComposing:true,key:'0'}),false);
  assert.equal(fire('keydown',{ctrlKey:true,altKey:true,key:'0'}),false);
});

test('cleanup releases every interaction guard',()=>{
  const {remove,fire,touch}=harness();remove();
  assert.equal(fire('contextmenu'),false);
  assert.equal(fire('gesturestart'),false);
  assert.equal(fire('wheel',{ctrlKey:true}),false);
  assert.equal(fire('keydown',{ctrlKey:true,key:'+'}),false);
  assert.equal(touch('touchstart',2),false);
});

test('allows keyboard selection inside fields but never enables pointer or page selection',()=>{
  const {fire}=harness(),input={closest:()=>({tagName:'INPUT'})};
  assert.equal(fire('selectstart',{target:input}),true);
  assert.equal(fire('keydown',{metaKey:true,key:'a',target:input}),false);
  assert.equal(fire('selectstart',{target:input}),false);
  assert.equal(fire('selectstart'),true);
  fire('keyup',{key:'a'});
  assert.equal(fire('selectstart',{target:input}),true);
  fire('keydown',{shiftKey:true,key:'ArrowLeft',target:input});
  assert.equal(fire('selectstart',{target:input}),false);
  fire('pointerdown');
  assert.equal(fire('selectstart',{target:input}),true);
});

test('collapses native input double-tap ranges while preserving the caret and IME/keyboard edits',()=>{
  const {fire}=harness();
  const field={closest:()=>field,selectionStart:0,selectionEnd:3,setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}};
  fire('pointerdown',{target:field});
  fire('select',{target:field});
  assert.equal(field.selectionStart,3);assert.equal(field.selectionEnd,3);
  for(const reset of [()=>fire('keydown',{metaKey:true,key:'a',target:field}),()=>fire('beforeinput',{target:field}),()=>fire('compositionstart',{target:field})]) {
    fire('pointerdown',{target:field});reset();
    field.selectionStart=0;field.selectionEnd=3;
    fire('select',{target:field});
    assert.equal(field.selectionStart,0);assert.equal(field.selectionEnd,3);
  }
});
