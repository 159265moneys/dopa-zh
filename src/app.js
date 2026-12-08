import {Game, SPECIALS} from './engine.js';
import {VOCABULARY} from './data/vocabulary.js';
import {MODES} from './learning.js';
import {STAGES} from './stages.js';
import {ArcadeAudio} from './audio.js';
import {Effects} from './effects.js';
import {loadProfile,createRecord,appendRecord,saveProfile,rankForScore,selectModeProfile,getProgress} from './records.js';
import {SpriteAnimator,CAST_META,CAST_IDS,chooseCharacter} from './sprites.js';
import {platform} from './platform.js';
import {MandarinSpeech} from './speech.js';
import {LocalRecorder} from './recorder.js';
import {createPinyinApp} from './pinyin-app.js';
import {installGameInteractionGuards} from './game-interactions.js';

installGameInteractionGuards(document);
const $ = id => document.getElementById(id);
const cabinet=$('cabinet'), audio=new ArcadeAudio(), fx=new Effects($('fx'));
const sprites=new SpriteAnimator();
const game=new Game(VOCABULARY);
const speech=new MandarinSpeech(active=>{audio.duck?.(active);cabinet.classList.toggle('speaking',active);},{getAudioContext:()=>audio.ctx});
const recorder=new LocalRecorder(recorderChanged);
let practiceWord=null,recordStarted=0,visibleWords=50,toastTimer=null,runVersion=0,speechRequest=0;
let pinyinApp=null,pinyinActive=false;
let viewportRestHeight=innerHeight;
const cast=CAST_IDS;
document.querySelectorAll('.home-cast .character').forEach(el=>sprites.mount(el,cast.find(name=>el.classList.contains(`cast-${name}`))));
let lastCutinVariant=-1;
let character=0, lastCharacter=-1, task=null, lastFrame=performance.now(), running=false, best=0, modalReturn=null;
let preferences={sound:true,effects:true,haptics:true,voice:true,mode:'zh-ja'};
try {preferences={...preferences,...JSON.parse(localStorage.getItem('zh-rush-settings')||'{}')};}catch{}
let selectedMode=MODES[preferences.mode]?preferences.mode:'zh-ja';
const storage=platform.getStorage();
let profile=loadProfile(storage),activeRecord=profile.history[0]||null;
const unsavedRecords=new Set();
const MODE_LABELS={'zh-ja':'中 → 日','ja-zh':'日 → 中',assemble:'漢字組立',kana:'ひらがな',mixed:'ミックス'};
const ACTIVITY_LABELS={main:'メイン',stage:'練習',exam:'進級テスト',endless:'エンドレス'};
let selectedStage=1,endlessMode='assemble',recordActivity='main',recordLevel=getProgress(profile).clearedCount;
let lastRun={activity:'main',mode:selectedMode,stageId:1},lastDestination='home';
const metric=record=>record.activity==='endless'?record.maxCombo:record.score;
const visualRound=()=>game.visualRound??game.round;

