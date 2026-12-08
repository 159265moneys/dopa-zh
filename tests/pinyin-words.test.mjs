import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {PINYIN_LINKED_WORDS as WORDS,PINYIN_LINKED_SENSES,getPinyinStageWords,getPinyinSyllableWords,selectPinyinWordQuizWords,normalizePinyinWord,gradePinyinWord,getPinyinWordDistractors,PinyinWordSession} from '../src/pinyin-words.js';
import {VOCABULARY} from '../src/data/vocabulary.js';
import {PINYIN_SYLLABLES,PINYIN_RULES} from '../src/data/pinyin-curriculum.js';
import {SPEECH_MANIFEST} from '../src/data/speech-manifest.js';

const word=(hanzi,pinyin=null)=>WORDS.find(w=>w.hanzi===hanzi&&(!pinyin||w.dictionaryPinyin===pinyin));
const input=segments=>segments.map(s=>({text:s.base,tone:s.tone}));
const next=session=>{const q=session.nextQuestion();if(session.phase==='announcing')session.endAudio();return q;};
const answerCorrect=session=>session.answer(session.mode==='reading'?input(session.current.dictionarySegments):session.current.id);

test('all source senses survive the bridge and only identical characters plus readings merge',()=>{
  const ids=VOCABULARY.flatMap(w=>w.senses.map(s=>s.id));assert.equal(PINYIN_LINKED_SENSES.length,1007);assert.deepEqual(new Set(PINYIN_LINKED_SENSES.map(w=>w.senseId)),new Set(ids));
  assert.equal(WORDS.length,1002);assert.equal(WORDS.flatMap(w=>w.senseIds).length,1007);
  assert.deepEqual(new Set(word('在').meanings),new Set(['いる','ある','で','に']));assert.equal(word('在').senseIds.length,2);
  assert.equal(WORDS.filter(w=>w.hanzi==='干').length,2);assert.equal(WORDS.filter(w=>w.hanzi==='还').length,2);
  assert.notEqual(word('干','gàn').audio.src,word('干','gān').audio.src);
});
test('word assignment is the first stage containing every syllable and needed pronunciation rule',()=>{
  const stages=new Map(PINYIN_SYLLABLES.map(s=>[s.id,s.stageId])),rules=new Map(PINYIN_RULES.map(r=>[r.id,r.stageId]));
  for(const w of WORDS){assert.equal(w.stageId,Math.max(...w.syllableIds.map(id=>stages.get(id)),...w.ruleIds.map(id=>rules.get(id))));assert.equal(w.audio,SPEECH_MANIFEST[w.speechKey]);}
  assert.equal(word('一直').stageId,3);assert.equal(word('哪儿').stageId,6);assert.equal(word('哪儿').dictionarySegments[0].courseBase,'na');
  assert.equal(word('女儿').dictionarySegments.length,2);assert.ok(word('女儿').dictionarySegments.every(s=>!s.erhua));
});
test('current and cumulative scopes never import future words or silently fill short stages',()=>{
  assert.equal(getPinyinStageWords(1).length,27);assert.equal(getPinyinStageWords(20).length,1);assert.equal(getPinyinStageWords(20,{cumulative:true}).length,1002);
  assert.equal(selectPinyinWordQuizWords(19).length,3);assert.equal(selectPinyinWordQuizWords(20).length,1);assert.equal(selectPinyinWordQuizWords(20,{cumulative:true}).length,10);
  for(let stage=1;stage<=20;stage++){assert.ok(getPinyinStageWords(stage).every(w=>w.stageId===stage));assert.ok(getPinyinStageWords(stage,{cumulative:true}).every(w=>w.stageId<=stage));}
  const na=PINYIN_SYLLABLES.find(s=>s.base==='na');assert.ok(!getPinyinSyllableWords(na.id,{maxStage:5}).some(w=>w.hanzi==='哪儿'));assert.ok(getPinyinSyllableWords(na.id,{maxStage:6}).some(w=>w.hanzi==='哪儿'));
});
test('multi-syllable grading accepts spelling conventions and requires every syllable and tone',()=>{
  const target=word('女儿');assert.equal(gradePinyinWord([{text:'nv',tone:3},'er2'],target).correct,true);assert.equal(gradePinyinWord(['nǚ','ér'],target).correct,true);
  assert.equal(gradePinyinWord(['nu3','er2'],target).correct,false);assert.equal(gradePinyinWord(['nv3'],target).lengthCorrect,false);assert.equal(gradePinyinWord(['nv3','er2','ma1'],target).correct,false);
  assert.equal(normalizePinyinWord('nv3er2').valid,false);assert.equal(normalizePinyinWord(['nv','er2']).valid,false);
  assert.equal(gradePinyinWord(['ren4','shi5'],word('认识')).correct,true);assert.equal(gradePinyinWord(['ren4','shi4'],word('认识')).toneCorrect,false);
});
test('every linked reading grades its own dictionary and explicit connected reading correctly',()=>{
  for(const target of WORDS){assert.equal(gradePinyinWord(input(target.dictionarySegments),target).correct,true,target.hanzi);assert.equal(gradePinyinWord(input(target.surfaceSegments),target,{reading:'either'}).correct,true,target.hanzi);}
});
test('source spelling, dictionary tones and connected tones are distinct without accepting arbitrary mixtures',()=>{
  const yi=word('一直');assert.equal(yi.sourcePinyin,'yì zhí');assert.equal(yi.dictionaryPinyin,'yī zhí');assert.equal(yi.surfacePinyin,'yì zhí');
  const bu=word('不但…而且…');assert.match(bu.sourcePinyin,/^bú/);assert.match(bu.dictionaryPinyin,/^bù/);assert.match(bu.surfacePinyin,/^bú/);
  const pair=word('一会儿…一会儿…');assert.equal(gradePinyinWord(input(pair.dictionarySegments),pair,{reading:'either'}).reading,'dictionary');assert.equal(gradePinyinWord(input(pair.surfaceSegments),pair,{reading:'either'}).reading,'surface');
  const mixed=input(pair.dictionarySegments);mixed[0]={...mixed[0],tone:2};assert.equal(gradePinyinWord(mixed,pair,{reading:'either'}).correct,false);
  assert.equal(gradePinyinWord(['na3'],word('哪儿'),{reading:'either'}).correct,false);assert.equal(gradePinyinWord(['nar3'],word('哪儿'),{reading:'either'}).correct,true);
});
test('third-tone teaching covers continuous pairs and never crosses omitted phrase content',()=>{
  const because=word('因为…所以…');assert.match(because.recordedPinyin,/suǒ yǐ/);assert.match(because.surfacePinyin,/suó yǐ/);assert.equal(gradePinyinWord(input(because.surfaceSegments),because,{reading:'either'}).correct,true);
  const only=word('只有…才…');assert.match(only.surfacePinyin,/zhí yǒu/);
  const even=word('即使…也…');assert.equal(even.dictionarySegments[2].boundaryBefore,true);assert.equal(even.surfaceSegments[1].tone,3);
});
test('reading questions reveal neither answer spelling nor model audio before submission',()=>{
  const session=new PinyinWordSession({words:getPinyinStageWords(1)}),q=session.nextQuestion();
  assert.equal(q.kind,'typing');assert.equal(q.prompt.characters.length,q.segmentCount);assert.equal(Object.hasOwn(q,'audioId'),false);assert.equal(Object.hasOwn(q.prompt,'pinyin'),false);assert.equal(Object.hasOwn(q.prompt,'segments'),false);
  assert.equal(session.phase,'answering');const result=answerCorrect(session);assert.ok(result.expected.pinyin);assert.ok(result.audioId);assert.equal(result.reading,'dictionary');
});
test('a word quiz accepts the registered connected reading and records the accepted full sequence',()=>{
  const target=word('一直'),session=new PinyinWordSession({words:[target]});session.nextQuestion();const result=session.answer(input(target.surfaceSegments));
  assert.equal(result.correct,true);assert.equal(result.reading,'surface');assert.equal(result.expected.pinyin,'yì zhí');assert.equal(result.complete,true);
});
test('question deadlines allow normal two-syllable words 15s, longer words extra time, capped at 30s',()=>{
  const short=word('知道'),long=word('一会儿…一会儿…');
  const a=new PinyinWordSession({words:[short]});assert.equal(a.nextQuestion().limit,15);
  const b=new PinyinWordSession({words:[long]});assert.equal(b.nextQuestion().limit,21);
  const oversized={...long,dictionarySegments:[...long.dictionarySegments,...long.dictionarySegments]};const c=new PinyinWordSession({words:[oversized]});assert.equal(c.nextQuestion().limit,30);
  const listening=new PinyinWordSession({words:[short],mode:'listening',distractorWords:getPinyinStageWords(short.stageId,{cumulative:true})});assert.equal(listening.nextQuestion().limit,7);
});
test('listening distractors reject homophones and alternate meanings of the same spoken form',()=>{
  const target=word('是'),city=word('市'),bank=getPinyinStageWords(1),other={...word('去'),id:'city-alias',meanings:[city.meanings[0]],kanaAnswers:[...city.kanaAnswers]};
  const eligible=getPinyinWordDistractors(target,[...bank,other]);assert.ok(!eligible.some(w=>w.id===city.id||w.id===other.id));
  for(const target of WORDS)assert.ok(getPinyinWordDistractors(target,getPinyinStageWords(target.stageId,{cumulative:true})).length>=3,target.hanzi);
});
test('one-word current scope still supports four listening choices from the cumulative stage bank',()=>{
  const targets=getPinyinStageWords(20),bank=getPinyinStageWords(20,{cumulative:true}),session=new PinyinWordSession({words:targets,mode:'listening',distractorWords:bank});const q=session.nextQuestion();
  assert.equal(session.total,1);assert.equal(q.itemId,targets[0].id);assert.equal(q.prompt,null);assert.equal(q.choices.length,4);assert.equal(new Set(q.choices.map(c=>c.label)).size,4);assert.ok(q.choices.every(c=>!Object.hasOwn(c,'correct')));
  session.endAudio();assert.equal(session.answer(targets[0].id).complete,true);assert.equal(session.nextQuestion(),null);
});
test('question playback, failed playback, feedback and pause do not consume word answer time',()=>{
  const session=new PinyinWordSession({words:getPinyinStageWords(1),mode:'listening'});session.nextQuestion();const token=session.beginAudio();session.tick(100);assert.equal(session.questionLeft,7);
  session.endAudio(token,{success:false});session.tick(100);assert.equal(session.elapsedSeconds,0);
  session.pause();session.endAudio(token);session.tick(100);session.resume();session.tick(2);assert.equal(session.questionLeft,5);assert.equal(session.elapsedSeconds,2);
  answerCorrect(session);session.tick(100);assert.equal(session.elapsedSeconds,2);next(session);assert.equal(session.endAudio(token),false);
});
test('deadline and double submissions cannot create additional correct records',()=>{
  const early=new PinyinWordSession({words:[word('知道')]});next(early);early.tick(14.999);assert.equal(answerCorrect(early).correct,true);assert.equal(answerCorrect(early),null);assert.equal(early.results.length,1);
  const late=new PinyinWordSession({words:[word('知道')]});next(late);const result=late.tick(15);assert.equal(result.timeout,true);assert.equal(result.complete,true);assert.equal(answerCorrect(late),null);assert.equal(late.correct,0);
});
test('ten unique questions end the quiz independently of correct score or hints',()=>{
  const session=new PinyinWordSession({words:getPinyinStageWords(1),random:()=>.37}),seen=new Set();
  for(let i=0;i<10;i++){const q=next(session);seen.add(q.itemId);if(i===0)session.markHint();const result=i===9?session.answer([]):answerCorrect(session);assert.equal(result.complete,i===9);}
  assert.equal(seen.size,10);assert.equal(session.answered,10);assert.equal(session.correct,9);assert.equal(session.results[0].hintUsed,true);assert.equal(session.nextQuestion(),null);assert.equal(session.over,true);
});
test('derived links reproduce from committed data with no local ASR files or audio synthesis',()=>{
  const output=execFileSync('python3',['scripts/build_pinyin_word_links.py','--check'],{cwd:new URL('..',import.meta.url),encoding:'utf8'});const report=JSON.parse(output);assert.equal(report.words,1000);assert.equal(report.senses,1007);
});
