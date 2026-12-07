import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,rollSpecial,CONTINUE_CHANCES,ROUND_FACTORS} from '../src/engine.js';
import {VOCABULARY as WORDS} from '../src/data/vocabulary.js';
import {MODES,meaningsOverlap} from '../src/learning.js';
const make=()=>{const g=new Game(WORDS,()=>.99);g.start();g.nextQuestion();g.openQuestion();return g;};
const next=g=>{g.nextQuestion();g.openQuestion();};
const hit=g=>g.answer(g.question.meaning);
test('question bank: unique words, same-part-of-speech choices, no duplicates',()=>{
  assert.equal(new Set(WORDS.map(w=>w.id)).size,WORDS.length);
  assert.equal(new Set(WORDS.map(w=>w.hanzi)).size,WORDS.length,'each written word occupies one deck slot');
  const g=make(),seen=new Set();
  for(let i=0;i<WORDS.length;i++) {
    assert.equal(g.question.choices.length,4);assert.equal(new Set(g.question.choices).size,4);
    assert.ok(g.question.choices.includes(g.question.meaning));seen.add(g.question.id);hit(g);next(g);
  }
  assert.equal(seen.size,WORDS.length);
});
test('special probabilities use disjoint 1.5%, 4%, 7.5% ranges',()=>{
  for(const [value,expected] of [[0,'rainbow'],[.01499,'rainbow'],[.015,'gold'],[.05499,'gold'],[.055,'silver'],[.12999,'silver'],[.13,null],[.99999,null]])assert.equal(rollSpecial(()=>value),expected);
  const counts={rainbow:0,gold:0,silver:0,none:0};for(let i=0;i<10000;i++)counts[rollSpecial(()=>i/10000)||'none']++;
  assert.deepEqual(counts,{rainbow:150,gold:400,silver:750,none:8700});
});
test('no RUSH before fourth consecutive normal hit; fourth has exact 40% threshold',()=>{
  const g=make();for(let i=0;i<3;i++){hit(g);assert.equal(g.round,0);next(g);}
  g.random=()=>.39999;assert.equal(hit(g).entered,true);assert.equal(g.round,1);
  const h=make();h.combo=3;h.random=()=>.4;assert.equal(hit(h).entered,false);
});
test('10 consecutive hits guarantee RUSH even with all failed entry draws',()=>{
  const g=make();for(let i=1;i<=10;i++){const r=hit(g);assert.equal(r.entered,i===10);if(i<10)next(g);}assert.equal(g.round,1);
});
test('incorrect and timeout reset combo/chance, preserve five-question RUSH evaluation',()=>{
  const g=make();g.combo=7;g.chance=.7;g.round=3;const r=g.answer('wrong');assert.equal(r.correct,false);assert.equal(g.combo,0);assert.equal(g.chance,0);assert.equal(g.round,3);assert.deepEqual(g.roundHits,[false]);
  next(g);assert.equal(g.questionLimit,5);const t=g.tick(5);assert.equal(t.timeout,true);assert.equal(g.remaining,95);assert.equal(g.mistakes.length,2);
});
test('timers only advance while answering; blocked phases freeze both clocks',()=>{
  const g=make();for(const phase of ['announcing','cutin','feedback','transition','paused','idle','finished']){g.phase=phase;g.tick(20);assert.equal(g.remaining,100);assert.equal(g.questionLeft,7);}
  g.phase='answering';g.tick(1.25);assert.equal(g.remaining,98.75);assert.equal(g.questionLeft,5.75);
  g.pause();g.tick(20);g.resume();assert.equal(g.phase,'answering');assert.equal(g.remaining,98.75);
});
test('prompt-audio phase can pause and resume without charging either timer',()=>{
  const g=make();g.phase='announcing';assert.equal(g.pause(),true);g.tick(8);assert.equal(g.remaining,100);assert.equal(g.questionLeft,7);g.resume();assert.equal(g.phase,'announcing');
});
test('all five continuation thresholds, rounds clamp to five',()=>{
  for(let hits=0;hits<=5;hits++)for(const delta of [-.00001,0]) {
    const g=make();g.round=4;g.roundHits=Array.from({length:4},(_,i)=>i<hits);
    const lastCorrect=hits===5;g.random=()=>Math.max(0,CONTINUE_CHANCES[hits]+delta);
    const result=g.answer(lastCorrect?g.question.meaning:'wrong');
    assert.equal(result.continued,hits>=3&&delta<0,`hits ${hits} delta ${delta}`);
    assert.equal(g.round,result.continued?5:0);
  }
  const g=make();g.round=5;g.roundHits=[true,true,true,true];g.random=()=>0;hit(g);assert.equal(g.round,5);
});
test('score multipliers: normal, rounds 1–5, and silver/gold/rainbow multiply exactly',()=>{
  for(let round=0;round<=5;round++)for(const [special,multi] of [[null,1],['silver',2],['gold',5],['rainbow',10]]) {
    const g=make();g.round=round;g.special=special;const expected=Math.round(150*(round?2*ROUND_FACTORS[round]:1)*multi);
    assert.equal(hit(g).points,expected);
  }
});
test('special correct guarantees entry, special miss never grants entry',()=>{
  for(const special of ['silver','gold','rainbow']){const g=make();g.special=special;assert.equal(hit(g).entered,true);assert.equal(g.round,1);const h=make();h.special=special;h.answer('wrong');assert.equal(h.round,0);}
});
test('special at failed continuation re-enters RUSH without losing guarantee',()=>{
  const g=make();g.round=3;g.roundHits=[false,false,false,false];g.special='gold';const r=hit(g);assert.equal(r.continued,false);assert.equal(r.entered,true);assert.equal(g.round,1);
});
test('double tap cannot score twice; late answer cannot score after time-up',()=>{
  const g=make();hit(g);assert.equal(hit(g),null);assert.equal(g.answered,1);assert.equal(g.score,150);
  const h=make();h.remaining=.1;assert.deepEqual(h.tick(1),{type:'end'});assert.equal(hit(h),null);assert.equal(h.score,0);assert.equal(h.remaining,0);
});
test('100 active seconds end a full game, excluding feedback',()=>{
  const g=make();for(let i=0;i<14;i++){g.tick(7);assert.equal(g.phase,'feedback');g.tick(100);next(g);}assert.equal(g.remaining,2);const r=g.tick(2);assert.equal(r.type,'end');assert.equal(g.phase,'finished');assert.equal(g.remaining,0);
});
test('speed bonus rewards quicker answers without changing base points',()=>{
  const fast=make(),slow=make();slow.tick(5.6);assert.equal(hit(fast).points,150);assert.equal(hit(slow).points,110);
});
test('wrong answers lose 200 points, never below zero',()=>{
  const g=make();g.score=500;const a=g.answer('wrong');assert.equal(a.penalty,200);assert.equal(g.score,300);
  next(g);g.score=50;const b=g.answer('wrong');assert.equal(b.penalty,50);assert.equal(g.score,0);
  next(g);assert.equal(g.answer('wrong').penalty,0);assert.equal(g.score,0);
});
test('related translations never appear as competing answers',()=>{
  const g=make();for(let i=0;i<WORDS.length;i++) {
    const target=WORDS.find(word=>word.id===g.question.id);
    for(const choice of g.question.choiceWords)if(!choice.correct)assert.equal(meaningsOverlap(target,WORDS.find(word=>word.id===choice.id)),false);
    hit(g);next(g);
  }
});
test('assembly allows 15/10 seconds while other forms retain 7/5',()=>{
  for(const [mode,config] of Object.entries(MODES)) {
    const [normal,rush]=mode==='assemble'?[15,10]:[7,5];
    assert.equal(config.normalSeconds,normal);assert.equal(config.rushSeconds,rush);
    const g=new Game(WORDS,()=>.99);g.start(mode);next(g);
    assert.equal(g.mode,mode);assert.equal(g.question.mode,mode);assert.equal(g.questionLimit,config.normalSeconds);
    assert.equal(g.tick(normal-.1),null);assert.equal(g.phase,'answering');
    assert.equal(hit(g).correct,true);g.round=1;next(g);assert.equal(g.questionLimit,config.rushSeconds);
    assert.equal(g.tick(rush-.1),null);assert.equal(g.phase,'answering');g.tick(g.questionLeft);assert.equal(g.combo,0);assert.equal(g.lastResult.timeout,true);
    g.reset();assert.equal(g.mode,mode);assert.equal(g.score,0);assert.equal(g.questionLimit,config.normalSeconds);
  }
});
test('kana accepts each registered meaning and mistakes retain the Chinese source word',()=>{
  const g=new Game(WORDS,()=>.99);g.start('kana');next(g);g.question.kanaAnswers=['よむ','みる'];
  assert.equal(g.answer('みる').correct,true);next(g);const hanzi=g.question.hanzi,pinyin=g.question.pinyin;
  g.answer('incorrect');assert.equal(g.mistakes[0].word,hanzi);assert.equal(g.mistakes[0].pinyin,pinyin);assert.equal(g.mistakes[0].mode,'kana');
});
test('polyphonic words use one deck slot and retain the selected reading in mistakes',()=>{
  const word=WORDS.find(entry=>entry.hanzi==='干');assert.equal(word.senses.length,2);
  const g=new Game(WORDS,()=>.99);g.start('ja-zh');g.deck=[word];next(g);
  assert.equal(g.question.pinyin,'gān');assert.ok(g.question.word.includes('乾いている'));
  assert.ok(!g.question.word.includes('する'));g.answer('wrong');
  assert.equal(g.mistakes[0].word,'干');assert.equal(g.mistakes[0].pinyin,'gān');
  assert.equal(g.mistakes[0].senseId,g.question.senseId);
});
test('seeded endurance: 20000 answers keep all state invariants',()=>{
  let seed=1234;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  const g=new Game(WORDS,rng);g.start();
  for(let i=0;i<20000;i++){if(g.remaining<=0){g.start();}next(g);const timed=g.tick(.01);if(timed?.type==='end')continue;const r=g.answer(rng()<.79?g.question.meaning:'wrong');assert.ok(r);assert.ok(Number.isInteger(g.score));assert.ok(g.round>=0&&g.round<=5);assert.ok(g.roundHits.length<5);assert.ok(g.combo>=0);assert.ok(g.remaining>=0&&g.remaining<=100);}
});
