import {PINYIN_LINKED_WORDS,getPinyinStageWords,PinyinWordSession} from './pinyin-words.js';
import {formatPinyin} from './pinyin-core.js';
import {PinyinAudio,setPinyinAudioFocus} from './pinyin-audio.js';
import {loadPinyinWordProfile,savePinyinWordProfile,recordPinyinWordQuiz,getPinyinWordBest} from './pinyin-word-records.js';
import {pinyinReadingHint} from './pinyin-reading-view.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ICON={book:'<path d="M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3zM12 6v16"/>',sound:'<path d="M3 9h4l5-4v14l-5-4H3zm13-2q7 5 0 10m-2-7q3 2 0 4"/>',back:'<path d="m14 5-7 7 7 7"/>',next:'<path d="m9 5 7 7-7 7"/>',pause:'<path d="M8 5v14m8-14v14"/>',play:'<path d="m9 5 10 7-10 7z"/>',check:'<path d="m4 12 5 5L20 6"/>',ear:'<path d="M7 9a6 6 0 0 1 12 0c0 4-4 5-4 8a4 4 0 0 1-8 0M10 9a3 3 0 0 1 6 0c0 2-2 3-3 4"/>',repeat:'<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>'};
const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[name]||ICON.book}</svg>`;
const curves=['','M4 10H28','M4 17 28 4','M4 7 13 20 28 5','M4 4 28 18','M13 12h6'];
const tone=t=>`<svg viewBox="0 0 32 24" aria-hidden="true"><path d="${curves[t]}"/></svg><small>${t===5?'軽':t}</small>`;
const byId=new Map(PINYIN_LINKED_WORDS.map(word=>[word.id,word]));
const catalogue=Object.fromEntries(PINYIN_LINKED_WORDS.map(word=>[word.audioId,word.audio]));

export function createPinyinWordApp({root,storage,audio,fx,platform,onHeading,onExit,notice}) {
  const panel=document.createElement('div');panel.id='py-words';panel.className='py-view pw-root';panel.hidden=true;
  panel.innerHTML=`
  <section id="pw-overview" class="pw-panel">
    <div class="pw-scope" aria-label="単語の範囲"><button data-pw-scope="new" aria-pressed="true">今回 <b id="pw-new-count"></b></button><button data-pw-scope="all" aria-pressed="false">ここまで <b id="pw-all-count"></b></button></div>
    <div class="pw-list-heading"><strong id="pw-count"></strong><button id="pw-study-all" class="py-text">学習 ${icon('book')}</button></div>
    <div id="pw-list" class="py-scroll"></div>
    <div class="pw-quiz-actions"><button id="pw-start-reading" class="py-button pw-reading">${icon('book')}<span>読む <small id="pw-reading-count"></small></span></button><button id="pw-start-listening" class="py-button pw-listening">${icon('ear')}<span>聴く <small id="pw-listening-count"></small></span></button></div><div id="pw-best" class="pw-best"></div>
  </section>
  <section id="pw-study" class="pw-panel" hidden>
    <div class="pw-study-top"><span id="pw-study-count"></span><div class="py-lesson-tools"><button type="button" data-reading-toggle aria-pressed="true" aria-label="カナの読み補助を切り替え">カナ</button><button id="pw-study-quiz" class="py-text">クイズ ${icon('play')}</button></div></div>
    <article class="pw-word-card"><div class="pw-card-body"><strong id="pw-study-hanzi" lang="zh-CN"></strong><p id="pw-study-meaning"></p><div id="pw-study-pinyin" class="pw-pinyin"></div><div id="pw-study-surface" class="pw-surface" hidden></div><div id="pw-study-reading"></div></div><button id="pw-study-play" class="pw-audio" aria-label="単語のお手本を聴く">${icon('sound')}</button></article>
    <div id="pw-syllable-links" class="pw-syllable-links" aria-label="習った音との対応"></div>
    <div class="pw-study-bottom"><button id="pw-study-prev" class="py-icon" aria-label="前の単語">${icon('back')}</button><button id="pw-study-next" class="py-button py-primary">次の単語 ${icon('next')}</button></div>
  </section>
  <section id="pw-quiz" class="pw-panel" hidden>
    <div class="pw-quiz-heading"><span id="pw-kind"></span><b id="pw-tally"></b><button id="pw-pause" class="py-icon" aria-label="単語クイズを一時停止">${icon('pause')}</button></div>
    <div class="pw-timer"><i id="pw-time-fill"></i><b id="pw-time"></b></div>
    <div id="pw-question" class="pw-question"><div id="pw-reading-cue"><strong id="pw-question-hanzi" lang="zh-CN"></strong><span id="pw-question-meaning"></span></div><button id="pw-listen" class="pw-listen" aria-label="単語クイズの音声を聴く" hidden>${icon('sound')}<span class="py-sound-bars"><i></i><i></i><i></i><i></i><i></i></span></button><button id="pw-hint" class="py-hint" aria-label="単語の読みを音声で確認する">${icon('sound')}</button><div id="pw-audio-error" class="pw-audio-error" hidden><span>音声を再生できません</span><button id="pw-retry" class="py-text">再試行</button></div></div>
    <div id="pw-input">
      <div id="pw-slots" class="pw-slots" aria-label="音節ごとの回答"></div>
      <div class="pw-edit-row"><span id="pw-slot-label"></span><button id="pw-erase" class="py-text" aria-label="単語の回答を1文字消す">⌫</button></div>
      <div id="pw-tones" class="py-tone-keys">${[1,2,3,4,5].map(t=>`<button type="button" class="py-tone" data-pw-tone="${t}" aria-label="単語の${t===5?'軽声':`${t}声`}" aria-pressed="false">${tone(t)}</button>`).join('')}</div>
      <div id="pw-keys" class="py-keys" aria-label="単語のピンインキーボード">${['qwertyuiop','asdfghjkl','zxcvbnmü'].map(line=>`<div>${[...line].map(letter=>`<button type="button" data-pw-key="${letter}" aria-label="単語の${letter}">${letter}</button>`).join('')}</div>`).join('')}</div>
      <button id="pw-submit" class="py-button py-primary" disabled>決定 ${icon('check')}</button>
    </div>
    <div id="pw-choices" class="pw-choices" hidden aria-label="日本語の選択肢"></div>
    <div id="pw-feedback" class="pw-feedback" hidden><div class="pw-feedback-body"><div id="pw-feedback-icon"></div><strong id="pw-feedback-hanzi" lang="zh-CN"></strong><span id="pw-feedback-meaning"></span><div id="pw-feedback-pinyin" class="pw-pinyin"></div><div id="pw-feedback-surface" class="pw-surface" hidden></div><div id="pw-feedback-reading"></div><b id="pw-feedback-status"></b><button id="pw-feedback-replay" class="py-icon" aria-label="答えの単語音声をもう一度聴く">${icon('sound')}</button></div><button id="pw-next" class="py-button py-primary">次へ ${icon('next')}</button></div>
  </section>
  <section id="pw-result" class="pw-panel" hidden><div class="pw-result-symbol">${icon('check')}</div><h3 id="pw-result-title">単語クイズ</h3><strong id="pw-result-score"></strong><span id="pw-result-mode"></span><div id="pw-mistakes" class="py-scroll"></div><button id="pw-again" class="py-button py-primary">もう一度 ${icon('play')}</button><button id="pw-result-home" class="py-button py-secondary">単語一覧へ</button></section>
  <div id="pw-overlay" class="pw-overlay" role="dialog" aria-modal="true" aria-labelledby="pw-pause-title" hidden><div class="py-dialog"><h3 id="pw-pause-title">PAUSE</h3><div id="pw-pause-count"></div><button id="pw-resume" class="py-button py-primary">つづける ${icon('play')}</button><button id="pw-stop" class="py-button py-secondary">単語一覧へ</button></div></div>`;
  root.append(panel);const $=id=>panel.querySelector(`#${id}`);
  let active=false,stage=1,scope='new',screen='overview',words=[],studyWords=[],studyIndex=0,visibleCount=50,session=null;
  let answers=[],slot=0,epoch=0,request=0,clock=performance.now(),ready=false,resultSaved=false,profile=loadPinyinWordProfile(storage);
  const player=new PinyinAudio({catalog:catalogue,getContext:()=>audio.ctx,onActivity:value=>{panel.classList.toggle('py-speaking',value);setPinyinAudioFocus(audio,value);}});
  function stopVoice(){epoch++;request++;player.stop();}
  async function play(id){const e=epoch,r=++request;try{await audio.unlock();}catch{return {ok:false,reason:'audio-unavailable'};}if(!active||epoch!==e||request!==r)return {ok:false,reason:'cancelled'};return player.play(id);}
  function store(){if(!savePinyinWordProfile(storage,profile))notice('単語の記録を保存できません');}
  function show(name){screen=name;panel.dataset.screen=name;panel.querySelectorAll('.pw-panel').forEach(el=>el.hidden=el.id!==`pw-${name}`);$('pw-overlay').hidden=true;onHeading(name==='quiz'?'単語クイズ':name==='study'?'単語の学習':name==='result'?'リザルト':'単語',stage);if(name==='study')audio.stop();else if(name!=='quiz')audio.start('stage');}
  function segmentHtml(word,segments=word.dictionarySegments,{chars=false}={}){return segments.map((part,i)=>`<span class="${part.stageId===stage||word.stageId===stage&&word.surfaceSegments[i]?.tone!==part.tone?'pw-current':''}">${chars?`<small lang="zh-CN">${esc(part.hanzi||'')}</small>`:''}<b lang="zh-Latn">${esc(part.pinyin)}</b></span>`).join('');}
  function surfaceRow(id,word){const el=$(id);el.hidden=word.surfacePinyin===word.dictionaryPinyin;el.innerHTML=el.hidden?'':`<span>連読</span><b lang="zh-Latn">${esc(word.surfacePinyin)}</b>`;}
  function overview(){stopVoice();session=null;words=getPinyinStageWords(stage,{cumulative:scope==='all'});show('overview');
    $('pw-new-count').textContent=getPinyinStageWords(stage).length;$('pw-all-count').textContent=getPinyinStageWords(stage,{cumulative:true}).length;
    panel.querySelectorAll('[data-pw-scope]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pwScope===scope)));
    $('pw-count').textContent=`${words.length}語`;
    renderList();
    const count=Math.min(10,words.length);$('pw-reading-count').textContent=$('pw-listening-count').textContent=`${count}問`;
    $('pw-start-reading').disabled=$('pw-start-listening').disabled=$('pw-study-all').disabled=!count;
    const r=getPinyinWordBest(profile,{stageId:stage,mode:'reading',scope}),l=getPinyinWordBest(profile,{stageId:stage,mode:'listening',scope});
    $('pw-best').innerHTML=[r?`<span>${icon('book')} ${r.unassisted}/${r.total}</span>`:'',l?`<span>${icon('ear')} ${l.unassisted}/${l.total}</span>`:''].join('');
  }
  function renderList(){const position=$('pw-list').scrollTop;$('pw-list').innerHTML=words.slice(0,visibleCount).map(word=>`<button class="pw-word-row" data-pw-word="${esc(word.id)}"><div><strong lang="zh-CN">${esc(word.hanzi)}</strong><span>${esc(word.meanings[0])}</span></div><div class="pw-row-pinyin">${segmentHtml(word)}</div>${pinyinReadingHint(word.surfaceSegments,{word:true,compact:true})}${icon('next')}</button>`).join('')+(words.length>visibleCount?'<button type="button" class="py-button py-secondary" data-pw-more>もっと見る</button>':'')||'<div class="py-empty">—</div>';$('pw-list').scrollTop=position;}
  function study(index=0,list=words){stopVoice();session=null;studyWords=list;studyIndex=index;show('study');renderStudy();}
  function renderStudy(){stopVoice();const word=studyWords[studyIndex];if(!word)return overview();
    panel.querySelector('.pw-card-body').dataset.long=String(word.dictionarySegments.length>=4);
    $('pw-study-count').textContent=`${studyIndex+1} / ${studyWords.length}`;$('pw-study-hanzi').textContent=word.hanzi;$('pw-study-hanzi').classList.toggle('long',word.hanzi.length>5);
    $('pw-study-meaning').textContent=word.meanings.join('／');$('pw-study-pinyin').innerHTML=(word.surfacePinyin!==word.dictionaryPinyin?'<small class="pw-reading-label">基本</small>':'')+segmentHtml(word);surfaceRow('pw-study-surface',word);
    $('pw-study-reading').innerHTML=pinyinReadingHint(word.surfaceSegments,{word:true});
    $('pw-syllable-links').innerHTML=segmentHtml(word,word.dictionarySegments,{chars:true});$('pw-study-prev').disabled=studyIndex===0;
    $('pw-study-next').innerHTML=studyIndex===studyWords.length-1?`読むクイズ ${icon('play')}`:`次の単語 ${icon('next')}`;
  }
  async function studyAudio(){const word=studyWords[studyIndex],version=epoch;if(!word)return;const result=await play(word.audioId);if(version===epoch&&!result.ok&&result.reason!=='cancelled')notice('音声を再生できません');}
  function start(mode='reading'){
    stopVoice();audio.stop();const pool=getPinyinStageWords(stage,{cumulative:scope==='all'});if(!pool.length)return overview();
    try{session=new PinyinWordSession({words:pool,mode,count:Math.min(10,pool.length),distractorWords:getPinyinStageWords(stage,{cumulative:true})});}catch{notice('クイズを開始できません');return;}
    resultSaved=false;show('quiz');const current=session;audio.unlock().then(()=>{if(active&&screen==='quiz'&&session===current&&session.phase!=='paused')audio.start('combat');}).catch(()=>{});next();
  }
  function next(){if(!session)return;stopVoice();$('pw-feedback').hidden=true;$('pw-audio-error').hidden=true;ready=false;
    if(session.complete||session.over)return finish();const q=session.nextQuestion();if(!q)return finish();
    const reading=q.kind==='typing';panel.dataset.kind=q.kind;panel.classList.remove('pw-correct','pw-wrong');
    $('pw-kind').innerHTML=`${icon(reading?'book':'ear')} ${reading?'読む':'聴く'}`;$('pw-reading-cue').hidden=!reading;$('pw-listen').hidden=reading;$('pw-hint').hidden=!reading;
    $('pw-question-hanzi').textContent=q.prompt?.hanzi||'';$('pw-question-hanzi').classList.toggle('long',(q.prompt?.hanzi||'').length>5);$('pw-question-meaning').textContent=q.prompt?.meanings?.[0]||'';
    $('pw-input').hidden=!reading;$('pw-choices').hidden=reading;
    answers=Array.from({length:q.segmentCount},()=>({text:'',tone:null}));slot=0;renderSlots();
    $('pw-choices').innerHTML=(q.choices||[]).map(choice=>`<button data-pw-choice="${esc(choice.id)}">${esc(choice.label)}</button>`).join('');
    clock=performance.now();renderClock();enable();if(audio.ctx?.state==='running'&&!audio.playing)audio.start('combat');
    if(!reading)questionAudio();
  }
  function formatted(value){if(value.text&&value.tone!==null){try{return formatPinyin(value.text,value.tone);}catch{}}return value.text;}
  function renderSlots(){const chars=session?.question?.prompt?.characters||[];$('pw-slots').innerHTML=answers.map((answer,i)=>`<button type="button" data-pw-slot="${i}" aria-label="${i+1}音節目" aria-pressed="${i===slot}"><small lang="zh-CN">${esc(chars[i]||i+1)}</small><b>${esc(formatted(answer))||'＿'}</b></button>`).join('');renderSelection();}
  function renderSelection(){panel.querySelectorAll('[data-pw-slot]').forEach(b=>{const i=Number(b.dataset.pwSlot);b.setAttribute('aria-pressed',String(i===slot));b.querySelector('b').textContent=formatted(answers[i])||'＿';});panel.querySelectorAll('[data-pw-tone]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.pwTone)===answers[slot]?.tone)));$('pw-slot-label').textContent=`${slot+1} / ${answers.length}`;enable();}
  function enable(){const enabled=active&&screen==='quiz'&&session?.phase==='answering'&&$('pw-overlay').hidden;panel.querySelectorAll('[data-pw-key],[data-pw-tone],[data-pw-slot],[data-pw-choice],#pw-erase').forEach(b=>b.disabled=!enabled);$('pw-submit').disabled=!enabled||answers.some(a=>!a.text||a.tone===null);}
  function chooseSlot(i){if(session?.phase!=='answering'||!$('pw-feedback').hidden)return;slot=Math.max(0,Math.min(answers.length-1,i));renderSelection();panel.querySelector(`[data-pw-slot="${slot}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});}
  function key(value){if(!active||screen!=='quiz'||session?.phase!=='answering'||session.question.kind!=='typing'||!$('pw-overlay').hidden)return;flush();if(session.phase!=='answering')return;const answer=answers[slot];
    if(value==='Enter'){if(answers.every(a=>a.text&&a.tone!==null))submit();else if(answer.text&&answer.tone!==null)chooseSlot(slot+1);return;}
    if(value==='ArrowLeft')return chooseSlot(slot-1);if(value==='ArrowRight')return chooseSlot(slot+1);
    if(value==='Backspace'){if(!answer.text&&slot>0){chooseSlot(slot-1);answers[slot].text=answers[slot].text.slice(0,-1);}else answer.text=answer.text.slice(0,-1);}
    else if(/^[0-5]$/.test(value)){answer.tone=Number(value)||5;if(answer.text&&slot<answers.length-1)slot++;}
    else if(/^[a-zü]$/i.test(value)&&answer.text.length<10)answer.text+=value.toLowerCase()==='v'?'ü':value.toLowerCase();
    renderSelection();panel.querySelector(`[data-pw-slot="${slot}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function flush(){const now=performance.now(),delta=(now-clock)/1000;clock=now;if(session?.phase==='answering'){const result=session.tick(delta);if(result)feedback(result);}}
  function submit(choice=null){if(session?.phase!=='answering')return;if(session.question.kind==='typing'&&answers.some(a=>!a.text||a.tone===null))return;flush();if(session.phase!=='answering')return;const result=session.answer(session.question.kind==='typing'?answers.map(a=>({...a})):choice);if(result)feedback(result);}
  async function questionAudio(){if(!session?.question||!['answering','announcing'].includes(session.phase))return;flush();if(!['answering','announcing'].includes(session.phase))return;const current=session,q=current.question,version=++epoch,audioToken=current.beginAudio({hint:q.kind==='typing'});$('pw-audio-error').hidden=true;enable();
    const word=byId.get(q.itemId),result=await play(q.audioId||word.audioId);if(epoch!==version||session!==current||screen!=='quiz')return;
    current.endAudio(audioToken,{success:result.ok});clock=performance.now();if(!result.ok&&result.reason!=='cancelled'){$('pw-audio-error').hidden=false;audio.stop();}enable();}
  async function feedback(result){if(!session)return;ready=false;enable();const word=byId.get(result.itemId);$('pw-feedback').hidden=false;panel.classList.toggle('pw-correct',result.correct);panel.classList.toggle('pw-wrong',!result.correct);
    $('pw-feedback-icon').innerHTML=icon(result.correct?'check':'repeat');$('pw-feedback-hanzi').textContent=word.hanzi;$('pw-feedback-hanzi').classList.toggle('long',word.hanzi.length>5);$('pw-feedback-meaning').textContent=word.meanings.join('／');
    $('pw-feedback-pinyin').innerHTML=(word.dictionaryPinyin!==word.surfacePinyin?'<small class="pw-reading-label">基本</small>':'')+segmentHtml(word);surfaceRow('pw-feedback-surface',word);
    $('pw-feedback-reading').innerHTML=pinyinReadingHint(word.surfaceSegments,{word:true});
    $('pw-feedback-status').textContent=result.timeout?'時間切れ':result.correct?(result.hintUsed?'ヒントあり':'正解'):session.mode==='listening'?'不正解':result.spellingCorrect?'声調':result.toneCorrect?'綴り':'綴り・声調';$('pw-next').disabled=true;
    if(result.correct){audio.correct(Math.min(session.correct,8),null);fx.burst(196,260,2);platform.haptic(12);}else audio.miss();
    const current=session,version=++epoch,resultAudio=await play(result.audioId);if(version!==epoch||session!==current||screen!=='quiz')return;
    if(!resultAudio.ok&&resultAudio.reason!=='cancelled')notice('音声を再生できません');ready=true;$('pw-next').disabled=false;renderClock();
  }
  function renderClock(){if(!session)return;$('pw-tally').textContent=`${Math.min(session.total,session.answered+(session.phase==='feedback'?0:1))} / ${session.total}`;$('pw-time').textContent=Math.max(0,session.questionLeft).toFixed(1);$('pw-time-fill').style.transform=`scaleX(${Math.max(0,session.questionLeft/(session.question?.limit||15))})`;$('pw-time').classList.toggle('urgent',session.questionLeft<3&&session.phase==='answering');}
  function advance(){if(!ready||session?.phase!=='feedback')return;if(session.complete)finish();else next();}
  function saveResult(completed){if(!session||resultSaved||!session.results.length)return;profile=recordPinyinWordQuiz(profile,{stageId:stage,scope,mode:session.mode,answers:session.results,seconds:session.elapsedSeconds,completed:completed||session.complete});resultSaved=true;store();}
  function finish(){if(!session)return;stopVoice();audio.stop();saveResult(true);show('result');panel.querySelector('.pw-result-symbol').innerHTML=icon(session.correct===session.total?'check':'repeat');$('pw-result-score').textContent=`${session.correct} / ${session.total}`;$('pw-result-mode').textContent=session.mode==='reading'?'読む':'聴く';
    const missed=[...new Set(session.results.filter(r=>!r.correct||r.hintUsed).map(r=>r.itemId))];$('pw-mistakes').innerHTML=missed.map(id=>{const word=byId.get(id);return `<button data-pw-review="${esc(id)}"><b lang="zh-CN">${esc(word.hanzi)}</b><span>${esc(word.dictionaryPinyin)}</span>${icon('sound')}</button>`;}).join('');
    if(session.correct===session.total)audio.ui('unlock');}
  function pause(){if(!session||screen!=='quiz'||session.phase==='paused')return;flush();if(!session||session.over)return;session.pause();stopVoice();audio.stop();$('pw-pause-count').textContent=`${session.answered} / ${session.total}`;$('pw-overlay').hidden=false;enable();$('pw-resume').focus();}
  function resume(){if(!session||session.phase!=='paused')return;$('pw-overlay').hidden=true;session.resume();clock=performance.now();const current=session;audio.unlock().then(()=>{if(active&&screen==='quiz'&&session===current&&session.phase!=='paused')audio.start('combat');}).catch(()=>{});if(session.phase==='announcing')questionAudio();else if(session.phase==='feedback'){ready=true;$('pw-next').disabled=false;}enable();}
  function leaveQuiz(){saveResult(false);stopVoice();audio.stop();overview();}
  function back(){if(screen==='quiz')pause();else if(screen==='overview'){stopVoice();onExit();}else overview();}

  panel.addEventListener('pointerdown',()=>{if(!active||document.hidden||!['overview','result'].includes(screen))return;const version=epoch;audio.unlock().then(()=>{if(active&&epoch===version)audio.start('stage');}).catch(()=>{});},{capture:true});
  panel.addEventListener('click',event=>{const b=event.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.pwScope){scope=b.dataset.pwScope;visibleCount=50;overview();}
    if(b.hasAttribute('data-pw-more')){visibleCount+=50;renderList();}
    if(b.dataset.pwWord){const i=words.findIndex(w=>w.id===b.dataset.pwWord);if(i>=0)study(i);}
    if(b.dataset.pwKey)key(b.dataset.pwKey);if(b.dataset.pwTone)key(b.dataset.pwTone);if(b.dataset.pwSlot!==undefined)chooseSlot(Number(b.dataset.pwSlot));if(b.dataset.pwChoice)submit(b.dataset.pwChoice);
    if(b.dataset.pwReview){const word=byId.get(b.dataset.pwReview);if(word)study(0,[word]);}
  });
  $('pw-study-all').onclick=()=>study();$('pw-start-reading').onclick=()=>start('reading');$('pw-start-listening').onclick=()=>start('listening');$('pw-study-quiz').onclick=()=>start('reading');$('pw-study-play').onclick=studyAudio;
  $('pw-study-prev').onclick=()=>{studyIndex--;renderStudy();};$('pw-study-next').onclick=()=>{if(studyIndex===studyWords.length-1)start('reading');else{studyIndex++;renderStudy();}};
  $('pw-listen').onclick=questionAudio;$('pw-hint').onclick=questionAudio;$('pw-retry').onclick=questionAudio;$('pw-submit').onclick=()=>submit();$('pw-erase').onclick=()=>key('Backspace');$('pw-next').onclick=advance;
  $('pw-feedback-replay').onclick=async()=>{if(!session?.results.length||session.phase!=='feedback')return;const word=byId.get(session.results.at(-1).itemId),current=session,version=++epoch;ready=false;$('pw-next').disabled=true;const result=await play(word.audioId);if(version!==epoch||current!==session||screen!=='quiz')return;if(!result.ok&&result.reason!=='cancelled')notice('音声を再生できません');ready=true;$('pw-next').disabled=false;};
  $('pw-pause').onclick=pause;$('pw-resume').onclick=resume;$('pw-stop').onclick=leaveQuiz;$('pw-result-home').onclick=overview;$('pw-again').onclick=()=>start(session?.mode||'reading');
  document.addEventListener('keydown',event=>{if(!active||screen!=='quiz'||event.isComposing||event.metaKey||event.ctrlKey||event.altKey||event.key==='Escape'||event.target.closest?.('[data-sound-hint],[data-reading-toggle]'))return;if(event.key==='Enter'&&!$('pw-overlay').hidden){event.preventDefault();return resume();}if(event.key==='Enter'&&!$('pw-feedback').hidden){event.preventDefault();return advance();}if(session?.question?.kind==='typing'&&(/^[a-zü0-5]$/i.test(event.key)||['Enter','Backspace','ArrowLeft','ArrowRight'].includes(event.key))){event.preventDefault();key(event.key);}});
  return {
    open(stageId,{maxStage=stageId}={}){if(!Number.isInteger(stageId)||stageId<1||stageId>20||stageId>maxStage)return false;active=true;stage=stageId;scope='new';visibleCount=50;panel.hidden=false;overview();return true;},
    close(){if(!active)return;saveResult(false);stopVoice();audio.stop();active=false;session=null;panel.hidden=true;},
    update(){if(active&&screen==='quiz'&&$('pw-overlay').hidden){flush();renderClock();}},
    background(){if(!active)return;if(screen==='quiz')pause();stopVoice();audio.stop();},
    foreground(){if(active&&['overview','result'].includes(screen))audio.start('stage');},
    back,escape(){if(screen==='quiz'&&session?.phase==='paused')resume();else back();},
  };
}
