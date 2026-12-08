// Shared by every screen, including content inserted after the mode switch.
// Do not cancel ordinary pointer/touch events: taps unlock audio, text inputs
// need native focus/IME, and nested lists must retain their normal scrolling.
export function installGameInteractionGuards(doc) {
  const listeners=[];
  const on=(type,handler,options={capture:true})=>{
    doc.addEventListener(type,handler,options);
    listeners.push(()=>doc.removeEventListener(type,handler,options));
  };
  const prevent=event=>{if(event.cancelable)event.preventDefault();};
  const active={capture:true,passive:false};
  const editing=target=>Boolean(target?.closest?.('input,textarea,[contenteditable]:not([contenteditable="false"])'));

  for(const type of ['contextmenu','dragstart','dragover','drop','dblclick'])on(type,prevent);
  // Keep intentional keyboard editing (select-all/Shift+Arrow) in answer and
  // search fields. Pointer selection/long-press selection stays suppressed.
  let keyboardSelection=false,pointerSelectionField=null;
  on('pointerdown',event=>{keyboardSelection=false;pointerSelectionField=editing(event.target)?event.target:null;});
  on('keyup',()=>{keyboardSelection=false;});
  on('selectstart',event=>{if(!keyboardSelection||!editing(event.target))prevent(event);});
  // Native input controls can select on double-tap without selectstart.
  // Collapse only pointer-created ranges; keep the caret and keyboard/IME edits.
  on('select',event=>{
    const field=event.target;
    if(field===pointerSelectionField&&typeof field.setSelectionRange==='function'&&typeof field.selectionEnd==='number'&&field.selectionStart!==field.selectionEnd)field.setSelectionRange(field.selectionEnd,field.selectionEnd);
  });
  for(const type of ['beforeinput','compositionstart'])on(type,()=>{pointerSelectionField=null;});
  for(const type of ['gesturestart','gesturechange','gestureend'])on(type,prevent,active);

  // Safari's viewport limits alone do not reliably block pinch zoom. Keep a
  // multi-touch gesture cancelled until every finger is lifted, without
  // swallowing the second click of rapid single-finger game input.
  let multiTouch=false;
  const touch=event=>{
    if(event.touches.length>1)multiTouch=true;
    if(multiTouch)prevent(event);
    if(event.touches.length===0)multiTouch=false;
  };
  for(const type of ['touchstart','touchmove','touchend','touchcancel'])on(type,touch,active);
  on('wheel',event=>{if(event.ctrlKey||event.metaKey)prevent(event);},active);
  for(const type of ['mousedown','auxclick'])on(type,event=>{if(event.button===1)prevent(event);});
  on('keydown',event=>{
    pointerSelectionField=null;
    keyboardSelection=!event.isComposing&&editing(event.target)&&Boolean(event.shiftKey||event.ctrlKey||event.metaKey);
    if(event.isComposing||!(event.ctrlKey||event.metaKey)||event.altKey)return;
    const zoom=['+','=','-','_','0'].includes(event.key)||['NumpadAdd','NumpadSubtract','Numpad0'].includes(event.code);
    if(zoom||(event.key.toLowerCase()==='a'&&!editing(event.target)))prevent(event);
  });

  return()=>listeners.forEach(remove=>remove());
}
