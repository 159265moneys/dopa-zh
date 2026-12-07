import {Game, SPECIALS, CONTINUE_CHANCES} from './engine.js';
import {WORDS} from './words.js';
import {ArcadeAudio} from './audio.js';
import {Effects} from './effects.js';
import {loadProfile,createRecord,appendRecord,saveProfile,rankForScore} from './records.js';
import {SpriteAnimator} from './sprites.js';

const $ = id => document.getElementById(id);
const cabinet=$('cabinet'), audio=new ArcadeAudio(), fx=new Effects($('fx'));
const sprites=new SpriteAnimator();
const game=new Game(WORDS);
const cast=['fox','alien','robot'], names=['FOXY','LULU','BEEP'];
document.querySelectorAll('.home-cast .character').forEach(el=>sprites.mount(el,cast.find(name=>el.classList.contains(`cast-${name}`))));
let lastCutinVariant=-1;
let character=0, lastCharacter=-1, task=null, lastFrame=performance.now(), running=false, best=0, modalReturn=null;
let preferences={sound:true,effects:true,haptics:true};
try {best=Number(localStorage.getItem('zh-rush-best'))||0;preferences={...preferences,...JSON.parse(localStorage.getItem('zh-rush-settings')||'{}')};}catch{}
let storage;try{storage=localStorage;}catch{}
let profile=loadProfile(storage),activeRecord=profile.history[0]||null;
const unsavedRecords=new Set();
best=Math.max(best,profile.best);
const fmt = n => n.toLocaleString('en-US');
const sprite = name => `./assets/sprites/${name}.png`;
function resize() {
  const width=window.visualViewport?.width||innerWidth, height=window.visualViewport?.height||innerHeight;
  const scale=Math.min(width/393,height/852);
  cabinet.style.setProperty('--scene-scale',scale);
  // Artwork fills the display; only controls are moved clear of the camera/home indicator.
  const probe=document.createElement('div');
  probe.style.cssText='position:fixed;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);visibility:hidden';
  document.body.append(probe);
  const style=getComputedStyle(probe);
  cabinet.style.setProperty('--safe-top',`${parseFloat(style.paddingTop)/scale}px`);
  cabinet.style.setProperty('--safe-bottom',`${parseFloat(style.paddingBottom)/scale}px`);
  probe.remove();
  if(running && game.question) protectQuestionText();
}
resize();window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);