best=selectModeProfile(profile,selectedMode).best;
const fmt = n => n.toLocaleString('en-US');
const sprite = name => `./assets/sprites/${name}.png`;
function resize() {
  const width=window.visualViewport?.width||innerWidth, height=window.visualViewport?.height||innerHeight;
  const textFocused=['kana-answer','vocabulary-search','py-search'].includes(document.activeElement?.id);
  if(!textFocused)viewportRestHeight=height;
  const typing=textFocused&&height<Math.max(innerHeight,viewportRestHeight)*.8;
  const scale=typing?width/393:Math.min(width/393,height/852);
  const boardHeight=typing?height/scale:852;
  cabinet.classList.toggle('keyboard-open',typing);cabinet.style.height=`${boardHeight}px`;cabinet.style.marginTop=`${-boardHeight/2}px`;cabinet.style.top=`${height/2+(window.visualViewport?.offsetTop||0)}px`;
  cabinet.style.setProperty('--scene-scale',scale);
  // Keep env() live: WKWebView may publish safe-area insets after initial script execution.
  const safeFixture=['localhost','127.0.0.1'].includes(location.hostname)&&new URLSearchParams(location.search).has('qa-safe-area');
  cabinet.style.setProperty('--safe-top',safeFixture?'59px':`calc(env(safe-area-inset-top, 0px) / ${scale})`);
  cabinet.style.setProperty('--safe-bottom',safeFixture?'34px':`calc(env(safe-area-inset-bottom, 0px) / ${scale})`);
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
  $('setting-haptics').closest('.setting-row').hidden=!platform.hapticsAvailable;
  try{localStorage.setItem('zh-rush-settings',JSON.stringify(preferences));}catch{}
}
applyPreferences();
function vibrate(pattern) {if(preferences.haptics)platform.haptic(pattern);}
function modeProfile(mode=selectedMode) {return selectModeProfile(profile,mode);}
function updateBest() {best=modeProfile().best;$('home-best').textContent=fmt(best);$('last-result').disabled=!modeProfile().history.length;}
updateBest();
function menuMusic() {
  if(pinyinActive)return;
  if(running||document.hidden||['requesting','recording','processing'].includes(recorder.state))return;
  const view=cabinet.dataset.screen;
  if(['home','stages','endless','records','results','vocabulary'].includes(view))audio.start(view==='stages'?'stage':view==='endless'?'endless':'home');
}
function screen(id) {
  const focused=document.activeElement;if(focused?.tagName==='INPUT'&&focused.closest('.screen')?.id!==id)focused.blur();
  for(const name of ['home','stages','endless','play','results','records','vocabulary','practice']) $(name).hidden=name!==id;
  cabinet.dataset.screen=id;
  if(id==='practice')audio.stop();
  $('main-nav').hidden=!['home','stages','endless','records'].includes(id);
  document.querySelectorAll('[data-nav]').forEach(button=>{if(button.dataset.nav===id)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
  menuMusic();
}
function clearScene() {
  closeModals();speech.stop();recorder.cancel();$('practice-audio').pause();fx.clear();
  cabinet.classList.remove('cold','cinematic','shake');cabinet.dataset.round='0';cabinet.dataset.energy='0';cabinet.dataset.activity='';
}
function showStages() {
  if(running)return;clearScene();lastDestination='stages';
  const progress=getProgress(profile);selectedStage=Math.min(selectedStage,progress.unlockedCount);
  $('stage-progress').textContent=`${progress.clearedCount} / 20`;
  $('stage-grid').replaceChildren(...STAGES.map(stage=>{
    const button=document.createElement('button'),number=document.createElement('strong'),rank=document.createElement('span');button.className='stage-card';number.textContent=String(stage.id).padStart(2,'0');
    const cleared=stage.id<=progress.clearedCount,locked=stage.id>progress.unlockedCount;
    button.classList.toggle('cleared',cleared);button.disabled=locked;button.setAttribute('aria-pressed',String(stage.id===selectedStage));button.setAttribute('aria-label',`ステージ${stage.id}${locked?' 未解放':cleared?' 合格済み':''}`);button.append(number);
    if(locked){rank.innerHTML='<svg viewBox="0 0 24 24"><path d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z"/></svg>';}
    else {const score=selectModeProfile(profile,'mixed',{activity:'exam',stageId:stage.id}).best;rank.textContent=score?rankForScore(score)[0]:'·';}button.append(rank);
    button.addEventListener('click',()=>{selectedStage=stage.id;showStages();});return button;
  }));
  renderStageDetail();screen('stages');
}
function renderStageDetail() {
  $('stage-title').textContent=`STAGE ${String(selectedStage).padStart(2,'0')}`;
  const examBest=selectModeProfile(profile,'mixed',{activity:'exam',stageId:selectedStage}).best;$('stage-exam-rank').textContent=examBest?rankForScore(examBest)[0]:'—';
  $('stage-mode-picker').replaceChildren(...Object.keys(MODES).map(mode=>{
    const button=document.createElement('button'),label=document.createElement('span'),rank=document.createElement('b');label.textContent=MODE_LABELS[mode];
    const score=selectModeProfile(profile,mode,{activity:'stage',stageId:selectedStage}).best;rank.textContent=score?rankForScore(score)[0]:'—';button.append(label,rank);button.setAttribute('aria-pressed',String(mode===selectedMode));
    button.addEventListener('click',()=>{chooseMode(mode);renderStageDetail();});return button;
  }));
}
function showEndless() {
  if(running)return;clearScene();lastDestination='endless';const progress=getProgress(profile);
  $('endless-level').textContent=`Lv.${progress.clearedCount}`;$('endless-words').textContent=`${progress.unlockedCount*50}語`;$('endless-limit').textContent=`${MODES[endlessMode].endlessSeconds}秒`;
  $('endless-best').textContent=fmt(selectModeProfile(profile,endlessMode,{activity:'endless',level:progress.clearedCount}).best);
  document.querySelectorAll('[data-endless-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.endlessMode===endlessMode)));
  sprites.mount($('endless-character'),'dragon');screen('endless');
}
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
  if(manual&&['audio-unavailable','voice-unavailable'].includes(result.reason))toast('音声を再生できません');
}
function schedule(ms,fn) {task={left:ms/1000,fn};}
function animate(el,name) {el.classList.remove(name);void el.offsetWidth;el.classList.add(name);}
function impact(tier=1) {animate(cabinet,'shake');animate($('flash'),'fire');vibrate([18+tier*7,35,12+tier*5]);}
function currentTier() {return game.activity==='endless'?Math.min(4,visualRound()):Math.min(4,Math.floor(Math.max(0,game.combo-1)/3));}
function renderCombo() {
  const tier=currentTier(), digits=String(game.combo);
  $('combo').classList.toggle('zero',game.combo===0);
  $('combo-digits').replaceChildren(...[...digits].map(char=>{const el=document.createElement('i');el.className='sprite-digit';el.style.backgroundImage=`url('${sprite(`digits-${tier}`)}')`;el.style.backgroundPosition=`${Number(char)*100/9}% 50%`;return el;}));
  $('combo-label').src=sprite(`combo-${tier}`);
  $('combo').setAttribute('aria-label',`${game.combo} コンボ`);
  const size=String(game.combo).length>=4?.75:1+Math.min(game.combo,15)*.012;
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
  const endless=game.activity==='endless',round=visualRound();
  $('hud-score-label').textContent=endless?'連続正解':'SCORE';$('score').textContent=endless?String(game.correct):String(game.score).padStart(6,'0');
  $('round-label').hidden=endless||!game.round;$('round-label').textContent=game.round?`${game.round}/5`:'';
  $('multiplier').hidden=endless;$('multiplier').firstChild.textContent=`×${Number(game.multiplier().toFixed(1))}`;
  cabinet.dataset.activity=game.activity;cabinet.dataset.round=String(round);
  cabinet.dataset.energy=String(endless?Math.min(3,round):Math.min(3,Math.floor(game.combo/3)));
  $('rush-banner').hidden=endless||!game.round;if(game.round)$('rush-banner').src=sprite(`rush-${game.round-1}`);
  $('chance-track').hidden=!endless&&!!game.round;$('round-pips').hidden=endless||!game.round;$('status-value').hidden=endless;
  if(endless){$('chance-fill').style.width=`${round>=5?100:game.correct%50*2}%`;}
  else if(game.round){
    const hits=game.roundHits.filter(Boolean).length;$('status-value').textContent=`${hits}/5`;
    $('round-pips').replaceChildren(...Array.from({length:5},(_,i)=>{const el=document.createElement('i');el.className=i<game.roundHits.length?(game.roundHits[i]?'hit':'miss'):i===game.roundHits.length?'current':'';el.setAttribute('aria-label',i<game.roundHits.length?(game.roundHits[i]?'正解':'不正解'):'未回答');return el;}));
  }else{const chance=game.combo>=3?Math.min(100,(game.combo+1)*10):0;$('status-value').textContent=`${chance}%`;$('chance-fill').style.width=`${chance}%`;}
  renderCombo();
}
function renderTime() {
  const endless=game.activity==='endless';$('game-time').textContent=endless?`Lv.${game.level}`:game.remaining.toFixed(1);
  $('game-time').parentElement.setAttribute('aria-label',endless?'エンドレスレベル':'残りゲーム時間');
  $('game-time').parentElement.classList.toggle('urgent',!endless&&game.remaining<=15);
  $('question-time').textContent=game.questionLeft.toFixed(2);
  $('question-timer').style.transform=`scaleX(${Math.max(0,game.questionLeft/game.questionLimit)})`;
  $('question-timer').parentElement.classList.toggle('urgent',game.questionLeft<=1);
}
function goHome() {if(running)return;clearScene();lastDestination='home';document.querySelectorAll('#mode-picker [data-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mode===selectedMode)));updateBest();screen('home');}
function selectedRecordProfile(){return selectModeProfile(profile,recordActivity==='exam'?'mixed':recordActivity==='endless'?endlessMode:selectedMode,{activity:recordActivity,stageId:recordActivity==='stage'||recordActivity==='exam'?selectedStage:null,level:recordActivity==='endless'?recordLevel:null});}
function showRecords() {
  if(running)return;clearScene();
  const progress=getProgress(profile);recordLevel=Math.min(recordLevel,progress.clearedCount);
  $('record-activity-picker').replaceChildren(...Object.entries(ACTIVITY_LABELS).map(([activity,label])=>{const button=document.createElement('button');button.textContent=label;button.setAttribute('aria-pressed',String(activity===recordActivity));button.addEventListener('click',()=>{recordActivity=activity;recordLevel=progress.clearedCount;showRecords();});return button;}));
  const scoped=recordActivity!=='main';$('record-scope').hidden=!scoped;
  if(scoped){const endless=recordActivity==='endless';$('record-scope').replaceChildren(...Array.from({length:endless?progress.clearedCount+1:progress.unlockedCount},(_,i)=>{const value=endless?i:i+1,option=document.createElement('option');option.value=String(value);option.textContent=endless?`Lv.${value}`:`STAGE ${String(value).padStart(2,'0')}`;option.selected=value===(endless?recordLevel:selectedStage);return option;}));}
  const modes=recordActivity==='exam'?[]:recordActivity==='endless'?['assemble','kana']:Object.keys(MODES);
  $('record-mode-picker').hidden=!modes.length;$('record-mode-picker').dataset.count=String(modes.length);
  $('record-mode-picker').replaceChildren(...modes.map(mode=>{const button=document.createElement('button');button.textContent=MODE_LABELS[mode];button.setAttribute('aria-pressed',String(mode===(recordActivity==='endless'?endlessMode:selectedMode)));button.addEventListener('click',()=>{if(recordActivity==='endless')endlessMode=mode;else{selectedMode=mode;preferences.mode=mode;applyPreferences();}showRecords();});return button;}));
  const current=selectedRecordProfile(),t=current.totals;
  $('records-best').textContent=fmt(current.best);$('records-plays').textContent=fmt(t.plays);
  $('records-correct').textContent=fmt(t.correct);$('records-rate').textContent=t.answered?`${Math.floor(t.correct/t.answered*1000)/10}%`:'—';
  $('records-combo').textContent=fmt(t.maxCombo);$('records-round').textContent=t.bestRound?`R${t.bestRound}`:'—';$('records-round').parentElement.hidden=recordActivity==='endless';
  $('history-list').replaceChildren(...current.history.map(record=>{
    const button=document.createElement('button');button.className='history-item';button.dataset.recordId=record.id;
    const rank=document.createElement('b');rank.className='history-rank';rank.textContent=record.activity==='endless'?`Lv.${record.level}`:rankForScore(record.score)[0];
    const detail=document.createElement('div'),score=document.createElement('strong'),summary=document.createElement('span');score.textContent=record.activity==='endless'?`${fmt(record.maxCombo)}連`:fmt(record.score);summary.textContent=record.activity==='endless'?MODE_LABELS[record.mode]:`${record.correct}/${record.answered} · ${record.maxCombo}連`;
    detail.append(score,summary);button.append(rank,detail);button.addEventListener('click',()=>showResult(record));return button;
  }));
  if(!current.history.length){const empty=document.createElement('div');empty.className='history-empty';empty.innerHTML='<img src="./assets/sprites/star.png" alt="">';$('history-list').append(empty);}
  screen('records');
}
function showResult(record,{newBest=false,unsaved=unsavedRecords.has(record?.id),unlocked=false}={}) {
  if(!record)return;activeRecord=record;closeModals();fx.clear();
  const endless=record.activity==='endless',exam=record.activity==='exam',passed=exam&&record.completed&&record.score>=10000;
  const current=selectModeProfile(profile,record.mode,{activity:record.activity,stageId:record.stageId,level:record.level});
  const rate=record.answered?Math.floor(1000*record.correct/record.answered)/10:0,[rank]=rankForScore(record.score);
  $('rank').textContent=endless?'∞':rank;$('rank').style.fontSize=endless?'100px':rank.length>2?'61px':rank.length>1?'74px':'88px';
  $('result-context').textContent=endless?`${MODE_LABELS[record.mode]} · Lv.${record.level}`:exam?`${passed?'合格':'進級テスト'} · STAGE ${String(record.stageId).padStart(2,'0')}`:record.activity==='stage'?`STAGE ${String(record.stageId).padStart(2,'0')} · ${MODE_LABELS[record.mode]}`:MODE_LABELS[record.mode];
  $('result-context').classList.toggle('passed',passed);$('result-score-label').textContent=endless?'連続正解':'SCORE';
  if(unsaved)toast('成績を保存できません');
  $('final-score').textContent=fmt(metric(record));$('result-best').textContent=fmt(current.best);
  $('result-hits').textContent=`${record.correct}/${record.answered}`;$('result-combo').textContent=record.maxCombo;$('result-rate').textContent=`${rate}%`;
  $('result-round').textContent=record.bestRound?`R${record.bestRound}`:'—';$('result-round').parentElement.hidden=endless;$('result-time').textContent=record.seconds.toFixed(1);
  $('result-rank-number').textContent=`#${1+current.history.filter(r=>metric(r)>metric(record)).length}`;
  $('new-best').hidden=!newBest;$('mistake-count').textContent=record.mistakes.length;
  $('next-stage').hidden=!(passed&&record.stageId<20&&getProgress(profile).unlockedCount>record.stageId);
  cabinet.classList.remove('cold','cinematic','shake');cabinet.dataset.round='0';cabinet.dataset.energy='0';cabinet.dataset.activity=record.activity;screen('results');$('replay').focus();
  if(unlocked){audio.ui('unlock');animate($('rank'),'bump');}
}
function setCharacter(index) {
  character=index;
  $('fighter').className=`character cast-${cast[index]}`;
  $('cutin-character').className=`character cast-${cast[index]}`;
  sprites.mount($('fighter'),cast[index]);sprites.mount($('cutin-character'),cast[index]);
}
function cutin(art,duration,done,tier='',simple=false,variant=null) {
  game.phase='cutin';$('cutin-art').src=sprite(art);$('cutin-art').alt=art.toUpperCase();
  const variants=['full','frame','diagonal','shutter'];
  if(!simple){let index=Math.floor(Math.random()*variants.length);if(index===lastCutinVariant)index=(index+1)%variants.length;lastCutinVariant=index;$('cutin').dataset.variant=variant||variants[index];}
  else $('cutin').dataset.variant='full';
  sprites.play($('cutin-character'),'celebrate');
  cabinet.classList.add('cinematic');
  $('cutin').dataset.tier=tier;
  $('cutin').classList.toggle('simple',simple);$('cutin').hidden=false;
  impact(simple?1:tier==='rainbow'?5:3);
  if(!simple) {audio.fanfare(tier==='rainbow'?5:2);fx.burst(196,420,tier==='rainbow'?5:3);}
  schedule(duration,()=>{$('cutin').hidden=true;cabinet.classList.remove('cinematic');done();});
}
function nextQuestion() {
  if(game.over||game.remaining<=0){finish();return;}
  speech.stop();$('feedback').hidden=true;
  const q=game.nextQuestion();if(!q){finish();return;}
  const index=cast.indexOf(chooseCharacter({round:visualRound(),special:game.special,last:cast[lastCharacter]}));lastCharacter=index;setCharacter(index);
  cabinet.dataset.mode=game.mode;
  if(game.mode!=='kana')$('kana-answer').blur();resize();
  $('answer-format').hidden=game.activity!=='exam';$('answer-format').textContent=MODE_LABELS[game.mode];
  const chinesePrompt=game.mode==='zh-ja'||game.mode==='kana',prompt=chinesePrompt?q.hanzi:q.meanings[0];
  $('word').textContent=prompt;$('word').lang=chinesePrompt?'zh-CN':'ja';
  $('word').classList.toggle('long',prompt.length>9);$('word').classList.toggle('hanzi-word',chinesePrompt);
  $('word').style.setProperty('--prompt-size',chinesePrompt?(prompt.length>7?'30px':'43px'):(prompt.length>18?'18px':prompt.length>11?'21px':'26px'));
  $('word-pinyin').textContent=game.mode==='ja-zh'?'':q.pinyin;
  $('special-label').hidden=!game.special;
  if(game.special)$('special-label').textContent=`×${SPECIALS[game.special].multiplier}`;
  $('choices').hidden=!['zh-ja','ja-zh'].includes(game.mode);
  $('assemble-panel').hidden=game.mode!=='assemble';$('kana-panel').hidden=game.mode!=='kana';
  $('choices').replaceChildren(...q.choices.map(choice=>{
    const button=document.createElement('button');button.className='choice';button.dataset.choice=choice;button.lang=game.mode==='ja-zh'?'zh-CN':'ja';
    const label=document.createElement('span');label.className='answer-label';label.textContent=choice;button.append(label);
    button.addEventListener('click',()=>select(choice,button));return button;
  }));
  $('assembled-answer').textContent='';$('assembled-answer').classList.remove('revealed-answer');$('assemble-submit').disabled=true;
  $('tiles').replaceChildren(...(q.tiles||[]).map(char=>{const button=document.createElement('button');button.type='button';button.className='hanzi-tile';button.lang='zh-CN';button.textContent=char;button.addEventListener('click',()=>{if(game.phase!=='answering')return;const value=$('assembled-answer').textContent;if([...value].length<12)$('assembled-answer').textContent=value+char;$('assemble-submit').disabled=!$('assembled-answer').textContent;audio.tick();vibrate(8);});return button;}));
  $('kana-answer').value='';$('kana-answer').classList.remove('revealed-answer');$('kana-answer').disabled=false;$('kana-submit').disabled=true;
  renderHud();renderTime();protectQuestionText();
  if(!audio.playing)audio.start('combat');
  if(!cabinet.classList.contains('cold')){audio.setEnergy(game.activity==='endless'?(game.correct>=250?50:game.combo%50/5):game.combo,visualRound());fx.energy=game.activity==='endless'?game.correct>=250?2:Math.min(2,visualRound()*.35+game.combo%50*.003):Math.min(2,game.combo*.08+game.round*.25);}
  const announce=()=>{
    const version=runVersion,number=game.questionNumber;game.phase='announcing';
    document.querySelectorAll('.choice,.hanzi-tile').forEach(button=>button.disabled=true);$('kana-answer').disabled=true;$('word-speak').disabled=true;
    Promise.resolve(speakWord(q.hanzi,{pinyin:q.expectedPinyin||q.pinyin,speechRisk:q.speechRisk})).finally(()=>{
      if(!running||version!==runVersion||number!==game.questionNumber)return;
      if(game.phase==='paused'&&game.resumePhase==='announcing')game.resumePhase='answering';
      else if(game.phase==='announcing')game.phase='answering';else return;
      document.querySelectorAll('.choice,.hanzi-tile').forEach(button=>button.disabled=false);$('kana-answer').disabled=false;$('word-speak').disabled=false;
      lastFrame=performance.now();
    });
  };
  if(game.special) cutin(game.special,1050,()=>{game.openQuestion();lastFrame=performance.now();announce();},game.special);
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
    cabinet.classList.remove('cold');audio.setEnergy(game.activity==='endless'?(game.correct>=250?50:game.combo%50/5):game.combo,visualRound());audio.correct(game.combo,result.special,game.activity==='endless'?visualRound():undefined);
    if(game.activity==='endless'&&game.correct<=250&&game.correct%50===0){animate($('play'),'tier-up');audio.ui('unlock');}
    $('feedback-art').src=sprite(result.special?'jackpot':game.questionLeft/game.questionLimit>.65?'perfect':'nice');
    $('feedback-art').alt='正解';renderGain(result.points,currentTier());
    fx.burst(196,340,1+currentTier());impact(1+currentTier());
  } else {
    sprites.play($('fighter'),result.timeout?'miss':'shoot',result.timeout?null:'miss');
    audio.miss();fx.clear({keepShots:true});vibrate(0);cabinet.classList.add('cold');cabinet.classList.remove('shake');$('flash').classList.remove('fire');
    $('feedback-art').src=sprite('miss');$('feedback-art').alt=result.timeout?'時間切れ':'不正解';
    renderGain(result.penalty,2,true);
    if(game.mode==='assemble'){$('assembled-answer').textContent=game.question.assemblyText;$('assembled-answer').classList.add('revealed-answer');}
    if(game.mode==='kana'){$('kana-answer').value=game.question.kanaAnswers[0];$('kana-answer').classList.add('revealed-answer');}
  }
  renderHud();renderTime();if(result.correct)animate($('combo'),'bump');
  const advance=()=>{
    if(version!==runVersion||!running)return;
    if(!voiceFinished){schedule(60,advance);return;}
    $('feedback').hidden=true;
    if(result.ended||game.over){finish({completed:true,celebrate:false});return;}
    if(result.entered) {
      renderHud();cutin('rush-0',1100,()=>{game.phase='transition';nextQuestion();},'red');
    } else if(result.continued!==null) {
      if(result.continued) cutin(`rush-${game.round-1}`,1150,()=>{game.phase='transition';nextQuestion();},['','red','blue','silver','gold','rainbow'][game.round]);
      else cutin('rush-end',700,()=>{game.phase='transition';nextQuestion();},'',true);
    } else {game.phase='transition';nextQuestion();}
  };schedule(result.correct?620:1100,advance);
}
async function start({activity='main',mode=selectedMode,stageId=selectedStage}={}) {
  if(running)return;
  const progress=getProgress(profile);if(['stage','exam'].includes(activity)&&stageId>progress.unlockedCount)return;
  if(activity==='endless'&&!['assemble','kana'].includes(mode))mode=endlessMode;
  lastRun={activity,mode,stageId};lastDestination=activity==='main'?'home':activity==='endless'?'endless':'stages';
  running=true;runVersion++;const version=runVersion;speech.stop();recorder.cancel();$('practice-audio').pause();
  await audio.unlock();await speech.refresh();
  if(version!==runVersion||!running)return;
  closeModals();task=null;game.start(mode,{activity,stageId,level:progress.clearedCount});fx.clear();cabinet.classList.remove('cold');cabinet.dataset.round='0';
  screen('play');$('feedback').hidden=true;renderHud();renderTime();audio.setEnergy(0,0);
  const begin=()=>{audio.start('combat');if(activity==='endless'){game.phase='transition';nextQuestion();}else cutin('ready',550,()=>cutin('go',380,()=>{game.phase='transition';nextQuestion();},'',true),'',true);};
  if(document.hidden){schedule(0,begin);pause();}else begin();
  lastFrame=performance.now();
}
function finish({completed=game.over||game.remaining<=0,destination='results',celebrate=true}={}) {
  if(!running)return;running=false;runVersion++;speech.stop();game.phase='finished';task=null;audio.stop();vibrate(0);fx.energy=0;$('kana-answer').blur();
  $('feedback').hidden=true;$('cutin').hidden=true;cabinet.classList.remove('cinematic');closeModals();
  const record=createRecord(game,{completed}),context={activity:record.activity,stageId:record.stageId,level:record.level};
  const previousBest=selectModeProfile(profile,record.mode,context).best,previousClears=getProgress(profile).clearedCount;
  profile=appendRecord(profile,record);const saved=saveProfile(storage,profile),unlocked=getProgress(profile).clearedCount>previousClears;
  if(saved)unsavedRecords.clear();else unsavedRecords.add(record.id);
  updateBest();showResult(record,{newBest:metric(record)>previousBest,unsaved:!saved,unlocked});
  if(destination==='home')returnToDestination();else if(celebrate&&!unlocked){audio.fanfare(3);fx.burst(196,250,4);}
  return record;
}
function returnToDestination(){if(lastDestination==='stages')showStages();else if(lastDestination==='endless')showEndless();else goHome();}
function pause() {
  if(!running||game.phase==='paused')return;flushClock();if(!running)return;
  if(game.pause()) {
    speech.stop();audio.stop();$('kana-answer').blur();vibrate(0);const endless=game.activity==='endless';
    $('pause-score').previousElementSibling.textContent=endless?'連続正解':'SCORE';$('pause-score').textContent=fmt(endless?game.correct:game.score);
    $('pause-time').previousElementSibling.textContent=endless?'レベル':'残り時間';$('pause-time').textContent=endless?`Lv.${game.level}`:game.remaining.toFixed(1);
    $('pause-panel').hidden=false;cabinet.classList.add('modal-open');$('resume').focus();
  }
}
function resume() {
  if(game.phase!=='paused')return;audio.unlock();game.resume();$('pause-panel').hidden=true;cabinet.classList.remove('modal-open');lastFrame=performance.now();audio.start('combat');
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
  $('vocabulary-more').hidden=list.length<=visibleWords;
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
  if(!list.length){const empty=document.createElement('div');empty.className='history-empty';empty.textContent='';$('vocabulary-list').append(empty);}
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
  $('practice-duration').hidden=state!=='recording';$('practice-duration').textContent='';
  if(state!=='ready'){$('practice-audio').pause();$('practice-audio').hidden=true;}
  if(state==='idle')$('practice-audio').removeAttribute('src');
  if(url){$('practice-audio').src=url;$('practice-audio').hidden=false;}
}
async function toggleRecording() {
  if(recorder.state==='recording'){recorder.stop();return;}
  speech.stop();audio.stop();$('practice-audio').pause();recordStarted=performance.now();
  try{if(await recorder.start())recordStarted=performance.now();}
  catch(error){toast(error.name==='NotAllowedError'?'マイクを許可してください':'録音できません');}
}
function review() {
  const unique=activeRecord?.mistakes || [];
  $('review-list').replaceChildren(...unique.map(m=>{
    const row=document.createElement('article');row.className='review-item';const top=document.createElement('div');
    const word=document.createElement('b');word.textContent=m.hanzi||m.word;word.lang='zh-CN';const meaning=document.createElement('span');meaning.textContent=m.meanings?.join(' / ')||m.meaning;
    const example=document.createElement('p');example.textContent=m.pinyin||'';const listen=document.createElement('button');listen.className='review-listen';listen.textContent='▶';listen.setAttribute('aria-label',`${m.hanzi||m.word}を聴く`);listen.addEventListener('click',()=>speakWord(m.hanzi||m.word,{manual:true,pinyin:m.pinyin}));top.append(word,meaning,listen);row.append(top,example);return row;
  }));
  if(!unique.length){const el=document.createElement('div');el.className='review-empty';el.textContent='✓';el.setAttribute('aria-label','ミスなし');$('review-list').append(el);}
  openModal('review-panel');
}
$('start').addEventListener('click',()=>start());
$('replay').addEventListener('click',()=>start({activity:activeRecord?.activity||'main',mode:activeRecord?.mode==='mixed'?selectedMode:activeRecord?.mode||selectedMode,stageId:activeRecord?.stageId||selectedStage}));
$('stage-start').addEventListener('click',()=>start({activity:'stage'}));$('exam-start').addEventListener('click',()=>start({activity:'exam'}));
$('endless-start').addEventListener('click',()=>start({activity:'endless',mode:endlessMode}));
$('next-stage').addEventListener('click',()=>{selectedStage=Math.min(20,activeRecord.stageId+1);showStages();});
$('record-scope').addEventListener('change',()=>{if(recordActivity==='endless')recordLevel=Number($('record-scope').value);else selectedStage=Number($('record-scope').value);showRecords();});
document.querySelectorAll('[data-nav]').forEach(button=>button.addEventListener('click',()=>{if(running)return;({home:goHome,stages:showStages,endless:showEndless,records:showRecords})[button.dataset.nav]();}));
document.querySelectorAll('[data-endless-mode]').forEach(button=>button.addEventListener('click',()=>{endlessMode=button.dataset.endlessMode;showEndless();}));
document.querySelectorAll('#mode-picker [data-mode]').forEach(button=>button.addEventListener('click',()=>chooseMode(button.dataset.mode)));
chooseMode(selectedMode);
document.addEventListener('pointerdown',event=>{
  if(pinyinActive)return;
  if(!running){audio.unlock().then(()=>{menuMusic();if(event.target.closest('button')&&!running&&!document.hidden&&cabinet.dataset.screen!=='practice'&&!['requesting','recording','processing'].includes(recorder.state))audio.ui('select');});}
},{capture:true});
$('vocabulary-open').addEventListener('click',showVocabulary);$('vocabulary-home').addEventListener('click',goHome);
$('vocabulary-search').addEventListener('input',()=>{visibleWords=50;renderVocabulary();});$('vocabulary-more').addEventListener('click',()=>{visibleWords+=50;renderVocabulary();});
$('practice-open').addEventListener('click',()=>openPractice());$('practice-home').addEventListener('click',goHome);$('practice-next').addEventListener('click',()=>openPractice());
$('practice-listen').addEventListener('click',()=>{if(['requesting','recording','processing'].includes(recorder.state))return;$('practice-audio').pause();speakWord(practiceWord?.hanzi,{manual:true});});
$('practice-slow').addEventListener('click',()=>{if(['requesting','recording','processing'].includes(recorder.state))return;$('practice-audio').pause();speakWord(practiceWord?.hanzi,{manual:true,slow:true});});
$('practice-record').addEventListener('click',toggleRecording);$('practice-audio').addEventListener('play',()=>speech.stop());
$('word-speak').addEventListener('click',()=>speakWord(game.question?.hanzi,{manual:true}));
$('tile-back').addEventListener('click',()=>{if(game.phase!=='answering')return;$('assembled-answer').textContent=[...$('assembled-answer').textContent].slice(0,-1).join('');$('assemble-submit').disabled=!$('assembled-answer').textContent;});
$('tile-clear').addEventListener('click',()=>{if(game.phase!=='answering')return;$('assembled-answer').textContent='';$('assembled-answer').classList.remove('revealed-answer');$('assemble-submit').disabled=true;});
$('assemble-submit').addEventListener('click',()=>select($('assembled-answer').textContent,$('assemble-submit')));
$('kana-answer').addEventListener('input',()=>{$('kana-submit').disabled=!$('kana-answer').value.trim();});
$('kana-answer').addEventListener('focus',resize);$('kana-answer').addEventListener('blur',()=>requestAnimationFrame(resize));
$('kana-panel').addEventListener('submit',event=>{event.preventDefault();if($('kana-answer').value.trim())select($('kana-answer').value,$('kana-submit'));});
speech.init();
$('pause').addEventListener('click',pause);$('resume').addEventListener('click',resume);
$('quit').addEventListener('click',()=>finish({completed:false}));$('review-open').addEventListener('click',review);
$('home-open').addEventListener('click',()=>{lastDestination=activeRecord?.activity==='endless'?'endless':['stage','exam'].includes(activeRecord?.activity)?'stages':'home';returnToDestination();});$('records-home').addEventListener('click',goHome);
$('result-records').addEventListener('click',()=>{recordActivity=activeRecord?.activity||'main';selectedStage=activeRecord?.stageId||selectedStage;if(activeRecord?.activity==='endless'){endlessMode=activeRecord.mode;recordLevel=activeRecord.level;}else if(MODES[activeRecord?.mode])selectedMode=activeRecord.mode;showRecords();});
$('last-result').addEventListener('click',()=>showResult(modeProfile().history[0]));$('records-play').addEventListener('click',()=>start({activity:recordActivity,mode:recordActivity==='endless'?endlessMode:selectedMode}));
$('pause-home').addEventListener('click',()=>finish({completed:false,destination:'home',celebrate:false}));
$('restart').addEventListener('click',()=>{const previous={...lastRun};finish({completed:false,celebrate:false});start(previous);});
document.querySelectorAll('.settings-open').forEach(b=>b.addEventListener('click',()=>openModal('settings-panel')));
document.querySelectorAll('.close-modal').forEach(b=>b.addEventListener('click',closeModals));
for(const [id,key] of [['sound','sound'],['setting-sound','sound'],['setting-voice','voice'],['setting-effects','effects'],['setting-haptics','haptics']]) $(id).addEventListener('click',()=>{preferences[key]=!preferences[key];applyPreferences();if(key==='sound'&&preferences.sound)audio.unlock().then(menuMusic);if(key==='voice'&&!preferences.voice)speech.stop();});
document.addEventListener('visibilitychange',()=>{if(pinyinActive){if(document.hidden)pinyinApp.background();else pinyinApp.foreground();return;}if(document.hidden){speech.stop();recorder.cancel();$('practice-audio').pause();pause();audio.stop();}else menuMusic();});
window.addEventListener('pagehide',()=>{if(pinyinActive){pinyinApp.background();return;}speech.stop();recorder.cancel();$('practice-audio').pause();pause();audio.stop();});
document.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(pinyinActive){if(e.key==='Escape'){e.preventDefault();pinyinApp.escape();}return;}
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
  pinyinApp?.update(dt);
  if(game.phase!=='paused') {
    if(task) {task.left-=dt;if(task.left<=0){const fn=task.fn;task=null;fn();}}
    else if(game.phase==='answering'){const result=game.tick(dt);if(result)handleTick(result);}
    fx.protectText=['answering','announcing'].includes(game.phase);fx.update(Math.min(dt,.05));sprites.update(Math.min(dt,.05));
  }
  if(running)renderTime();if(recorder.state==='recording')$('practice-duration').textContent=Math.min(8,(performance.now()-recordStarted)/1000).toFixed(1);audio.update();requestAnimationFrame(frame);
}
function switchEdition() {
  if(running)return;
  if(pinyinActive){pinyinApp.close();pinyinActive=false;applyPreferences();goHome();}
  else {
    clearScene();audio.stop();pinyinActive=true;
    for(const name of ['home','stages','endless','play','results','records','vocabulary','practice'])$(name).hidden=true;
    $('main-nav').hidden=true;cabinet.dataset.screen='pinyin';fx.protected=[];
    pinyinApp.open();
  }
  $('edition-switch').setAttribute('aria-checked',String(pinyinActive));
  try{localStorage.setItem('zh-rush-edition',pinyinActive?'pinyin':'words');}catch{}
}
pinyinApp=createPinyinApp({cabinet,audio,fx,sprites,platform,onExit:switchEdition});
$('edition-switch').addEventListener('click',switchEdition);
screen('home');
try{if(localStorage.getItem('zh-rush-edition')==='pinyin')switchEdition();}catch{}
requestAnimationFrame(frame);
if(!platform.isNative && 'serviceWorker' in navigator && location.hostname!=='localhost' && location.hostname!=='127.0.0.1') navigator.serviceWorker.register('./sw.js').catch(()=>{});
// Explicit development harness, never included as a normal production control.
if(['localhost','127.0.0.1'].includes(location.hostname)&&new URLSearchParams(location.search).has('qa')) {
  window.__qa={game,finish,nextQuestion,audio,fx,sprites,preferences,pause,resume,profile:()=>profile,
    getState:()=>({phase:game.phase,score:game.score,combo:game.combo,remaining:game.remaining,questionLeft:game.questionLeft,round:game.round,special:game.special,answer:game.question?.meaning,questionNumber:game.questionNumber}),
    force:({round=0,combo=0,special=null,remaining=100}={})=>{task=null;$('cutin').hidden=true;$('feedback').hidden=true;running=true;game.round=round;game.combo=combo;game.remaining=remaining;game.roundHits=[];cabinet.classList.remove('cold','cinematic');nextQuestion();task=null;$('cutin').hidden=true;cabinet.classList.remove('cinematic');game.special=special;game.phase='answering';speech.stop();document.querySelectorAll('.choice,.hanzi-tile').forEach(button=>button.disabled=false);$('kana-answer').disabled=false;lastFrame=performance.now();renderHud();renderTime();audio.setEnergy(combo,round);fx.energy=round*.3+combo*.05;},
    cutin:(tier='rainbow',variant=null)=>{game.special=tier;cutin(tier,1800,()=>game.openQuestion(),tier,false,variant);},
  };
}
