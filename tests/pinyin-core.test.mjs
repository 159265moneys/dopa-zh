import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePinyin,formatPinyin,gradePinyin,PinyinSession} from '../src/pinyin-core.js';

const bases=['ma','ba','da','na','la','shi','zhi','chi','ri','lü','nü','kan'];
const items=bases.map((base,i)=>({id:`py-${base}-4`,base,tone:4,pinyin:formatPinyin(base,4),hanzi:`字${i}`,meaning:`意味${i}`,audioId:`audio-${i}.mp3`,alternateAudioId:`other-${i}.mp3`}));
const next=session=>{const q=session.nextQuestion();if(session.phase==='announcing')session.endAudio();return q;};
const correct=session=>session.answer(`${session.byId.get(session.question.itemId).base}4`);

test('pinyin spelling accepts numeric/marked tones and ü keyboard aliases without collapsing u into ü',()=>{
  for(const input of ['nǚ','nv3','nu:3','nü3','ＮＶ３',{text:'nv',tone:3}])assert.deepEqual({...normalizePinyin(input)},{valid:true,base:'nü',tone:3,pinyin:'nǚ',numbered:'nü3',error:null});
  assert.equal(normalizePinyin('lüè').numbered,'lüe4');
  assert.equal(normalizePinyin('shui3').pinyin,'shuǐ');assert.equal(normalizePinyin('liu2').pinyin,'liú');assert.equal(normalizePinyin('ou3').pinyin,'ǒu');
  assert.equal(normalizePinyin('de0').tone,5);assert.equal(normalizePinyin('de5').pinyin,'de');
  assert.equal(gradePinyin('lu4',{base:'lü',tone:4}).spellingCorrect,false);
  assert.equal(gradePinyin('jv4',{base:'ju',tone:4}).spellingCorrect,false);
});
test('malformed or contradictory user input is a failed grade rather than an exception',()=>{
  for(const input of ['q4','ma6','ma44','mǎ4','mǎá','ni3hao3','你好',null,{}, {text:'ma',tone:true}]){
    assert.doesNotThrow(()=>gradePinyin(input,{base:'ma',tone:3}));assert.equal(gradePinyin(input,{base:'ma',tone:3}).correct,false);
  }
  assert.equal(normalizePinyin('ma').tone,null);assert.equal(gradePinyin('ma',{base:'ma',tone:5}).correct,false);
  assert.equal(normalizePinyin({text:'ma',tone:5}).tone,5);
});
test('spelling and tone are graded separately and tone-mark placement is formatted automatically',()=>{
  const expected={base:'kan',tone:4};
  assert.deepEqual(gradePinyin('kan3',expected).errors,['tone']);
  assert.deepEqual(gradePinyin('kang4',expected).errors,['spelling']);
  assert.deepEqual(gradePinyin('kang2',expected).errors,['spelling','tone']);
  assert.equal(gradePinyin('kàn',expected).correct,true);assert.equal(gradePinyin({text:'kan',tone:4},expected).correct,true);
});
test('tone variants without an attested character are listening-only in required coverage and prompts',()=>{
  const bank=[items[0],{id:'py-ma-2',base:'ma',tone:2,pinyin:'má',hanzi:'',meaning:'',readingEligible:false,requiredDirections:['listening'],audioId:'ma2.mp3'}];
  const session=new PinyinSession({items:bank,activity:'test'}),seen=[];
  assert.equal(session.coverage.total,3);
  while(!session.complete){const q=next(session);seen.push(q);const item=session.byId.get(q.itemId);session.answer({text:item.base,tone:item.tone});}
  assert.equal(seen.filter(q=>q.itemId==='py-ma-2').length,1);assert.equal(seen.find(q=>q.itemId==='py-ma-2').direction,'listening');
  assert.throws(()=>new PinyinSession({items:[{...bank[1],requiredDirections:['reading']}]}),/reading cue/);
});
test('unavailable recordings are excluded from practice but cannot shrink the test completion target',()=>{
  const unavailable={...items[1],audioId:'',audioAvailable:false,enabled:false};
  assert.throws(()=>new PinyinSession({items:[items[0],unavailable],activity:'test'}),/incomplete/);
  const practice=new PinyinSession({items:[items[0],unavailable]});
  for(let i=0;i<4;i++){assert.equal(next(practice).itemId,items[0].id);correct(practice);}
});
test('reviewing one due direction retains the original multi-direction mastery requirement',()=>{
  const session=new PinyinSession({items:[{...items[0],requiredDirections:['listening'],masteryDirections:['reading','listening']}]});
  next(session);assert.deepEqual(correct(session).requiredDirections,['reading','listening']);
});
test('reading cues expose no pinyin or model audio; listening cues expose no characters or answer text',()=>{
  for(const direction of ['reading','listening']){
    const session=new PinyinSession({items,directions:[direction]}),q=session.nextQuestion();
    assert.equal(q.kind,'typing');assert.equal(q.limit,10);assert.equal(Object.hasOwn(q,'expected'),false);
    if(direction==='reading'){assert.deepEqual(Object.keys(q.prompt),['hanzi','meaning']);assert.equal(Object.hasOwn(q,'audioId'),false);assert.equal(session.phase,'answering');}
    else{assert.equal(q.prompt,null);assert.ok(q.audioId);assert.equal(session.phase,'announcing');}
  }
});
test('pinyin-to-audio choices use unique recordings without revealing which option is correct',()=>{
  const session=new PinyinSession({items,directions:['sound']}),q=session.nextQuestion();
  assert.deepEqual(Object.keys(q.prompt),['pinyin']);assert.equal(q.limit,5);assert.equal(q.choices.length,4);
  assert.equal(new Set(q.choices.map(c=>c.audioId)).size,4);assert.ok(q.choices.every(c=>!Object.hasOwn(c,'correct')&&!Object.hasOwn(c,'pinyin')));
  const result=session.answer(q.itemId);assert.equal(result.correct,true);
});
test('announcing, unsuccessful playback, feedback and pause freeze both clocks',()=>{
  const session=new PinyinSession({items,directions:['listening']});session.nextQuestion();
  const token=session.beginAudio();session.tick(9);assert.equal(session.questionLeft,10);assert.equal(session.remaining,100);
  assert.equal(session.endAudio(token,{success:false}),false);session.tick(100);assert.equal(session.remaining,100);
  session.pause();session.endAudio(token);session.tick(100);assert.equal(session.remaining,100);session.resume();
  session.tick(2);assert.equal(session.questionLeft,8);assert.equal(session.remaining,98);
  correct(session);session.tick(100);assert.equal(session.remaining,98);
  next(session);const old=session.beginAudio();session.pause();session.endAudio(old);session.resume();correct(session);next(session);
  assert.equal(session.endAudio(old),false);assert.equal(session.phase,'answering');
});
test('exact deadlines count a timeout once, while an answer just before the limit remains valid',()=>{
  const early=new PinyinSession({items,directions:['reading']});next(early);early.tick(9.999);assert.equal(correct(early).correct,true);
  const late=new PinyinSession({items,directions:['reading']});next(late);const result=late.tick(10);
  assert.equal(result.timeout,true);assert.equal(result.correct,false);assert.equal(late.answer('ma4'),null);assert.equal(late.answered,1);
});
test('practice expires after 100 active seconds and no time is charged during feedback',()=>{
  const session=new PinyinSession({items,directions:['reading']});
  for(let i=0;i<9;i++){next(session);session.tick(10);session.tick(100);}
  assert.equal(session.remaining,10);next(session);assert.equal(session.tick(10).type,'end');assert.equal(session.over,true);assert.equal(session.elapsedSeconds,100);assert.equal(session.nextQuestion(),null);
});
test('a test requires every eligible tone and direction without hints; the last valid answer completes it',()=>{
  const session=new PinyinSession({items,activity:'test'});const seen=new Set();
  for(let i=0;i<items.length*2;i++){
    const q=next(session);assert.ok(q);seen.add(`${q.itemId}/${q.direction}`);const result=correct(session);
    assert.equal(result.complete,i===items.length*2-1);
  }
  assert.equal(seen.size,items.length*2);assert.equal(session.coverage.remaining,0);assert.equal(session.nextQuestion(),null);assert.equal(session.over,true);
});
test('hinted correctness and mistakes reappear after intervening questions and cannot pass a test',()=>{
  for(const hint of [false,true]){
    const session=new PinyinSession({items,activity:'test',random:()=>.5});const q=next(session),key=`${q.itemId}/${q.direction}`;
    if(hint)session.markHint();const result=hint?correct(session):session.answer('wrong');assert.equal(result.passed,false);assert.equal(session.coverage.passed,0);
    for(let i=0;i<3;i++){const other=next(session);assert.notEqual(`${other.itemId}/${other.direction}`,key);correct(session);}
    const retry=next(session);assert.equal(`${retry.itemId}/${retry.direction}`,key);assert.equal(correct(session).passed,true);
  }
});
test('a ten-answer checkpoint resumes the exact remaining coverage after JSON serialization',()=>{
  let session=new PinyinSession({items,activity:'test'});for(let i=0;i<10;i++){next(session);correct(session);}
  const saved=JSON.parse(JSON.stringify(session.snapshot()));assert.equal(saved.passed.length,10);
  session=new PinyinSession({items,activity:'test',snapshot:saved});assert.equal(session.coverage.passed,10);
  while(!session.complete){next(session);correct(session);}
  assert.equal(session.answered,items.length*2);assert.equal(session.coverage.passed,items.length*2);
});
test('splitting during an unanswered prompt neither marks it passed nor drops it',()=>{
  const session=new PinyinSession({items,activity:'test'}),q=session.nextQuestion();session.pause();
  const restored=new PinyinSession({items,activity:'test',snapshot:session.snapshot()});assert.equal(restored.coverage.passed,0);
  const first=next(restored);assert.equal(first.itemId,q.itemId);assert.equal(first.direction,q.direction);
});
test('checkpoints reject changed readings, omitted tasks, and forged completion',()=>{
  const session=new PinyinSession({items,activity:'test'}),saved=session.snapshot();
  assert.throws(()=>new PinyinSession({items:[{...items[0],tone:3,pinyin:formatPinyin(items[0].base,3)},...items.slice(1)],activity:'test',snapshot:saved}),/curriculum/);
  assert.throws(()=>new PinyinSession({items,activity:'test',snapshot:{...saved,queue:saved.queue.slice(1)}}),/unfinished/);
  assert.throws(()=>new PinyinSession({items,activity:'test',snapshot:{...saved,complete:true}}),/completion/);
  assert.throws(()=>new PinyinSession({items,activity:'test',snapshot:{...saved,passed:session.required.map(task=>task.key),queue:[],complete:true}}),/totals/);
  assert.throws(()=>new PinyinSession({items,activity:'test',snapshot:{...saved,answered:.5}}),/counters/);
});