function applyPreferences() {
  audio.setMuted(!preferences.sound);fx.reduced=!preferences.effects;
  sprites.reduced=!preferences.effects;
  cabinet.classList.toggle('reduced',!preferences.effects);
  $('sound').setAttribute('aria-pressed',String(!preferences.sound));
  $('sound').setAttribute('aria-label',preferences.sound?'サウンドをオフ':'サウンドをオン');
  for(const [id,key,on,off] of [['setting-sound','sound','ON','OFF'],['setting-effects','effects','MAX','SOFT'],['setting-haptics','haptics','ON','OFF']]) {
    $(id).textContent=preferences[key]?on:off;$(id).setAttribute('aria-pressed',String(preferences[key]));
  }
  if(!('vibrate' in navigator)) {$('setting-haptics').textContent='非対応';$('setting-haptics').disabled=true;}
  try{localStorage.setItem('zh-rush-settings',JSON.stringify(preferences));}catch{}
}
applyPreferences();
function vibrate(pattern) {if(preferences.haptics && navigator.vibrate) navigator.vibrate(pattern);}
function updateBest() {$('home-best').textContent=fmt(best);$('high-score-mini').textContent=`BEST ${fmt(best)}`;$('last-result').disabled=!profile.history.length;}
updateBest();
function screen(id) {for(const name of ['home','play','results','records']) $(name).hidden=name!==id;cabinet.dataset.screen=id;}
function schedule(ms,fn) {task={left:ms/1000,fn};}
function animate(el,name) {el.classList.remove(name);void el.offsetWidth;el.classList.add(name);}
function impact(tier=1) {animate(cabinet,'shake');animate($('flash'),'fire');vibrate([18+tier*7,35,12+tier*5]);}
function currentTier() {return Math.min(4,Math.floor(Math.max(0,game.combo-1)/3));}
function renderCombo() {
  const tier=currentTier(), digits=String(game.combo);
  $('combo').classList.toggle('zero',game.combo===0);
  $('combo-digits').replaceChildren(...[...digits].map(char=>{const el=document.createElement('i');el.className='sprite-digit';el.style.backgroundImage=`url('${sprite(`digits-${tier}`)}')`;el.style.backgroundPosition=`${Number(char)*100/9}% 50%`;return el;}));
  $('combo-label').src=sprite(`combo-${tier}`);
  $('combo').setAttribute('aria-label',`${game.combo} コンボ`);
  const size=1+Math.min(game.combo,15)*.012;
  $('combo').style.scale=String(size);
}
function renderGain(value,tier=0,negative=false) {
  $('gain').replaceChildren();$('gain').setAttribute('aria-label',`${negative?'-':'+'}${value}点`);
  const symbol=document.createElement('img');symbol.src=sprite(negative?'minus':`plus-${tier}`);symbol.alt='';$('gain').append(symbol);
  for(const char of String(value)) {const el=document.createElement('i');el.className='sprite-digit';el.style.backgroundImage=`url('${sprite(`digits-${tier}`)}')`;el.style.backgroundPosition=`${Number(char)*100/9}% 50%`;$('gain').append(el);}
  $('gain').style.setProperty('--gain-size',`${negative?24:Math.min(47,34+game.combo*.7)}px`);
}
function protectQuestionText() {
  const bounds=cabinet.getBoundingClientRect(),scale=bounds.width/393;
  fx.protected=[...document.querySelectorAll('.word-card,.choice')].map(el=>{const r=el.getBoundingClientRect();return{x:(r.left-bounds.left)/scale+6,y:(r.top-bounds.top)/scale+6,width:r.width/scale-12,height:r.height/scale-12};});
}
function renderHud() {
  $('score').textContent=String(game.score).padStart(6,'0');
  $('correct-total').textContent=`${game.correct} HIT`;
  $('mode-label').textContent=game.round?'RUSH':'NORMAL';
  $('round-label').textContent=game.round?`ROUND ${game.round}${game.round===5?' / MAX':''}`:'WORD SHOT';
  $('multiplier').firstChild.textContent=`×${Number(game.multiplier().toFixed(1))}`;
  cabinet.dataset.round=String(game.round);
  cabinet.dataset.energy=String(Math.min(3,Math.floor(game.combo/3)));
  $('rush-banner').hidden=!game.round;
  if(game.round)$('rush-banner').src=sprite(`rush-${game.round-1}`);
  $('chance-track').hidden=!!game.round;$('round-pips').hidden=!game.round;
  $('status-label').textContent=game.round?'継続チャレンジ':'NEXT CHANCE';
  if(game.round) {
    const hits=game.roundHits.filter(Boolean).length;
    $('status-value').textContent=`${hits}/5`;
    $('round-pips').replaceChildren(...Array.from({length:5},(_,i)=>{const el=document.createElement('i');el.className=i<game.roundHits.length?(game.roundHits[i]?'hit':'miss'):i===game.roundHits.length?'current':'';el.setAttribute('aria-label',i<game.roundHits.length?(game.roundHits[i]?'正解':'不正解'):'未回答');return el;}));
  } else {
    const chance=game.combo>=3?Math.min(100,(game.combo+1)*10):0;
    $('status-value').textContent=`${chance}%`;$('chance-fill').style.width=`${chance}%`;
  }
  renderCombo();
}
function renderTime() {
  $('game-time').textContent=game.remaining.toFixed(1);
  $('game-time').parentElement.classList.toggle('urgent',game.remaining<=15);
  $('question-time').textContent=game.questionLeft.toFixed(2);
  $('question-timer').style.transform=`scaleX(${Math.max(0,game.questionLeft/game.questionLimit)})`;
  $('question-timer').parentElement.classList.toggle('urgent',game.questionLeft<=1);
}
function recordDate(record) {return new Date(record.date).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});}
function goHome() {
  closeModals();audio.stop();fx.clear();cabinet.classList.remove('cold','cinematic','shake');cabinet.dataset.round='0';cabinet.dataset.energy='0';
  updateBest();screen('home');
}
function showRecords() {
  closeModals();audio.stop();fx.clear();cabinet.dataset.round='0';cabinet.dataset.energy='0';
  const t=profile.totals;
  $('records-best').textContent=fmt(best);$('records-plays').textContent=fmt(t.plays);
  $('records-correct').textContent=fmt(t.correct);$('records-rate').textContent=t.answered?`${Math.round(t.correct/t.answered*100)}%`:'—';
  $('records-combo').textContent=fmt(t.maxCombo);$('records-round').textContent=t.bestRound?`R${t.bestRound}`:'—';
  $('history-count').textContent=`${profile.history.length} GAMES`;
  $('history-list').replaceChildren(...profile.history.map(record=>{
    const button=document.createElement('button');button.className='history-item';button.dataset.recordId=record.id;
    const rank=document.createElement('b');rank.className='history-rank';rank.textContent=rankForScore(record.score)[0];
    const detail=document.createElement('div');const score=document.createElement('strong');score.textContent=fmt(record.score);
    const meta=document.createElement('span');meta.textContent=`${record.correct}/${record.answered} 正解 · ${record.maxCombo} COMBO`;
    detail.append(score,meta);
    const info=document.createElement('div');info.className='history-date';const date=document.createElement('span');date.textContent=recordDate(record);
    const state=document.createElement('small');state.textContent=record.completed?'FINISH':'途中終了';info.append(date,state);
    button.append(rank,detail,info);button.addEventListener('click',()=>showResult(record));return button;
  }));
  if(!profile.history.length){const empty=document.createElement('div');empty.className='history-empty';empty.innerHTML='<img src="./assets/sprites/star.png" alt=""><b>最初の記録をつくろう!</b>';$('history-list').append(empty);}
  screen('records');
}
function showResult(record,{newBest=false,unsaved=unsavedRecords.has(record?.id)}={}) {
  if(!record)return;
  activeRecord=record;closeModals();fx.clear();
  const rate=record.answered?Math.round(100*record.correct/record.answered):0;
  const [rank,title]=rankForScore(record.score);
  $('rank').textContent=rank;$('rank').style.fontSize=rank.length>2?'61px':rank.length>1?'74px':'88px';$('rank-title').textContent=title;
  $('result-stamp').textContent=`${recordDate(record)} · ${unsaved?'保存できません':record.completed?'FINISH':'途中終了'}`;
  $('final-score').textContent=fmt(record.score);$('result-best').textContent=`BEST ${fmt(best)}`;
  $('result-hits').textContent=`${record.correct}/${record.answered}`;$('result-combo').textContent=record.maxCombo;$('result-rate').textContent=`${rate}%`;
  $('result-round').textContent=record.bestRound?`R${record.bestRound}`:'—';$('result-time').textContent=record.seconds.toFixed(1);
  $('result-rank-number').textContent=`#${1+profile.history.filter(r=>r.score>record.score).length}`;
  $('new-best').hidden=!newBest;$('mistake-count').textContent=record.mistakes.length;
  cabinet.classList.remove('cold','cinematic','shake');cabinet.dataset.round='0';cabinet.dataset.energy='0';screen('results');$('replay').focus();
}
function setCharacter(index) {
  character=index;
  $('fighter').className=`character cast-${cast[index]}`;
  $('cutin-character').className=`character cast-${cast[index]}`;
  sprites.mount($('fighter'),cast[index]);sprites.mount($('cutin-character'),cast[index]);
  $('name-tag').textContent=names[index];
}
function cutin(art,detail,duration,done,tier='',simple=false,variant=null) {
  game.phase='cutin';$('cutin-art').src=sprite(art);$('cutin-art').alt=art.toUpperCase();
  const variants=['full','frame','diagonal','shutter'];
  if(!simple){let index=Math.floor(Math.random()*variants.length);if(index===lastCutinVariant)index=(index+1)%variants.length;lastCutinVariant=index;$('cutin').dataset.variant=variant||variants[index];}
  else $('cutin').dataset.variant='full';
  sprites.play($('cutin-character'),'celebrate');
  cabinet.classList.add('cinematic');
  $('cutin-detail').textContent=detail;$('cutin').dataset.tier=tier;
  $('cutin').classList.toggle('simple',simple);$('cutin').hidden=false;
  impact(simple?1:tier==='rainbow'?5:3);
  if(!simple) {audio.fanfare(tier==='rainbow'?5:2);fx.burst(196,420,tier==='rainbow'?5:3);}
  schedule(duration,()=>{$('cutin').hidden=true;cabinet.classList.remove('cinematic');done();});
}
function nextQuestion() {
  if(game.remaining<=0){finish();return;}
  $('feedback').hidden=true;$('correction').textContent='';
  const q=game.nextQuestion();if(!q){finish();return;}
  let index=Math.floor(Math.random()*3);if(index===lastCharacter)index=(index+1)%3;lastCharacter=index;setCharacter(index);
  $('word').textContent=q.word;$('word').classList.toggle('long',q.word.length>12);
  $('word-type').textContent=({n:'NOUN',v:'VERB',a:'ADJECTIVE',d:'ADVERB'})[q.type];
  $('question-count').textContent=`SHOT ${String(game.questionNumber).padStart(2,'0')}`;
  $('special-label').hidden=!game.special;
  if(game.special)$('special-label').textContent=`${SPECIALS[game.special].label} ×${SPECIALS[game.special].multiplier}`;
  $('question-hint').textContent=game.round?'3秒で撃ち抜け!':'正解をタップ';
  $('choices').replaceChildren(...q.choices.map((choice,index)=>{
    const button=document.createElement('button');button.className='choice';button.dataset.choice=choice;
    const letter=document.createElement('span');letter.className='letter';letter.textContent=String.fromCharCode(65+index);
    const label=document.createElement('span');label.className='answer-label';label.textContent=choice;button.append(letter,label);
    button.addEventListener('click',()=>select(choice,button));return button;
  }));
  renderHud();renderTime();protectQuestionText();
  if(!audio.playing)audio.start();
  if(!cabinet.classList.contains('cold')){audio.setEnergy(game.combo,game.round);fx.energy=Math.min(2,game.combo*.08+game.round*.25);}
  if(game.special) cutin(game.special,`正解で ×${SPECIALS[game.special].multiplier} ＋ RUSH`,1050,()=>{game.openQuestion();lastFrame=performance.now();},game.special);
}
function flushClock() {
  const now=performance.now(), elapsed=(now-lastFrame)/1000;lastFrame=now;
  if(game.phase==='answering') {const result=game.tick(elapsed);if(result)handleTick(result);}
}
function select(choice,button) {
  if(game.phase!=='answering')return;
  flushClock();if(game.phase!=='answering')return;
  audio.shoot();animate($('fighter'),'firing');
  const bounds=cabinet.getBoundingClientRect(), target=button.getBoundingClientRect(), scale=bounds.width/393;
  const from={x:character===1?146:244,y:302};
  fx.shoot(from,{x:(target.left-bounds.left+target.width/2)/scale,y:(target.top-bounds.top+target.height/2)/scale});
  const result=game.answer(choice);if(result)feedback(result);
}
function handleTick(result) {if(result.type==='end')finish();else feedback(result);}
function feedback(result) {
  for(const b of $('choices').children) {
    b.disabled=true;
    if(b.dataset.choice===result.choice)b.classList.add(result.correct?'hit':'wrong');
    if(b.dataset.choice===game.question.meaning && !result.correct)b.classList.add('reveal');
    if(b.dataset.choice!==game.question.meaning&&b.dataset.choice!==result.choice)b.classList.add('muted');
  }
  $('feedback').hidden=false;$('feedback').classList.toggle('miss-feedback',!result.correct);
  if(result.correct) {
    sprites.play($('fighter'),'shoot','celebrate');
    cabinet.classList.remove('cold');audio.setEnergy(game.combo,game.round);audio.correct(game.combo,result.special);
    $('feedback-art').src=sprite(result.special?'jackpot':game.questionLeft/game.questionLimit>.65?'perfect':'nice');
    $('feedback-art').alt='正解';renderGain(result.points,currentTier());
    $('correction').textContent='';fx.burst(196,340,1+currentTier());impact(1+currentTier());
  } else {
    sprites.play($('fighter'),result.timeout?'miss':'shoot',result.timeout?null:'miss');
    audio.miss();fx.clear({keepShots:true});vibrate(0);cabinet.classList.add('cold');cabinet.classList.remove('shake');$('flash').classList.remove('fire');
    $('feedback-art').src=sprite('miss');$('feedback-art').alt=result.timeout?'時間切れ':'不正解';
    renderGain(result.penalty,2,true);
    $('correction').textContent=`${game.question.word} ＝ ${game.question.meaning}`;
  }
  renderHud();renderTime();if(result.correct)animate($('combo'),'bump');
  schedule(result.correct?620:1100,()=>{
    $('feedback').hidden=true;
    if(result.entered) {
      renderHud();cutin('rush-0','ROUND 1 · SCORE ×2',1100,()=>{game.phase='transition';nextQuestion();},'red');
    } else if(result.continued!==null) {
      const hits=result.completedHits.filter(Boolean).length;
      if(result.continued) cutin(`rush-${game.round-1}`,`${hits}/5 HIT · 継続! ×${Number(game.multiplier().toFixed(1))}`,1150,()=>{game.phase='transition';nextQuestion();},['','red','blue','silver','gold','rainbow'][game.round]);
      else cutin('rush-end',`${hits}/5 HIT · ${Math.round(result.continuationChance*100)}%`,700,()=>{game.phase='transition';nextQuestion();},'',true);
    } else {game.phase='transition';nextQuestion();}
  });
}
async function start() {
  if(running)return;running=true;
  await audio.unlock();
  closeModals();task=null;game.start();fx.clear();cabinet.classList.remove('cold');cabinet.dataset.round='0';
  screen('play');$('feedback').hidden=true;renderHud();renderTime();
  audio.setEnergy(0,0);audio.start();
  cutin('ready','100 SEC / WORD RUSH',550,()=>cutin('go','',380,()=>{game.phase='transition';nextQuestion();},'',true),'',true);
  lastFrame=performance.now();
}
function finish({completed=game.remaining<=0,destination='results',celebrate=true}={}) {
  if(!running)return;running=false;game.phase='finished';task=null;audio.stop();vibrate(0);fx.energy=0;
  $('feedback').hidden=true;$('cutin').hidden=true;cabinet.classList.remove('cinematic');closeModals();
  const previousBest=best,record=createRecord(game,{completed});
  profile=appendRecord(profile,record);best=profile.best;const saved=saveProfile(storage,profile);
  if(saved)unsavedRecords.clear();else unsavedRecords.add(record.id);
  updateBest();showResult(record,{newBest:record.score>previousBest,unsaved:!saved});
  if(destination==='home')goHome();else if(celebrate){audio.fanfare(3);fx.burst(196,250,4);}
  return record;
}
function pause() {
  if(!running||game.phase==='paused')return;
  flushClock();if(!running)return;
  if(game.pause()) {audio.stop();vibrate(0);$('pause-score').textContent=fmt(game.score);$('pause-time').textContent=game.remaining.toFixed(1);$('pause-panel').hidden=false;cabinet.classList.add('modal-open');$('resume').focus();}
}
function resume() {
  if(game.phase!=='paused')return;
  audio.unlock();game.resume();$('pause-panel').hidden=true;cabinet.classList.remove('modal-open');lastFrame=performance.now();audio.start();
}
function closeModals() {
  document.querySelectorAll('.modal').forEach(m=>m.hidden=true);cabinet.classList.remove('modal-open');
  if(modalReturn?.isConnected)modalReturn.focus();modalReturn=null;
}
function openModal(id) {modalReturn=document.activeElement;$(id).hidden=false;cabinet.classList.add('modal-open');$(id).querySelector('button')?.focus();}
function review() {
  const unique=activeRecord?.mistakes || [];
  $('review-list').replaceChildren(...unique.map(m=>{
    const row=document.createElement('article');row.className='review-item';const top=document.createElement('div');
    const word=document.createElement('b');word.textContent=m.word;const meaning=document.createElement('span');meaning.textContent=m.meaning;
    const example=document.createElement('p');example.textContent=m.example;top.append(word,meaning);row.append(top,example);return row;
  }));
  if(!unique.length){const el=document.createElement('div');el.className='review-empty';el.textContent='ALL CLEAR!';$('review-list').append(el);}
  openModal('review-panel');
}
$('start').addEventListener('click',start);$('replay').addEventListener('click',start);
$('pause').addEventListener('click',pause);$('resume').addEventListener('click',resume);
$('quit').addEventListener('click',()=>finish({completed:false}));$('review-open').addEventListener('click',review);
$('home-open').addEventListener('click',goHome);$('records-home').addEventListener('click',goHome);
$('records-open').addEventListener('click',showRecords);$('result-records').addEventListener('click',showRecords);
$('last-result').addEventListener('click',()=>showResult(profile.history[0]));$('records-play').addEventListener('click',start);
$('pause-home').addEventListener('click',()=>finish({completed:false,destination:'home',celebrate:false}));
$('restart').addEventListener('click',()=>{finish({completed:false,celebrate:false});start();});
$('how-to').addEventListener('click',()=>openModal('help-panel'));
document.querySelectorAll('.settings-open').forEach(b=>b.addEventListener('click',()=>openModal('settings-panel')));
document.querySelectorAll('.close-modal').forEach(b=>b.addEventListener('click',closeModals));
for(const [id,key] of [['sound','sound'],['setting-sound','sound'],['setting-effects','effects'],['setting-haptics','haptics']]) $(id).addEventListener('click',()=>{preferences[key]=!preferences[key];applyPreferences();if(key==='sound'&&preferences.sound)audio.unlock();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
window.addEventListener('pagehide',pause);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape') {if(game.phase==='paused')resume();else if(running)pause();else closeModals();}
  if(/^[1-4]$/.test(e.key)&&game.phase==='answering')$('choices').children[Number(e.key)-1]?.click();
  if(e.key==='Tab') {
    const modal=[...document.querySelectorAll('.modal')].find(m=>!m.hidden);if(!modal)return;
    const buttons=[...modal.querySelectorAll('button:not(:disabled)')];const first=buttons[0],last=buttons.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  }
});
function frame(now) {
  const dt=Math.max(0,(now-lastFrame)/1000);lastFrame=now;
  if(game.phase!=='paused') {
    if(task) {task.left-=dt;if(task.left<=0){const fn=task.fn;task=null;fn();}}
    else if(game.phase==='answering'){const result=game.tick(dt);if(result)handleTick(result);}
    fx.protectText=game.phase==='answering';fx.update(Math.min(dt,.05));sprites.update(Math.min(dt,.05));
  }
  if(running)renderTime();audio.update();requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if('serviceWorker' in navigator && location.hostname!=='localhost' && location.hostname!=='127.0.0.1') navigator.serviceWorker.register('./sw.js').catch(()=>{});
// Explicit development harness, never included as a normal production control.
if(['localhost','127.0.0.1'].includes(location.hostname)&&new URLSearchParams(location.search).has('qa')) {
  window.__qa={game,finish,nextQuestion,audio,fx,sprites,preferences,pause,resume,profile:()=>profile,
    getState:()=>({phase:game.phase,score:game.score,combo:game.combo,remaining:game.remaining,questionLeft:game.questionLeft,round:game.round,special:game.special,answer:game.question?.meaning,questionNumber:game.questionNumber}),
    force:({round=0,combo=0,special=null,remaining=100}={})=>{task=null;$('cutin').hidden=true;$('feedback').hidden=true;running=true;game.round=round;game.combo=combo;game.remaining=remaining;game.roundHits=[];cabinet.classList.remove('cold','cinematic');nextQuestion();task=null;$('cutin').hidden=true;cabinet.classList.remove('cinematic');game.special=special;game.phase='answering';renderHud();renderTime();audio.setEnergy(combo,round);fx.energy=round*.3+combo*.05;},
    cutin:(tier='rainbow',variant=null)=>{game.special=tier;cutin(tier,`正解で ×${SPECIALS[tier].multiplier} ＋ RUSH`,1800,()=>game.openQuestion(),tier,false,variant);},
  };
}
