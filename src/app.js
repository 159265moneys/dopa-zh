import {Game, SPECIALS, CONTINUE_CHANCES} from './engine.js';
import {VOCABULARY} from './data/vocabulary.js';
import {MODES} from './learning.js';
import {ArcadeAudio} from './audio.js';
import {Effects} from './effects.js';
import {loadProfile,createRecord,appendRecord,saveProfile,rankForScore,selectModeProfile} from './records.js';
import {SpriteAnimator,CAST_META,CAST_IDS,chooseCharacter} from './sprites.js';
import {platform} from './platform.js';
import {MandarinSpeech} from './speech.js';
import {LocalRecorder} from './recorder.js';

const $ = id => document.getElementById(id);
const cabinet=$('cabinet'), audio=new ArcadeAudio(), fx=new Effects($('fx'));
const sprites=new SpriteAnimator();
const game=new Game(VOCABULARY);
const speech=new MandarinSpeech(active=>{audio.duck?.(active);cabinet.classList.toggle('speaking',active);},{getAudioContext:()=>audio.ctx});
const recorder=new LocalRecorder(recorderChanged);
let practiceWord=null,recordStarted=0,visibleWords=50,toastTimer=null,runVersion=0,speechRequest=0;
let viewportRestHeight=innerHeight;
const cast=CAST_IDS, names=cast.map(id=>CAST_META[id].name);
document.querySelectorAll('.home-cast .character').forEach(el=>sprites.mount(el,cast.find(name=>el.classList.contains(`cast-${name}`))));
let lastCutinVariant=-1;
let character=0, lastCharacter=-1, task=null, lastFrame=performance.now(), running=false, best=0, modalReturn=null;
let preferences={sound:true,effects:true,haptics:true,voice:true,mode:'zh-ja'};
try {preferences={...preferences,...JSON.parse(localStorage.getItem('zh-rush-settings')||'{}')};}catch{}
let selectedMode=MODES[preferences.mode]?preferences.mode:'zh-ja';
const storage=platform.getStorage();
let profile=loadProfile(storage),activeRecord=profile.history[0]||null;
const unsavedRecords=new Set();
best=selectModeProfile(profile,selectedMode).best;
const fmt = n => n.toLocaleString('en-US');
const sprite = name => `./assets/sprites/${name}.png`;
function resize() {
  const width=window.visualViewport?.width||innerWidth, height=window.visualViewport?.height||innerHeight;
  const textFocused=['kana-answer','vocabulary-search'].includes(document.activeElement?.id);
  if(!textFocused)viewportRestHeight=height;
  const typing=textFocused&&height<Math.max(innerHeight,viewportRestHeight)*.8;
  const scale=typing?width/393:Math.min(width/393,height/852);
  const boardHeight=typing?height/scale:852;
  cabinet.classList.toggle('keyboard-open',typing);cabinet.style.height=`${boardHeight}px`;cabinet.style.marginTop=`${-boardHeight/2}px`;cabinet.style.top=`${height/2+(window.visualViewport?.offsetTop||0)}px`;
  cabinet.style.setProperty('--scene-scale',scale);
  // Keep env() live: WKWebView may publish safe-area insets after initial script execution.
  cabinet.style.setProperty('--safe-top',`calc(env(safe-area-inset-top, 0px) / ${scale})`);
  cabinet.style.setProperty('--safe-bottom',`calc(env(safe-area-inset-bottom, 0px) / ${scale})`);
  if(running && game.question) protectQuestionText();
}
resize();window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);

