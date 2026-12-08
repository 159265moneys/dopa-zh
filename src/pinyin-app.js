import * as corpus from './data/pinyin-curriculum.js';
import {PinyinSession,formatPinyin,normalizePinyin} from './pinyin-core.js';
import {loadPinyinProfile,savePinyinProfile,getPinyinProgress,recordPinyinResult,completePinyinTest,savePinyinCheckpoint,getPinyinCheckpoint,getPinyinReviewItems,loadPinyinSettings,savePinyinSettings} from './pinyin-records.js';
import {PinyinAudio,setPinyinAudioFocus} from './pinyin-audio.js';
import {createPinyinWordApp} from './pinyin-word-app.js';
import {getPinyinStageWords} from './pinyin-words.js';
import {pinyinReadingHint,pinyinReadingLegend} from './pinyin-reading-view.js';

const ICONS={back:'<path d="m14 5-7 7 7 7"/>',play:'<path d="m9 5 10 7-10 7z"/>',sound:'<path d="M3 9h4l5-4v14l-5-4H3zm13-2q7 5 0 10m-2-7q3 2 0 4"/>',pause:'<path d="M8 5v14m8-14v14"/>',book:'<path d="M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3zM12 6v16"/>',check:'<path d="m4 12 5 5L20 6"/>',lock:'<path d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z"/>',ear:'<path d="M7 9a6 6 0 0 1 12 0c0 4-4 5-4 8a4 4 0 0 1-8 0M10 9a3 3 0 0 1 6 0c0 2-2 3-3 4"/>',repeat:'<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',flag:'<path d="M5 22V3m0 1c5-5 9 5 15 0v10c-6 5-10-5-15 0"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',bolt:'<path d="m14 2-10 12h7l-1 8L21 9h-8z"/>',next:'<path d="m9 5 7 7-7 7"/>'};
const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]||ICONS.play}</svg>`;
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const STAGES=corpus.PINYIN_STAGES,ITEMS=corpus.PINYIN_ITEMS,SYLLABLES=corpus.PINYIN_SYLLABLES;
const stageId=stage=>Number(stage.id??stage.stageId);
const syllableMap=new Map(SYLLABLES.map(row=>[row.id,row]));
const itemMap=new Map(ITEMS.map(row=>[row.id,row]));
const stageSyllables=id=>{const stage=STAGES.find(s=>stageId(s)===id);return (stage?.syllableIds||stage?.wordIds||[]).map(id=>syllableMap.get(id)).filter(Boolean);};
const stageItems=id=>{const ids=new Set(stageSyllables(id).map(s=>s.id));return ITEMS.filter(item=>ids.has(item.syllableId));};
const toneLine=tone=>['','M4 10H28','M4 17 28 4','M4 7 13 20 28 5','M4 4 28 18','M13 12h6'][tone];
const toneIcon=tone=>`<svg class="py-tone-curve" viewBox="0 0 32 24" aria-hidden="true"><path d="${toneLine(tone)}"/></svg>`;
const toneButton=tone=>`<button type="button" data-py-tone="${tone}" class="py-tone" aria-label="${tone===5?'軽声':`${tone}声`}" aria-pressed="false">${toneIcon(tone)}<span>${tone===5?'軽':tone}</span></button>`;

export function createPinyinApp({cabinet,audio,fx,sprites,platform,onExit}) {
  const qa=['localhost','127.0.0.1'].includes(location.hostname)&&new URLSearchParams(location.search).get('pinyin-qa')==='1';
  const sourceStorage=platform.getStorage(),storage=qa?{getItem:key=>sourceStorage?.getItem(`qa-${key}`)??null,setItem:(key,value)=>sourceStorage?.setItem(`qa-${key}`,value)}:sourceStorage;
  const root=document.createElement('section');root.id='pinyin-root';root.hidden=true;root.setAttribute('aria-label','ピンインモード');
  root.innerHTML=`
    <header class="py-header"><button id="py-back" class="py-icon" aria-label="ピンインのステージへ戻る">${icon('back')}</button><div><span id="py-kicker">PINYIN</span><h2 id="py-title">拼音</h2></div></header>
    <div id="py-home" class="py-view">
      <div class="py-map-heading"><div><span class="py-small">音節</span><strong id="py-total">410</strong></div><div class="py-progress-ring"><b id="py-clears">0</b><span>/ 20</span></div></div>
      <div id="py-stage-grid" class="py-stage-grid" aria-label="ピンインのステージ"></div>
      <div class="py-mascot" aria-hidden="true"><div id="py-guide" class="character cast-panda"></div></div>
      <section class="py-stage-detail"><div class="py-detail-top"><h3 id="py-stage-title">STAGE 01</h3><span id="py-stage-count"></span></div><div id="py-stage-preview" class="py-stage-preview"></div><div id="py-stage-coverage" class="py-mini-progress"><i></i></div>
      <div class="py-actions"><button id="py-study" class="py-action py-study">${icon('book')}<span>学習</span></button><button id="py-practice" class="py-action py-practice">${icon('bolt')}<span>練習</span></button><button id="py-test" class="py-action py-test">${icon('flag')}<span>テスト</span></button><button id="py-stage-words" class="py-action py-words-action">${icon('book')}<span>単語</span></button></div></section>
    </div>
    <div id="py-learn" class="py-view" hidden>
      <div class="py-lesson-bar"><span id="py-lesson-count"></span><div class="py-lesson-tools"><button type="button" data-reading-toggle aria-pressed="true" aria-label="カナの読み補助を切り替え">カナ</button><button id="py-rule-open" class="py-text">音のルール ${icon('book')}</button></div></div>
      <div id="py-learn-dots" class="py-learn-dots"></div>
      <article class="py-sound-card"><div id="py-learn-tone" class="py-sound-tone"></div><div id="py-learn-spelling" class="py-large-spelling" lang="zh-Latn"></div><div class="py-character-line"><strong id="py-learn-hanzi" lang="zh-CN"></strong><span id="py-learn-meaning"></span></div><button id="py-learn-play" class="py-play-audio" aria-label="お手本を再生">${icon('sound')}</button></article>
      <div id="py-learn-reading" class="py-learning-reading"></div>
      <div id="py-learn-tones" class="py-learn-tones"></div>
      <div class="py-learn-bottom"><button id="py-learn-prev" class="py-icon" aria-label="前の音節">${icon('back')}</button><button id="py-learn-next" class="py-button py-primary">次へ ${icon('next')}</button></div>
    </div>
    <div id="py-session" class="py-view" hidden>
      <div class="py-session-status"><div><span id="py-session-label">練習</span><strong id="py-session-score">0</strong></div><div id="py-session-tally"></div><button id="py-pause" class="py-icon" aria-label="ピンインを一時停止">${icon('pause')}</button></div>
      <div class="py-session-track"><i id="py-session-progress"></i></div>
      <div class="py-question-heading"><span id="py-question-kind"></span><b id="py-time">10.0</b></div><div class="py-question-track"><i id="py-time-fill"></i></div>
      <div id="py-question" class="py-question"><div id="py-reading-cue"><strong id="py-question-hanzi" lang="zh-CN"></strong><span id="py-question-meaning"></span></div><button id="py-listen-cue" class="py-listen-cue" aria-label="問題の音声を聴く" hidden>${icon('sound')}<span class="py-sound-bars"><i></i><i></i><i></i><i></i><i></i></span></button><button id="py-hint" class="py-hint" aria-label="お手本をヒントとして聴く">${icon('sound')}</button><div id="py-audio-error" hidden><span>音声を再生できません</span><button id="py-audio-retry" class="py-text">再試行</button></div></div>
      <div id="py-response" class="py-response"><output id="py-answer" aria-live="polite" aria-label="ピンインの回答"></output><button id="py-erase" class="py-erase" aria-label="1文字消す">⌫</button></div>
      <div id="py-tone-keys" class="py-tone-keys">${[1,2,3,4,5].map(toneButton).join('')}</div>
      <div id="py-keys" class="py-keys" aria-label="ピンイン英字キーボード">${['qwertyuiop','asdfghjkl','zxcvbnmü'].map(line=>`<div>${[...line].map(letter=>`<button type="button" data-py-key="${letter}" aria-label="${letter}">${letter}</button>`).join('')}</div>`).join('')}</div>
      <button id="py-submit" class="py-button py-primary" disabled>決定 ${icon('check')}</button>
      <div id="py-feedback" class="py-feedback" hidden><div id="py-feedback-mark"></div><div id="py-feedback-answer"></div><div id="py-feedback-reading"></div><div id="py-feedback-label"></div><button id="py-feedback-replay" class="py-icon" aria-label="ピンインのお手本をもう一度聴く">${icon('sound')}</button><button id="py-feedback-next" class="py-button py-primary">次へ ${icon('next')}</button></div>
    </div>
    <div id="py-finish" class="py-view" hidden><div class="py-result-emblem" id="py-result-emblem">${icon('check')}</div><h3 id="py-result-title">練習終了</h3><div id="py-result-number" class="py-result-number"></div><div id="py-result-metrics" class="py-result-metrics"></div><button id="py-result-words" class="py-button py-primary" hidden>単語で使う ${icon('book')}</button><button id="py-result-next" class="py-button py-primary">もう一度 ${icon('play')}</button><button id="py-result-home" class="py-button py-secondary">ステージへ</button></div>
    <div id="py-library" class="py-view" hidden><div class="py-library-top"><input id="py-search" type="search" placeholder="拼音・漢字" aria-label="ピンインか漢字で検索" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"><button id="py-library-rules" class="py-icon" aria-label="音のルール">${icon('book')}</button></div><div id="py-library-list" class="py-scroll"></div></div>
    <div id="py-review" class="py-view" hidden><div class="py-review-hero">${icon('repeat')}<strong id="py-review-count">0</strong><span>復習</span></div><div id="py-review-list" class="py-scroll"></div><button id="py-review-start" class="py-button py-primary">復習する ${icon('play')}</button></div>
    <div id="py-rules" class="py-view" hidden><div id="py-rules-list" class="py-scroll"></div></div>
    <div id="py-credits" class="py-view" hidden><div id="py-credit-list" class="py-scroll"></div></div>
    <nav id="py-nav" class="py-nav" aria-label="ピンインのメニュー"><button data-py-nav="home" aria-current="page">${icon('flag')}<span>ステージ</span></button><button data-py-nav="review">${icon('repeat')}<span>復習</span><b id="py-review-badge" hidden></b></button><button data-py-nav="library">${icon('book')}<span>音節表</span></button></nav>
    <div id="py-utility" class="py-utility"><button id="py-sound-toggle" aria-label="ピンインのBGM・SEを切り替え">${icon('sound')}</button><button type="button" data-reading-toggle aria-pressed="true" aria-label="カナの読み補助を切り替え">カナ</button><button id="py-credits-open" aria-label="音声素材のクレジット">${icon('info')}</button></div>
    <div id="py-overlay" class="py-overlay" role="dialog" aria-modal="true" aria-labelledby="py-overlay-title" hidden><div class="py-dialog"><div id="py-overlay-icon">${icon('pause')}</div><h3 id="py-overlay-title">PAUSE</h3><div id="py-overlay-progress"></div><button id="py-resume" class="py-button py-primary">つづける ${icon('play')}</button><button id="py-leave" class="py-button py-secondary">ステージへ</button></div></div>
    <div id="py-notice" class="py-notice" role="status" hidden></div>`;
  cabinet.append(root);
  const $=id=>root.querySelector(`#${id}`);
  sprites.mount($('py-guide'),'panda');
  let profile=loadPinyinProfile(storage),settings=loadPinyinSettings(storage),active=false,view='home',selectedStage=1;
  let lesson=[],lessonIndex=0,lessonTone=null,lessonReturn='home',ruleReturn='library',session=null,reviewSession=false;
  let letters='',answerTone=null,token=0,voiceRequest=0,voiceBusy=false,feedbackReady=false,blockStart=0,pausedForBlock=false,lastResult=null,lastClock=performance.now(),noticeTimer=null;
  const player=new PinyinAudio({catalog:corpus.PINYIN_AUDIO_MANIFEST,getContext:()=>audio.ctx,onActivity:value=>{voiceBusy=value;root.classList.toggle('py-speaking',value);setPinyinAudioFocus(audio,value);}});
  const wordApp=createPinyinWordApp({root,storage,audio,fx,platform,notice,onExit:home,onHeading:(title,id)=>{$('py-title').textContent=title;$('py-kicker').textContent=`STAGE ${String(id).padStart(2,'0')}`;$('py-kicker').hidden=false;$('py-back').setAttribute('aria-label','単語から戻る');}});
  const progress=()=>getPinyinProgress(profile,{stageCount:STAGES.length});
  function persist(){if(!savePinyinProfile(storage,profile))notice('記録を保存できません');}
  function notice(text,{kind='status',ms=3000}={}){clearTimeout(noticeTimer);$('py-notice').textContent=text;$('py-notice').dataset.kind=kind;$('py-notice').hidden=false;noticeTimer=setTimeout(()=>$('py-notice').hidden=true,ms);}
  function activitySettings(){audio.setMuted(!settings.sound);$('py-sound-toggle').setAttribute('aria-pressed',String(settings.sound));root.dataset.kana=settings.readingHints?'on':'off';root.querySelectorAll('[data-reading-toggle]').forEach(button=>button.setAttribute('aria-pressed',String(settings.readingHints)));}
  function music(){if(active&&!document.hidden&&!['session','learn','rules','words'].includes(view)&&!voiceBusy)audio.start('stage');}
  function show(name){
    if(name!=='words')wordApp.close();
    const focused=document.activeElement;if(focused?.tagName==='INPUT'&&root.contains(focused)&&focused.closest('.py-view')?.id!==`py-${name}`)focused.blur();
    view=name;root.dataset.view=name;root.querySelectorAll('.py-view').forEach(el=>el.hidden=el.id!==`py-${name}`);
    $('py-nav').hidden=!['home','library','review'].includes(name);$('py-utility').hidden=!['home','library','review'].includes(name);
    $('py-back').hidden=name==='home';$('py-back').setAttribute('aria-label','ピンインのステージへ戻る');$('py-title').textContent=({home:'拼音',learn:'学習',session:session?.activity==='test'?'テスト':reviewSession?'復習':'練習',finish:'リザルト',library:'音節表',review:'復習',rules:'音のルール',credits:'音声素材',words:'単語'})[name]||'拼音';
    $('py-kicker').textContent=['learn','session'].includes(name)?`STAGE ${String(selectedStage).padStart(2,'0')}`:'PINYIN';
    $('py-kicker').hidden=!['learn','session'].includes(name);
    root.querySelectorAll('[data-py-nav]').forEach(button=>{if(button.dataset.pyNav===name)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
    if(['learn','rules'].includes(name))audio.stop();else music();
  }
  function stopVoice(){token++;voiceRequest++;player.stop();voiceBusy=false;}
  async function play(id){const request=++voiceRequest,version=token;try{await audio.unlock();}catch{return {ok:false,reason:'audio-unavailable'};}if(!active||request!==voiceRequest||version!==token)return {ok:false,reason:'cancelled'};activitySettings();return player.play(id);}
  function passedChecks(items){let passed=0,total=0;for(const item of items)for(const direction of item.requiredDirections||['reading','listening']){total++;if(profile.items[item.id]?.[direction]?.successDays?.length)passed++;}return {passed,total};}
  function refreshBadge(){const due=getPinyinReviewItems(profile,unlockedItems()).length;$('py-review-badge').hidden=!due;$('py-review-badge').textContent=due;}
  function unlockedItems(){const ids=new Set(STAGES.slice(0,progress().unlockedCount).flatMap(s=>s.syllableIds));return ITEMS.filter(item=>ids.has(item.syllableId));}
  function home(){
    stopVoice();session=null;$('py-overlay').hidden=true;const p=progress();selectedStage=Math.min(selectedStage,p.unlockedCount);
    $('py-total').textContent=SYLLABLES.length;$('py-clears').textContent=p.clearedCount;
    $('py-stage-grid').innerHTML=STAGES.map(stage=>{const id=stageId(stage),locked=id>p.unlockedCount,cleared=id<=p.clearedCount;return `<button data-py-stage="${id}" ${locked?'disabled':''} aria-label="ステージ${id}${locked?' 未解放':cleared?' 合格済み':''}" aria-pressed="${id===selectedStage}" class="${cleared?'cleared':''}"><strong>${String(id).padStart(2,'0')}</strong>${locked?icon('lock'):cleared?icon('check'):'<span>•</span>'}</button>`;}).join('');
    stageDetail();refreshBadge();show('home');
  }
  function stageDetail(){
    const syllables=stageSyllables(selectedStage),items=stageItems(selectedStage),checkpoint=getPinyinCheckpoint(profile,selectedStage),checks=passedChecks(items);
    $('py-stage-title').textContent=`STAGE ${String(selectedStage).padStart(2,'0')}`;$('py-stage-count').textContent=`${syllables.length}音節 · ${getPinyinStageWords(selectedStage).length}語`;
    $('py-stage-preview').innerHTML=syllables.slice(0,6).map(s=>`<span>${esc(s.base)}</span>`).join('');
    $('py-stage-coverage').querySelector('i').style.width=`${checks.total?checks.passed/checks.total*100:0}%`;
    $('py-test').querySelector('span').textContent=checkpoint&&!checkpoint.complete?'つづき':'テスト';
  }
  function learn(syllables=stageSyllables(selectedStage),index=0,from='home'){
    stopVoice();session=null;lesson=syllables;lessonIndex=index;lessonTone=null;lessonReturn=from;show('learn');renderLesson();
  }
  function lessonItems(){return ITEMS.filter(item=>item.syllableId===lesson[lessonIndex]?.id).sort((a,b)=>a.tone-b.tone);}
  function renderLesson(){
    stopVoice();const syllable=lesson[lessonIndex];if(!syllable)return home();const items=lessonItems();
    let item=items.find(i=>i.tone===lessonTone)||items.find(i=>i.id===syllable.primaryItemId)||items.find(i=>i.hanzi)||items[0];lessonTone=item.tone;
    root.dataset.tone=String(item.tone);$('py-lesson-count').textContent=`${lessonIndex+1} / ${lesson.length}`;
    const groupStart=Math.floor(lessonIndex/5)*5;
    $('py-learn-dots').innerHTML=lesson.slice(groupStart,groupStart+5).map((s,i)=>`<button data-py-lesson="${groupStart+i}" aria-label="${esc(s.base)}の学習" aria-pressed="${lessonIndex===groupStart+i}">${esc(s.base)}</button>`).join('');
    $('py-learn-tone').innerHTML=toneIcon(item.tone);$('py-learn-spelling').textContent=item.pinyin||item.marked;
    $('py-learn-reading').innerHTML=pinyinReadingHint(item.pinyin||item.marked);
    $('py-learn-hanzi').textContent=item.hanzi||'';$('py-learn-meaning').textContent=item.meaning||'';
    $('py-learn-tones').innerHTML=items.map(i=>`<button data-py-study-tone="${i.tone}" aria-pressed="${i.tone===lessonTone}" class="py-study-tone tone-${i.tone}">${toneIcon(i.tone)}<b>${esc(i.pinyin||i.marked)}</b>${i.hanzi?`<span lang="zh-CN">${esc(i.hanzi)}</span>`:'<span>·</span>'}</button>`).join('');
    $('py-learn-prev').disabled=lessonIndex===0;$('py-learn-next').innerHTML=lessonIndex===lesson.length-1?(lessonReturn==='library'?`音節表へ ${icon('book')}`:`単語へ ${icon('book')}`):`次へ ${icon('next')}`;
  }
  async function lessonAudio(){const item=lessonItems().find(i=>i.tone===lessonTone);if(!item)return;const version=token;const result=await play(item.audioId);if(version===token&&!result.ok&&result.reason!=='cancelled')notice('音声を再生できません');}

  // Session orchestration and navigation are kept separate from the old game.
  function checkpoint(){if(session?.activity==='test'){profile=savePinyinCheckpoint(profile,session);persist();}}
  function start(activity='practice',{review=false}={}){
    if(selectedStage>progress().unlockedCount)return;
    stopVoice();audio.stop();reviewSession=review;
    let items=stageItems(selectedStage);
    if(review){const entries=getPinyinReviewItems(profile,unlockedItems());if(!entries.length)return showReview();items=entries.map(({item,directions})=>({...item,requiredDirections:directions,masteryDirections:item.requiredDirections}));}
    const snapshot=activity==='test'?getPinyinCheckpoint(profile,selectedStage):null;
    try{session=new PinyinSession({items,activity,stageId:selectedStage,questionSeconds:settings.questionSeconds,choiceSeconds:settings.choiceSeconds,...(snapshot?{snapshot}:{})});}
    catch{try{session=new PinyinSession({items,activity,stageId:selectedStage,questionSeconds:settings.questionSeconds,choiceSeconds:settings.choiceSeconds});}catch{session=null;notice('テストを開始できません');return;}}
    blockStart=session.answered;$('py-overlay').hidden=true;pausedForBlock=false;show('session');audio.unlock().then(()=>{if(active&&view==='session'&&session&&session.phase!=='paused'){activitySettings();audio.start('combat');}});next();
  }
  function next(){
    if(!session)return;stopVoice();$('py-feedback').hidden=true;$('py-audio-error').hidden=true;
    if(session.complete||session.over)return finish();
    const question=session.nextQuestion();if(!question)return finish();
    letters='';answerTone=null;feedbackReady=false;root.classList.remove('py-hit','py-miss');
    const reading=question.direction==='reading';$('py-question-kind').innerHTML=`${icon(reading?'book':'ear')} ${reading?'読む':'聴く'}`;
    $('py-reading-cue').hidden=!reading;$('py-listen-cue').hidden=reading;$('py-hint').hidden=!reading;
    $('py-question-hanzi').textContent=question.prompt?.hanzi||'';$('py-question-meaning').textContent=question.prompt?.meaning||'';
    $('py-session-label').textContent=session.activity==='test'?'チェック':reviewSession?'復習':'SCORE';
    renderInput();renderClock();lastClock=performance.now();
    if(audio.ctx?.state==='running'&&!audio.playing)audio.start('combat');
    if(!reading)questionAudio();else enableInput();
  }
  function enableInput(){const enabled=session?.phase==='answering'&&active&&view==='session';root.querySelectorAll('[data-py-key],[data-py-tone],#py-erase').forEach(b=>b.disabled=!enabled);$('py-submit').disabled=!enabled||!letters||answerTone===null;}
  function renderInput(){let display=letters;if(letters&&answerTone!==null){try{display=formatPinyin(letters,answerTone);}catch{}}
    $('py-answer').textContent=display;$('py-answer').classList.toggle('empty',!letters);root.querySelectorAll('[data-py-tone]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.pyTone)===answerTone)));enableInput();}
  function key(value){if(session?.phase!=='answering'||view!=='session'||!$('py-overlay').hidden)return;flush();if(session.phase!=='answering')return;
    if(value==='Backspace')letters=letters.slice(0,-1);else if(/^[0-5]$/.test(value))answerTone=Number(value)||5;else if(/^[a-zü]$/i.test(value)&&letters.length<9)letters+=value.toLowerCase()==='v'?'ü':value.toLowerCase();else if(value==='Enter')return submit();
    renderInput();}
  function flush(){const now=performance.now(),elapsed=(now-lastClock)/1000;lastClock=now;if(session?.phase==='answering'){const result=session.tick(elapsed);if(result)handleResult(result);}}
  async function questionAudio(){
    if(!session?.question||!['answering','announcing'].includes(session.phase))return;flush();if(!session||!['answering','announcing'].includes(session.phase))return;
    const current=session,question=current.question,version=++token,reading=question.direction==='reading';
    const audioToken=current.beginAudio({hint:reading});$('py-audio-error').hidden=true;enableInput();
    const item=itemMap.get(question.itemId),result=await play(question.audioId||item.audioId);
    if(version!==token||session!==current||view!=='session')return;
    current.endAudio(audioToken,{success:result.ok});lastClock=performance.now();
    if(!result.ok&&result.reason!=='cancelled'){$('py-audio-error').hidden=false;audio.stop();}enableInput();
  }
  function submit(){if(session?.phase!=='answering'||!letters||answerTone===null)return;flush();if(session.phase!=='answering')return;const result=session.answer({text:letters,tone:answerTone});if(result)handleResult(result);}
  async function handleResult(result){
    if(result.type==='end')return finish();
    profile=recordPinyinResult(profile,result);persist();checkpoint();lastResult=result;feedbackReady=false;
    root.classList.toggle('py-hit',result.correct);root.classList.toggle('py-miss',!result.correct);enableInput();
    $('py-feedback').hidden=false;$('py-feedback-mark').innerHTML=icon(result.correct?'check':'repeat');
    $('py-feedback-answer').textContent=result.expected.pinyin;
    $('py-feedback-reading').innerHTML=pinyinReadingHint(result.expected.pinyin);
    $('py-feedback-label').textContent=result.timeout?'時間切れ':result.correct?(result.hintUsed?'ヒントあり':'正解'):result.spellingCorrect?'声調':result.toneCorrect?'綴り':'綴り・声調';
    $('py-feedback-next').disabled=true;
    audio.setEnergy(session.combo,Math.min(5,Math.floor(session.combo/5)));if(result.correct){audio.correct(Math.min(session.combo,10),null);fx.burst(196,280,Math.min(3,1+session.combo/5));platform.haptic(12);}else audio.miss();
    const current=session,version=++token;const played=await play(result.audioId);
    if(version!==token||session!==current||view!=='session')return;
    if(!played.ok&&played.reason!=='cancelled')notice('音声を再生できません');
    feedbackReady=true;$('py-feedback-next').disabled=false;renderClock();
  }
  function advance(){
    if(!feedbackReady||!session||session.phase!=='feedback')return;
    if(session.complete)return finish();
    if(session.activity==='test'&&session.answered-blockStart>=10){pausedForBlock=true;pause();}else next();
  }
  async function replayFeedback(){if(!lastResult||session?.phase!=='feedback')return;const current=session,version=++token;feedbackReady=false;$('py-feedback-next').disabled=true;const result=await play(lastResult.audioId);if(version!==token||session!==current||view!=='session')return;if(!result.ok&&result.reason!=='cancelled')notice('音声を再生できません');feedbackReady=true;$('py-feedback-next').disabled=false;}
  function renderClock(){if(!session)return;const test=session.activity==='test',c=session.coverage;
    $('py-session-score').textContent=test?`${c.passed} / ${c.total}`:session.score.toLocaleString();
    $('py-session-tally').textContent=test?`${session.answered}問`:`${Math.max(0,session.remaining).toFixed(1)}s`;
    $('py-session-progress').style.width=`${test?c.passed/c.total*100:(100-session.remaining)}%`;
    $('py-time').textContent=Math.max(0,session.questionLeft).toFixed(1);$('py-time-fill').style.transform=`scaleX(${Math.max(0,session.questionLeft/(session.question?.limit||10))})`;
    $('py-time').classList.toggle('urgent',session.questionLeft<3&&session.phase==='answering');
  }
  function pause(){
    if(!session||view!=='session'||session.phase==='paused')return;flush();if(!session||session.over)return;
    session.pause();stopVoice();audio.stop();checkpoint();$('py-overlay-title').textContent=pausedForBlock?'CHECKPOINT':'PAUSE';
    $('py-overlay-icon').innerHTML=icon(pausedForBlock?'check':'pause');const c=session.coverage;$('py-overlay-progress').textContent=session.activity==='test'?`${c.passed} / ${c.total}`:`${session.score} pt`;
    $('py-overlay').hidden=false;enableInput();$('py-resume').focus();
  }
  function resume(){if(!session||session.phase!=='paused')return;$('py-overlay').hidden=true;session.resume();lastClock=performance.now();const current=session;audio.unlock().then(()=>{if(active&&view==='session'&&session===current&&session.phase!=='paused')audio.start('combat');});
    if(pausedForBlock){pausedForBlock=false;blockStart=session.answered;next();}
    else if(session.phase==='announcing')questionAudio();
    else if(session.phase==='feedback'){feedbackReady=true;$('py-feedback-next').disabled=false;}
    enableInput();}
  function finish(){
    if(!session)return;stopVoice();audio.stop();$('py-overlay').hidden=true;const done=session.complete,test=session.activity==='test',c=session.coverage;
    if(test&&done){profile=completePinyinTest(profile,session);persist();}else if(test)checkpoint();
    $('py-result-title').textContent=test?(done?'合格！':'テスト中断'):reviewSession?'復習終了':'練習終了';$('py-result-emblem').innerHTML=icon(test&&done?'flag':'check');
    $('py-result-number').textContent=test?`${c.passed} / ${c.total}`:session.score.toLocaleString();
    $('py-result-metrics').innerHTML=`<div><b>${session.correct}/${session.answered}</b><span>正解</span></div><div><b>${session.maxCombo}</b><span>連続</span></div>`;
    $('py-result-next').innerHTML=test?(done&&selectedStage<20?`次のステージ ${icon('next')}`:done?`ステージへ ${icon('flag')}`:`つづき ${icon('play')}`):`もう一度 ${icon('play')}`;
    const linked=test&&done;$('py-result-words').hidden=!linked;$('py-finish').classList.toggle('has-word-link',linked);$('py-result-next').classList.toggle('py-primary',!linked);$('py-result-next').classList.toggle('py-secondary',linked);$('py-result-next').hidden=linked&&selectedStage===20;
    show('finish');if(done){audio.ui('unlock');fx.burst(196,270,3);}
  }
  function leave(){checkpoint();stopVoice();audio.stop();$('py-overlay').hidden=true;home();}
  function openWords(){if(selectedStage>progress().unlockedCount)return;if(session?.activity==='test'&&!session.complete)checkpoint();stopVoice();audio.stop();session=null;show('words');wordApp.open(selectedStage,{maxStage:progress().unlockedCount});}

  function showLibrary(){stopVoice();session=null;show('library');renderLibrary();}
  function renderLibrary(){const query=$('py-search').value.normalize('NFC').trim().toLowerCase(),plain=s=>s.normalize('NFD').replace(/[\u0300-\u0304\u030c]/g,'').normalize('NFC').replace(/u:|v/g,'ü').replace(/[1-5]$/,'');
    const list=SYLLABLES.filter(s=>!query||plain(s.base).includes(plain(query))||ITEMS.some(i=>i.syllableId===s.id&&(i.hanzi?.includes(query)||i.pinyin?.includes(query))));
    $('py-library-list').innerHTML=list.map(s=>{const first=ITEMS.find(i=>i.id===s.primaryItemId)||ITEMS.find(i=>i.syllableId===s.id&&i.hanzi)||ITEMS.find(i=>i.syllableId===s.id);return `<button class="py-library-item" data-py-syllable="${esc(s.id)}"><b>${esc(s.base)}</b><span lang="zh-CN">${esc(first?.hanzi)}</span><small>${String(s.stageId).padStart(2,'0')}</small>${icon('sound')}${pinyinReadingHint(s.base,{compact:true})}</button>`;}).join('')||'<div class="py-empty">—</div>';
  }
  function showReview(){stopVoice();session=null;const entries=getPinyinReviewItems(profile,unlockedItems());$('py-review-count').textContent=entries.length;$('py-review-start').disabled=!entries.length;
    $('py-review-list').innerHTML=entries.length?entries.slice(0,60).map(({item,directions})=>`<div class="py-review-item"><strong lang="zh-CN">${esc(item.hanzi||item.pinyin)}</strong><span>${esc(item.hanzi?item.pinyin:'')}</span><div>${directions.map(d=>icon(d==='reading'?'book':'ear')).join('')}</div></div>`).join(''):`<div class="py-empty">${icon('check')}</div>`;show('review');}
  function showRules(){ruleReturn=view==='learn'?'learn':'library';stopVoice();session=null;show('rules');const rules=corpus.PINYIN_RULES||[];
    const samples=bases=>bases.map(base=>ITEMS.find(i=>i.base===base&&i.hanzi)).filter(Boolean);
    const basics=[{title:'四声',before:'mā  má  mǎ  mà',after:'1   2   3   4',examples:ITEMS.filter(i=>i.base==='ma').map(i=>({hanzi:i.hanzi,pinyin:i.pinyin,audioId:i.audioId}))},{title:'ü',before:'j  q  x ＋ ü',after:'ju  qu  xu',examples:samples(['ju','qu','xu'])},{title:'綴り',before:'iou  uei  uen',after:'iu  ui  un',examples:samples(['liu','gui','lun'])},{title:'y · w',before:'i  u  ü',after:'yi  wu  yu',examples:samples(['yi','wu','yu'])}];
    const cards=rules.length?rules.map(rule=>rule.id==='tones'&&!rule.examples?.length?{...rule,examples:basics[0].examples}:rule):basics;
    $('py-rules-list').innerHTML=pinyinReadingLegend()+cards.map(rule=>`<article class="py-rule-card"><h3>${esc(rule.title)}</h3>${rule.before?`<div class="py-rule-before">${esc(rule.before)}</div>`:''}${rule.after?`<div class="py-rule-after">${esc(rule.after)}</div>`:''}<div>${(rule.examples||[]).map(e=>`<button class="py-example" data-py-audio="${esc(e.audioId)}"><b lang="zh-CN">${esc(e.hanzi)}</b><span>${esc(e.pinyin)}</span>${icon('sound')}${pinyinReadingHint(e.pinyin,{word:true,compact:true})}</button>`).join('')}</div></article>`).join('');
  }
  function showCredits(){stopVoice();session=null;show('credits');const meta=corpus.PINYIN_CORPUS_META;
    const changes={'wei-gao':'形式変換','chen-wang':'','yue-tan':'一部形式変換','shangkuanlc':'ファイル形式を補正',cedict:'語例・日本語訳を編集',subtlex:'音節ごとに集計',inventory:'音節一覧を編集'};
    $('py-credit-list').innerHTML=(meta.credits||[]).map(c=>{const change=changes[c.id]??(c.id.includes('gao')?'形式変換':c.changes||'');return `<article class="py-credit"><h3>${esc(c.label||c.title||c.id)}</h3><p>${esc(c.author||c.attribution||'')}</p>${c.url?`<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">出典 ↗</a>`:''}${c.licenseUrl?`<a href="${esc(c.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(c.id==='subtlex'?'研究論文':c.license)}</a>`:`<span>${esc(c.license||'')}</span>`}${change?`<p>${esc(change)}</p>`:''}</article>`;}).join('');
  }

  root.addEventListener('pointerdown',()=>{if(!active||document.hidden||!['home','library','review','finish'].includes(view))return;const version=token;audio.unlock().then(()=>{if(active&&version===token){activitySettings();music();}}).catch(()=>{});},{capture:true});
  root.addEventListener('click',event=>{if($('py-notice').dataset.kind==='hint'&&!event.target.closest('[data-sound-hint]')){clearTimeout(noticeTimer);$('py-notice').hidden=true;}},{capture:true});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button||button.disabled)return;
    if(button.hasAttribute('data-sound-hint')){notice(button.dataset.soundDescription,{kind:'hint',ms:6000});return;}
    if(button.hasAttribute('data-reading-toggle')){settings.readingHints=!settings.readingHints;savePinyinSettings(storage,settings);activitySettings();}
    if(button.dataset.pyStage){selectedStage=Number(button.dataset.pyStage);home();audio.ui('select');}
    if(button.dataset.pyNav){({home,review:showReview,library:showLibrary})[button.dataset.pyNav]();audio.ui('select');}
    if(button.dataset.pyLesson!==undefined){lessonIndex=Number(button.dataset.pyLesson);lessonTone=null;renderLesson();}
    if(button.dataset.pyStudyTone){lessonTone=Number(button.dataset.pyStudyTone);renderLesson();lessonAudio();}
    if(button.dataset.pySyllable){const s=syllableMap.get(button.dataset.pySyllable);learn([s],0,'library');$('py-kicker').textContent='PINYIN';$('py-learn-next').innerHTML=`音節表へ ${icon('book')}`;}
    if(button.dataset.pyKey)key(button.dataset.pyKey);
    if(button.dataset.pyTone)key(button.dataset.pyTone);
    if(button.dataset.pyAudio){play(button.dataset.pyAudio).then(result=>{if(!result.ok&&result.reason!=='cancelled')notice('音声を再生できません');});}
  });
  $('py-study').onclick=()=>learn();$('py-practice').onclick=()=>start();$('py-test').onclick=()=>start('test');$('py-stage-words').onclick=openWords;$('py-result-words').onclick=openWords;
  $('py-learn-play').onclick=lessonAudio;$('py-learn-prev').onclick=()=>{lessonIndex--;lessonTone=null;renderLesson();};
  $('py-learn-next').onclick=()=>{if(lessonIndex===lesson.length-1){if(lessonReturn==='library')showLibrary();else openWords();}else{lessonIndex++;lessonTone=null;renderLesson();}};
  $('py-back').onclick=()=>{if(view==='words')wordApp.back();else if(view==='session')pause();else if(view==='rules'&&ruleReturn==='learn'){show('learn');renderLesson();}else if(view==='rules'||view==='learn'&&lessonReturn==='library')showLibrary();else home();};
  $('py-hint').onclick=questionAudio;$('py-listen-cue').onclick=questionAudio;$('py-audio-retry').onclick=questionAudio;
  $('py-erase').onclick=()=>key('Backspace');$('py-submit').onclick=submit;$('py-feedback-next').onclick=advance;$('py-feedback-replay').onclick=replayFeedback;
  $('py-pause').onclick=pause;$('py-resume').onclick=resume;$('py-leave').onclick=leave;
  $('py-result-home').onclick=home;$('py-result-next').onclick=()=>{if(session?.activity==='test'&&session.complete){selectedStage=Math.min(20,selectedStage+1);home();}else start(session?.activity||'practice',{review:reviewSession});};
  $('py-review-start').onclick=()=>start('practice',{review:true});$('py-search').oninput=renderLibrary;
  $('py-rule-open').onclick=showRules;$('py-library-rules').onclick=showRules;$('py-credits-open').onclick=showCredits;
  $('py-sound-toggle').onclick=()=>{settings.sound=!settings.sound;savePinyinSettings(storage,settings);activitySettings();};
  document.addEventListener('keydown',event=>{if(!active||view!=='session'||event.isComposing||event.ctrlKey||event.metaKey||event.altKey||event.target.closest?.('[data-sound-hint],[data-reading-toggle]'))return;if(event.key==='Escape')return;if(event.key==='Enter'&&!$('py-overlay').hidden){event.preventDefault();return resume();}if(event.key==='Enter'&&!$('py-feedback').hidden){event.preventDefault();return advance();}if(/^[a-zü0-5]$/i.test(event.key)||['Backspace','Enter'].includes(event.key)){event.preventDefault();key(event.key);}});
  // Explicit localhost-only controls make UI boundary checks reproducible.
  // QA profiles use their own keys and never replace the learner's records.
  if(qa){
    const tools=document.createElement('div');tools.id='py-qa-tools';tools.style.cssText='position:absolute;z-index:100;left:7px;right:7px;bottom:2px;display:flex;flex-wrap:wrap;gap:4px;font-size:9px';
    for(const [name,kind] of [['QA 最終問題','finish'],['QA 10問境界','checkpoint'],['QA 音声失敗','audio'],['QA 音声復帰','restore'],['QA 単語3','words3'],['QA 単語17','words17'],['QA 単語20','words20']]){
      const button=document.createElement('button');button.textContent=name;button.style.cssText='flex:1;padding:4px;background:#341b48;color:white;border:1px solid #bb88dd;border-radius:3px';
      button.onclick=()=>{
        if(kind.startsWith('words')){selectedStage=Number(kind.slice(5));profile.clearedStages=Array.from({length:selectedStage-1},(_,i)=>i+1);persist();openWords();return;}
        if(kind==='restore'){if(session?.question){session.question.audioId=itemMap.get(session.question.itemId).audioId;questionAudio();}return;}
        stopVoice();selectedStage=1;reviewSession=false;session=new PinyinSession({items:stageItems(1),activity:'test',stageId:1,random:()=>.73});
        if(kind==='finish'){
          const target=session.required.find(task=>task.direction==='reading');
          session.passed=new Set(session.required.filter(task=>task.key!==target.key).map(task=>task.key));
          session.queue=[{...target,eligible:0}];session.answered=session.correct=session.passed.size;session.score=session.correct*100;session.questionNumber=session.answered;
        }else if(kind==='checkpoint'){
          const passed=session.required.slice(0,9);session.passed=new Set(passed.map(t=>t.key));session.queue=session.queue.filter(t=>!session.passed.has(t.key));
          session.answered=session.correct=session.questionNumber=9;session.score=900;
        }
        blockStart=0;pausedForBlock=false;$('py-overlay').hidden=true;show('session');next();
        if(kind==='audio'){stopVoice();session.question.direction='listening';session.question.audioId='qa-missing';session.phase='announcing';$('py-reading-cue').hidden=true;$('py-hint').hidden=true;$('py-listen-cue').hidden=false;$('py-question-kind').innerHTML=`${icon('ear')} 聴く`;questionAudio();}
      };tools.append(button);
    }
    root.append(tools);
  }
  return {
    open(){active=true;root.hidden=false;cabinet.classList.add('pinyin-on');activitySettings();home();},
    close(){checkpoint();wordApp.close();stopVoice();audio.stop();active=false;root.hidden=true;$('py-overlay').hidden=true;cabinet.classList.remove('pinyin-on');session=null;},
    update(){if(!active)return;if(view==='words'){wordApp.update();return;}if(session&&view==='session'&&$('py-overlay').hidden){flush();renderClock();}},
    background(){if(!active)return;if(view==='words'){wordApp.background();return;}if(session&&view==='session')pause();stopVoice();audio.stop();},
    foreground(){if(active){if(view==='words')wordApp.foreground();else music();}},
    escape(){if(!active)return;if(view==='words')wordApp.escape();else if(view==='session'){if(session?.phase==='paused')resume();else pause();}else if(view!=='home')home();else onExit();},
  };
}
