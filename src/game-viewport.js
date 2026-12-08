const BOARD_WIDTH=393,BOARD_HEIGHT=852;

// Keep the keyboard's shrinking viewport separate from the full screen size.
// In particular, disabling an answer input must not reset that full-size baseline
// while iOS is still dismissing or moving the keyboard.
export function createViewportLayout() {
  let restWidth=0,restHeight=0,keyboardOpen=false;
  return ({width,height,layoutHeight=height,pageTop=0,pageLeft=0,textFocused=false})=>{
    if(!restWidth||Math.abs(width-restWidth)>2) {
      restWidth=width;restHeight=Math.max(height,layoutHeight);keyboardOpen=false;
    }
    const fullHeight=Math.max(restHeight,layoutHeight);
    const reduced=fullHeight-height>100&&height<fullHeight*.82;
    keyboardOpen=reduced&&(textFocused||keyboardOpen);
    if(!keyboardOpen&&!textFocused)restHeight=height;
    const scale=keyboardOpen?width/BOARD_WIDTH:Math.min(width/BOARD_WIDTH,height/BOARD_HEIGHT);
    const boardHeight=keyboardOpen?height/scale:BOARD_HEIGHT;
    return {keyboardOpen,scale,boardHeight,
      left:pageLeft+width/2-BOARD_WIDTH/2,
      top:pageTop+height/2-boardHeight/2};
  };
}

export function installGameViewport({cabinet,win=window,doc=document,safeAreaFixture=false,onChange=()=>{}}) {
  const layout=createViewportLayout(),viewport=win.visualViewport;
  let frame=null;
  const sync=()=>{
    const width=viewport?.width||win.innerWidth,height=viewport?.height||win.innerHeight;
    if(!(width>0&&height>0))return;
    const next=layout({width,height,layoutHeight:win.innerHeight,
      pageTop:viewport?.pageTop??((win.scrollY||0)+(viewport?.offsetTop||0)),
      pageLeft:viewport?.pageLeft??((win.scrollX||0)+(viewport?.offsetLeft||0)),
      textFocused:['kana-answer','vocabulary-search','py-search'].includes(doc.activeElement?.id)});
    cabinet.classList.toggle('keyboard-open',next.keyboardOpen);
    cabinet.style.height=`${next.boardHeight}px`;
    cabinet.style.top=`${next.top}px`;cabinet.style.left=`${next.left}px`;
    cabinet.style.setProperty('--scene-scale',next.scale);
    cabinet.style.setProperty('--safe-top',safeAreaFixture?'59px':`calc(env(safe-area-inset-top, 0px) / ${next.scale})`);
    cabinet.style.setProperty('--safe-bottom',next.keyboardOpen?'0px':safeAreaFixture?'34px':`calc(env(safe-area-inset-bottom, 0px) / ${next.scale})`);
    onChange(next);
  };
  const schedule=()=>{
    if(frame!==null)return;
    frame=win.requestAnimationFrame(()=>{frame=null;sync();});
  };
  const sources=[[win,'resize'],[win,'scroll'],[viewport,'resize'],[viewport,'scroll'],[viewport,'scrollend'],[doc,'focusin'],[doc,'focusout']];
  for(const [target,type] of sources)target?.addEventListener(type,schedule,{passive:true});
  sync();
  return {sync,dispose(){for(const [target,type] of sources)target?.removeEventListener(type,schedule);if(frame!==null)win.cancelAnimationFrame(frame);}};
}