function applyPreferences() {
  audio.setMuted(!preferences.sound);fx.reduced=!preferences.effects;
  sprites.reduced=!preferences.effects;
  cabinet.classList.toggle('reduced',!preferences.effects);
  $('sound').setAttribute('aria-pressed',String(!preferences.sound));
  $('sound').setAttribute('aria-label',preferences.sound?'BGM・SEをオフ':'BGM・SEをオン');
  for(const [id,key,on,off] of [['setting-sound','sound','ON','OFF'],['setting-voice','voice','ON','OFF'],['setting-effects','effects','MAX','SOFT'],['setting-haptics','haptics','ON','OFF']]) {
    $(id).textContent=preferences[key]?on:off;$(id).setAttribute('aria-pressed',String(preferences[key]));
  }
  if(!platform.hapticsAvailable) {$('setting-haptics').textContent='非対応';$('setting-haptics').disabled=true;}
  try{localStorage.setItem('zh-rush-settings',JSON.stringify(preferences));}catch{}
}
applyPreferences();
function vibrate(pattern) {if(preferences.haptics)platform.haptic(pattern);}
function modeProfile(mode=selectedMode) {return selectModeProfile(profile,mode);}
function updateBest() {best=modeProfile().best;$('home-best').textContent=fmt(best);$('high-score-mini').textContent=`BEST ${fmt(best)}`;$('last-result').disabled=!modeProfile().history.length;}
updateBest();
function screen(id) {const focused=document.activeElement;if(focused?.tagName==='INPUT'&&focused.closest('.screen')?.id!==id)focused.blur();for(const name of ['home','play','results','records','vocabulary','practice']) $(name).hidden=name!==id;cabinet.dataset.screen=id;}
function toast(message) {clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,2500);}
function chooseMode(mode) {
  if(!MODES[mode]||running)return;selectedMode=mode;preferences.mode=mode;applyPreferences();
  document.querySelectorAll('[data-mode]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.mode===mode)));updateBest();
  if(!$('records').hidden)showRecords();
}
async function speakWord(hanzi,{manual=false,slow=false,pinyin=null,speechRisk=null}={}) {
  if(!manual&&!preferences.voice)return;
  const request=++speechRequest,epoch=speech.sequence,version=runVersion,view=cabinet.dataset.screen;
  const entry=running&&game.question?.hanzi===hanzi?game.question:practiceWord?.hanzi===hanzi?practiceWord:VOCABULARY.find(v=>v.hanzi===hanzi);
  await audio.unlock();
  if(request!==speechRequest||epoch!==speech.sequence||version!==runVersion||view!==cabinet.dataset.screen)return;
  const result=await speech.speak(hanzi,{slow,pinyin:pinyin??entry?.expectedPinyin??entry?.pinyin??'',speechRisk:speechRisk??entry?.speechRisk??false});
  if(result.reason==='audio-unavailable'&&manual)toast('音声を読み込めませんでした');
  if(result.reason==='voice-unavailable'){$('voice-status').textContent='中国語音声なし';if(manual)toast('中国語の音声を端末に追加してください');}
}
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
  fx.protected=[...document.querySelectorAll('.word-card,.choice,.assemble-panel,.kana-panel')].filter(el=>el.getClientRects().length).map(el=>{const r=el.getBoundingClientRect();return{x:(r.left-bounds.left)/scale+6,y:(r.top-bounds.top)/scale+6,width:r.width/scale-12,height:r.height/scale-12};});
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
  closeModals();speech.stop();recorder.cancel();$('practice-audio').pause();audio.stop();fx.clear();cabinet.classList.remove('cold','cinematic','shake');cabinet.dataset.round='0';cabinet.dataset.energy='0';
  updateBest();screen('home');
}
function showRecords() {
  closeModals();audio.stop();fx.clear();cabinet.dataset.round='0';cabinet.dataset.energy='0';
  const current=modeProfile(),t=current.totals;
  $('records-best').textContent=fmt(best);$('records-plays').textContent=fmt(t.plays);
  $('records-correct').textContent=fmt(t.correct);$('records-rate').textContent=t.answered?`${Math.round(t.correct/t.answered*100)}%`:'—';
  $('records-combo').textContent=fmt(t.maxCombo);$('records-round').textContent=t.bestRound?`R${t.bestRound}`:'—';
  $('history-count').textContent=`${current.history.length} GAMES`;
  $('history-list').replaceChildren(...current.history.map(record=>{
    const button=document.createElement('button');button.className='history-item';button.dataset.recordId=record.id;
    const rank=document.createElement('b');rank.className='history-rank';rank.textContent=rankForScore(record.score)[0];
    const detail=document.createElement('div');const score=document.createElement('strong');score.textContent=fmt(record.score);
    const meta=document.createElement('span');meta.textContent=`${record.correct}/${record.answered} 正解 · ${record.maxCombo} COMBO`;
    detail.append(score,meta);
    const info=document.createElement('div');info.className='history-date';const date=document.createElement('span');date.textContent=recordDate(record);
    const state=document.createElement('small');state.textContent=record.completed?'FINISH':'途中終了';info.append(date,state);
    button.append(rank,detail,info);button.addEventListener('click',()=>showResult(record));return button;
  }));
  if(!current.history.length){const empty=document.createElement('div');empty.className='history-empty';empty.innerHTML='<img src="./assets/sprites/star.png" alt=""><b>最初の記録をつくろう!</b>';$('history-list').append(empty);}
  screen('records');
}
function showResult(record,{newBest=false,unsaved=unsavedRecords.has(record?.id)}={}) {
  if(!record)return;
  activeRecord=record;closeModals();fx.clear();
  selectedMode=record.mode||selectedMode;updateBest();
  const rate=record.answered?Math.round(100*record.correct/record.answered):0;
  const [rank,title]=rankForScore(record.score);
  $('rank').textContent=rank;$('rank').style.fontSize=rank.length>2?'61px':rank.length>1?'74px':'88px';$('rank-title').textContent=title;
  $('result-stamp').textContent=`${recordDate(record)} · ${unsaved?'保存できません':record.completed?'FINISH':'途中終了'}`;
  $('final-score').textContent=fmt(record.score);$('result-best').textContent=`BEST ${fmt(best)}`;
  $('result-hits').textContent=`${record.correct}/${record.answered}`;$('result-combo').textContent=record.maxCombo;$('result-rate').textContent=`${rate}%`;
  $('result-round').textContent=record.bestRound?`R${record.bestRound}`:'—';$('result-time').textContent=record.seconds.toFixed(1);
  $('result-rank-number').textContent=`#${1+modeProfile(record.mode).history.filter(r=>r.score>record.score).length}`;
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
  speech.stop();$('feedback').hidden=true;$('correction').textContent='';
  const q=game.nextQuestion();if(!q){finish();return;}
  const index=cast.indexOf(chooseCharacter({round:game.round,special:game.special,last:cast[lastCharacter]}));lastCharacter=index;setCharacter(index);
  cabinet.dataset.mode=game.mode;
  const chinesePrompt=game.mode==='zh-ja'||game.mode==='kana',prompt=chinesePrompt?q.hanzi:q.meanings[0];
  $('word').textContent=prompt;$('word').lang=chinesePrompt?'zh-CN':'ja';
  $('word').classList.toggle('long',prompt.length>9);$('word').classList.toggle('hanzi-word',chinesePrompt);
  $('word').style.setProperty('--prompt-size',chinesePrompt?(prompt.length>7?'30px':'43px'):(prompt.length>18?'18px':prompt.length>11?'21px':'26px'));
  $('word-type').textContent=MODES[game.mode].label;
  $('word-pinyin').textContent=game.mode==='ja-zh'?'':q.pinyin;
  $('word-instruction').textContent=game.mode==='assemble'?'漢字を順に選ぶ':game.mode==='kana'?'意味をひらがなで書く':'正解を撃ち抜け!';
  $('question-count').textContent=`SHOT ${String(game.questionNumber).padStart(2,'0')}`;
  $('special-label').hidden=!game.special;
  if(game.special)$('special-label').textContent=`${SPECIALS[game.special].label} ×${SPECIALS[game.special].multiplier}`;
  $('question-hint').textContent=`${game.questionLimit}秒 / ${MODES[game.mode].label}`;
  $('choices').hidden=!['zh-ja','ja-zh'].includes(game.mode);
  $('assemble-panel').hidden=game.mode!=='assemble';$('kana-panel').hidden=game.mode!=='kana';
  $('choices').replaceChildren(...q.choices.map((choice,index)=>{
    const button=document.createElement('button');button.className='choice';button.dataset.choice=choice;button.lang=game.mode==='ja-zh'?'zh-CN':'ja';
    const letter=document.createElement('span');letter.className='letter';letter.textContent=String.fromCharCode(65+index);
    const label=document.createElement('span');label.className='answer-label';label.textContent=choice;button.append(letter,label);
    button.addEventListener('click',()=>select(choice,button));return button;
  }));
  $('assembled-answer').textContent='';$('assemble-submit').disabled=true;
  $('tiles').replaceChildren(...(q.tiles||[]).map(char=>{const button=document.createElement('button');button.type='button';button.className='hanzi-tile';button.lang='zh-CN';button.textContent=char;button.addEventListener('click',()=>{if(game.phase!=='answering')return;const value=$('assembled-answer').textContent;if([...value].length<12)$('assembled-answer').textContent=value+char;$('assemble-submit').disabled=!$('assembled-answer').textContent;audio.tick();vibrate(8);});return button;}));
  $('kana-answer').value='';$('kana-answer').disabled=false;$('kana-submit').disabled=true;
  renderHud();renderTime();protectQuestionText();
  if(!audio.playing)audio.start();
  if(!cabinet.classList.contains('cold')){audio.setEnergy(game.combo,game.round);fx.energy=Math.min(2,game.combo*.08+game.round*.25);}
  const announce=()=>{
    const version=runVersion,number=game.questionNumber;game.phase='announcing';
    $('question-hint').textContent='中国語を聴く';
    document.querySelectorAll('.choice,.hanzi-tile').forEach(button=>button.disabled=true);$('kana-answer').disabled=true;$('word-speak').disabled=true;
    Promise.resolve(speakWord(q.hanzi,{pinyin:q.expectedPinyin||q.pinyin,speechRisk:q.speechRisk})).finally(()=>{
      if(!running||version!==runVersion||number!==game.questionNumber)return;
      if(game.phase==='paused'&&game.resumePhase==='announcing')game.resumePhase='answering';
      else if(game.phase==='announcing')game.phase='answering';else return;
      document.querySelectorAll('.choice,.hanzi-tile').forEach(button=>button.disabled=false);$('kana-answer').disabled=false;$('word-speak').disabled=false;
      $('question-hint').textContent=`${game.questionLimit}秒 / ${MODES[game.mode].label}`;lastFrame=performance.now();
    });
  };
  if(game.special) cutin(game.special,`正解で ×${SPECIALS[game.special].multiplier} ＋ RUSH`,1050,()=>{game.openQuestion();lastFrame=performance.now();announce();},game.special);
  else announce();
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
  const fighter=$('fighter').getBoundingClientRect(),muzzle=CAST_META[cast[character]].muzzle;
  const from=fighter.width?{x:(fighter.left-bounds.left+fighter.width*muzzle.x)/scale,y:(fighter.top-bounds.top+fighter.height*muzzle.y)/scale}:{x:244,y:270};
  fx.shoot(from,{x:(target.left-bounds.left+target.width/2)/scale,y:(target.top-bounds.top+target.height/2)/scale});
  const result=game.answer(choice);if(result){const item=game.mode==='ja-zh'?game.question.choiceWords.find(item=>item.label===choice):game.question;feedback(result,speakWord(item?.hanzi||game.question.hanzi,{pinyin:item?.expectedPinyin||item?.pinyin,speechRisk:item?.speechRisk}));}
}
function handleTick(result) {if(result.type==='end')finish();else feedback(result);}
function feedback(result,speechDone=Promise.resolve()) {
  let voiceFinished=false;Promise.resolve(speechDone).then(()=>voiceFinished=true,()=>voiceFinished=true);
  const version=runVersion;
  $('assemble-submit').disabled=true;$('kana-submit').disabled=true;$('kana-answer').disabled=true;
  document.querySelectorAll('.hanzi-tile').forEach(b=>b.disabled=true);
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
    $('correction').textContent=`${game.question.hanzi} · ${game.question.pinyin}　${game.question.meanings.join(' / ')}`;
  }
  renderHud();renderTime();if(result.correct)animate($('combo'),'bump');
  const advance=()=>{
    if(version!==runVersion||!running)return;
    if(!voiceFinished){schedule(60,advance);return;}
    $('feedback').hidden=true;
    if(result.entered) {
      renderHud();cutin('rush-0','ROUND 1 · SCORE ×2',1100,()=>{game.phase='transition';nextQuestion();},'red');
    } else if(result.continued!==null) {
      const hits=result.completedHits.filter(Boolean).length;
      if(result.continued) cutin(`rush-${game.round-1}`,`${hits}/5 HIT · 継続! ×${Number(game.multiplier().toFixed(1))}`,1150,()=>{game.phase='transition';nextQuestion();},['','red','blue','silver','gold','rainbow'][game.round]);
      else cutin('rush-end',`${hits}/5 HIT · ${Math.round(result.continuationChance*100)}%`,700,()=>{game.phase='transition';nextQuestion();},'',true);
    } else {game.phase='transition';nextQuestion();}
  };schedule(result.correct?620:1100,advance);
}
async function start() {
  if(running)return;running=true;runVersion++;speech.stop();recorder.cancel();$('practice-audio').pause();
  await audio.unlock();await speech.refresh();
  closeModals();task=null;game.start(selectedMode);fx.clear();cabinet.classList.remove('cold');cabinet.dataset.round='0';
  screen('play');$('feedback').hidden=true;renderHud();renderTime();
  audio.setEnergy(0,0);audio.start();
  cutin('ready','100 SEC / WORD RUSH',550,()=>cutin('go','',380,()=>{game.phase='transition';nextQuestion();},'',true),'',true);
  lastFrame=performance.now();
}
function finish({completed=game.remaining<=0,destination='results',celebrate=true}={}) {
  if(!running)return;running=false;runVersion++;speech.stop();game.phase='finished';task=null;audio.stop();vibrate(0);fx.energy=0;$('kana-answer').blur();
  $('feedback').hidden=true;$('cutin').hidden=true;cabinet.classList.remove('cinematic');closeModals();
  const previousBest=modeProfile(game.mode).best,record=createRecord(game,{completed});
  profile=appendRecord(profile,record);best=modeProfile(game.mode).best;const saved=saveProfile(storage,profile);
  if(saved)unsavedRecords.clear();else unsavedRecords.add(record.id);
  updateBest();showResult(record,{newBest:record.score>previousBest,unsaved:!saved});
  if(destination==='home')goHome();else if(celebrate){audio.fanfare(3);fx.burst(196,250,4);}
  return record;
}
function pause() {
  if(!running||game.phase==='paused')return;
  flushClock();if(!running)return;
  if(game.pause()) {speech.stop();audio.stop();$('kana-answer').blur();vibrate(0);$('pause-score').textContent=fmt(game.score);$('pause-time').textContent=game.remaining.toFixed(1);$('pause-panel').hidden=false;cabinet.classList.add('modal-open');$('resume').focus();}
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
function showVocabulary() {goHome();screen('vocabulary');visibleWords=50;renderVocabulary();}
function renderVocabulary() {
  const query=$('vocabulary-search').value.trim().toLowerCase();
  const plain=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const list=VOCABULARY.filter(v=>!query||[v.hanzi,...(v.senses||[v]).map(s=>s.pinyin),...v.meanings,...v.kanaAnswers].some(s=>s.toLowerCase().includes(query)||plain(s.toLowerCase()).includes(plain(query))));
  $('vocabulary-count').textContent=`${list.length}語`;$('vocabulary-more').hidden=list.length<=visibleWords;
  $('vocabulary-list').replaceChildren(...list.slice(0,visibleWords).map(entry=>{
    const row=document.createElement('article');row.className='vocabulary-item';
    const info=document.createElement('div'),hanzi=document.createElement('strong');info.className='vocabulary-info';hanzi.textContent=entry.hanzi;hanzi.lang='zh-CN';info.append(hanzi);
    for(const sense of entry.senses||[entry]) {
      const line=document.createElement('div');line.className='vocabulary-sense';
      const definition=document.createElement('div'),pinyin=document.createElement('span'),meaning=document.createElement('p');pinyin.textContent=sense.pinyin;pinyin.lang='zh-Latn';meaning.textContent=sense.meanings.join(' / ');definition.append(pinyin,meaning);
      const controls=document.createElement('div');controls.className='vocabulary-controls';
      const listen=document.createElement('button');listen.className='icon-button';listen.textContent='▶';listen.setAttribute('aria-label',`${entry.hanzi} ${sense.pinyin}を聴く`);listen.addEventListener('click',()=>speakWord(entry.hanzi,{manual:true,pinyin:sense.expectedPinyin||sense.pinyin,speechRisk:sense.speechRisk}));
      const practice=document.createElement('button');practice.className='text-button';practice.textContent='練習';practice.addEventListener('click',()=>openPractice(entry,sense));controls.append(listen,practice);line.append(definition,controls);info.append(line);
    }
    row.append(info);return row;
  }));
  if(!list.length){const empty=document.createElement('div');empty.className='history-empty';empty.textContent='見つかりませんでした';$('vocabulary-list').append(empty);}
}
function openPractice(entry=null,senseOverride=null) {
  goHome();screen('practice');const word=entry||VOCABULARY[Math.floor(Math.random()*VOCABULARY.length)],senses=word.senses||[word],sense=senseOverride||senses[Math.floor(Math.random()*senses.length)];practiceWord={...word,...sense,expectedPinyin:sense.expectedPinyin||sense.pinyin,speechRisk:sense.speechRisk??word.speechRisk,senses:undefined};
  $('practice-hanzi').textContent=practiceWord.hanzi;$('practice-hanzi').style.fontSize=practiceWord.hanzi.length>9?'28px':practiceWord.hanzi.length>5?'36px':'51px';$('practice-pinyin').textContent=practiceWord.pinyin;$('practice-meaning').textContent=practiceWord.meanings[0];
  $('practice-audio').hidden=true;$('practice-audio').removeAttribute('src');
  sprites.mount(document.querySelector('.practice-character'),'fox');speakWord(practiceWord.hanzi);
}
function recorderChanged(state,url=null) {
  const button=$('practice-record');if(!button)return;
  button.dataset.state=state;button.disabled=state==='requesting'||state==='processing';button.setAttribute('aria-label',state==='recording'?'録音を止める':'録音する');
  $('practice-listen').disabled=$('practice-slow').disabled=['requesting','recording','processing'].includes(state);
  $('practice-status').textContent=state==='requesting'?'マイクを準備中':state==='recording'?'録音中':state==='processing'?'録音を保存中':state==='ready'?'録音を再生して聴き比べ':'録音して聴き比べ';
  if(state!=='ready'){$('practice-audio').pause();$('practice-audio').hidden=true;}
  if(state==='idle')$('practice-audio').removeAttribute('src');
  if(url){$('practice-audio').src=url;$('practice-audio').hidden=false;}
}
async function toggleRecording() {
  if(recorder.state==='recording'){recorder.stop();return;}
  speech.stop();audio.stop();$('practice-audio').pause();recordStarted=performance.now();
  try{if(await recorder.start())recordStarted=performance.now();}
  catch(error){toast(error.name==='NotAllowedError'?'マイクの使用を許可してください':error.message==='unsupported'?'この環境では録音できません':'録音を開始できませんでした');}
}
function review() {
  const unique=activeRecord?.mistakes || [];
  $('review-list').replaceChildren(...unique.map(m=>{
    const row=document.createElement('article');row.className='review-item';const top=document.createElement('div');
    const word=document.createElement('b');word.textContent=m.hanzi||m.word;word.lang='zh-CN';const meaning=document.createElement('span');meaning.textContent=m.meanings?.join(' / ')||m.meaning;
    const example=document.createElement('p');example.textContent=m.pinyin||'';const listen=document.createElement('button');listen.className='review-listen';listen.textContent='▶';listen.setAttribute('aria-label',`${m.hanzi||m.word}を聴く`);listen.addEventListener('click',()=>speakWord(m.hanzi||m.word,{manual:true,pinyin:m.pinyin}));top.append(word,meaning,listen);row.append(top,example);return row;
  }));
  if(!unique.length){const el=document.createElement('div');el.className='review-empty';el.textContent='ALL CLEAR!';$('review-list').append(el);}
  openModal('review-panel');
}
$('start').addEventListener('click',start);$('replay').addEventListener('click',start);
document.querySelectorAll('#mode-picker [data-mode]').forEach(button=>button.addEventListener('click',()=>chooseMode(button.dataset.mode)));
$('record-mode-picker').replaceChildren(...Object.values(MODES).map(mode=>{const button=document.createElement('button');button.dataset.mode=mode.id;button.textContent=mode.label;button.setAttribute('aria-pressed',String(mode.id===selectedMode));button.addEventListener('click',()=>chooseMode(mode.id));return button;}));
$('vocabulary-total').textContent=VOCABULARY.length;chooseMode(selectedMode);
$('vocabulary-open').addEventListener('click',showVocabulary);$('vocabulary-home').addEventListener('click',goHome);
$('vocabulary-search').addEventListener('input',()=>{visibleWords=50;renderVocabulary();});$('vocabulary-more').addEventListener('click',()=>{visibleWords+=50;renderVocabulary();});
$('practice-open').addEventListener('click',()=>openPractice());$('practice-home').addEventListener('click',goHome);$('practice-next').addEventListener('click',()=>openPractice());
$('practice-listen').addEventListener('click',()=>{if(['requesting','recording','processing'].includes(recorder.state))return;$('practice-audio').pause();speakWord(practiceWord?.hanzi,{manual:true});});
$('practice-slow').addEventListener('click',()=>{if(['requesting','recording','processing'].includes(recorder.state))return;$('practice-audio').pause();speakWord(practiceWord?.hanzi,{manual:true,slow:true});});
$('practice-record').addEventListener('click',toggleRecording);$('practice-audio').addEventListener('play',()=>speech.stop());
$('word-speak').addEventListener('click',()=>speakWord(game.question?.hanzi,{manual:true}));$('voice-test').addEventListener('click',()=>{const sample=VOCABULARY.find(v=>v.hanzi==='学习')||VOCABULARY[0];speakWord(sample.hanzi,{manual:true,pinyin:sample.pinyin});});
$('tile-back').addEventListener('click',()=>{if(game.phase!=='answering')return;$('assembled-answer').textContent=[...$('assembled-answer').textContent].slice(0,-1).join('');$('assemble-submit').disabled=!$('assembled-answer').textContent;});
$('tile-clear').addEventListener('click',()=>{if(game.phase!=='answering')return;$('assembled-answer').textContent='';$('assemble-submit').disabled=true;});
$('assemble-submit').addEventListener('click',()=>select($('assembled-answer').textContent,$('assemble-submit')));
$('kana-answer').addEventListener('input',()=>{$('kana-submit').disabled=!$('kana-answer').value.trim();});
$('kana-answer').addEventListener('focus',resize);$('kana-answer').addEventListener('blur',()=>requestAnimationFrame(resize));
$('kana-panel').addEventListener('submit',event=>{event.preventDefault();if($('kana-answer').value.trim())select($('kana-answer').value,$('kana-submit'));});
speech.init().then(()=>$('voice-status').textContent=speech.available?'普通話':'中国語音声なし');
$('pause').addEventListener('click',pause);$('resume').addEventListener('click',resume);
$('quit').addEventListener('click',()=>finish({completed:false}));$('review-open').addEventListener('click',review);
$('home-open').addEventListener('click',goHome);$('records-home').addEventListener('click',goHome);
$('records-open').addEventListener('click',showRecords);$('result-records').addEventListener('click',showRecords);
$('last-result').addEventListener('click',()=>showResult(modeProfile().history[0]));$('records-play').addEventListener('click',start);
$('pause-home').addEventListener('click',()=>finish({completed:false,destination:'home',celebrate:false}));
$('restart').addEventListener('click',()=>{finish({completed:false,celebrate:false});start();});
$('how-to').addEventListener('click',()=>{$('help-action').textContent=selectedMode==='assemble'?'漢字を並べる':selectedMode==='kana'?'意味を書く':'4択をタップ!';$('help-normal').textContent=`${MODES[selectedMode].normalSeconds}秒 / 1問`;$('help-rush').textContent=`${MODES[selectedMode].rushSeconds}秒 / スコア ×2〜4`;openModal('help-panel');});
document.querySelectorAll('.settings-open').forEach(b=>b.addEventListener('click',()=>openModal('settings-panel')));
document.querySelectorAll('.close-modal').forEach(b=>b.addEventListener('click',closeModals));
for(const [id,key] of [['sound','sound'],['setting-sound','sound'],['setting-voice','voice'],['setting-effects','effects'],['setting-haptics','haptics']]) $(id).addEventListener('click',()=>{preferences[key]=!preferences[key];applyPreferences();if(key==='sound'&&preferences.sound)audio.unlock();if(key==='voice'&&!preferences.voice)speech.stop();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){speech.stop();recorder.cancel();$('practice-audio').pause();pause();}});
window.addEventListener('pagehide',()=>{speech.stop();recorder.cancel();$('practice-audio').pause();pause();});
document.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(e.key==='Escape') {if(game.phase==='paused')resume();else if(running)pause();else closeModals();}
  if(/^[1-4]$/.test(e.key)&&game.phase==='answering'&&['zh-ja','ja-zh'].includes(game.mode)&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName))$('choices').children[Number(e.key)-1]?.click();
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
    fx.protectText=['answering','announcing'].includes(game.phase);fx.update(Math.min(dt,.05));sprites.update(Math.min(dt,.05));
  }
  if(running)renderTime();if(recorder.state==='recording')$('practice-status').textContent=`録音中 ${Math.min(8,(performance.now()-recordStarted)/1000).toFixed(1)}秒`;audio.update();requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if(!platform.isNative && 'serviceWorker' in navigator && location.hostname!=='localhost' && location.hostname!=='127.0.0.1') navigator.serviceWorker.register('./sw.js').catch(()=>{});
// Explicit development harness, never included as a normal production control.
if(['localhost','127.0.0.1'].includes(location.hostname)&&new URLSearchParams(location.search).has('qa')) {
  window.__qa={game,finish,nextQuestion,audio,fx,sprites,preferences,pause,resume,profile:()=>profile,
    getState:()=>({phase:game.phase,score:game.score,combo:game.combo,remaining:game.remaining,questionLeft:game.questionLeft,round:game.round,special:game.special,answer:game.question?.meaning,questionNumber:game.questionNumber}),
    force:({round=0,combo=0,special=null,remaining=100}={})=>{task=null;$('cutin').hidden=true;$('feedback').hidden=true;running=true;game.round=round;game.combo=combo;game.remaining=remaining;game.roundHits=[];cabinet.classList.remove('cold','cinematic');nextQuestion();task=null;$('cutin').hidden=true;cabinet.classList.remove('cinematic');game.special=special;game.phase='answering';speech.stop();document.querySelectorAll('.choice,.hanzi-tile').forEach(button=>button.disabled=false);$('kana-answer').disabled=false;lastFrame=performance.now();renderHud();renderTime();audio.setEnergy(combo,round);fx.energy=round*.3+combo*.05;},
    cutin:(tier='rainbow',variant=null)=>{game.special=tier;cutin(tier,`正解で ×${SPECIALS[tier].multiplier} ＋ RUSH`,1800,()=>game.openQuestion(),tier,false,variant);},
  };
}
