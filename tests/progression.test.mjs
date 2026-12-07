import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../src/engine.js';
import {VOCABULARY} from '../src/data/vocabulary.js';
import {STAGES,getStageWords,getUnlockedWords} from '../src/stages.js';
import {MODES,buildQuestion} from '../src/learning.js';
import {emptyProfile,createRecord,appendRecord,getProgress,selectModeProfile,loadProfile,saveProfile,LEGACY_PROFILE_KEY} from '../src/records.js';
const next=g=>{const q=g.nextQuestion();g.openQuestion();return q;};
const hit=g=>g.answer(g.question.answer);
const game=(mode='zh-ja',options={})=>{const g=new Game(VOCABULARY,()=>.99);g.start(mode,options);next(g);return g;};
const store=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};};
const fixture=(extra={})=>({mode:'zh-ja',initialMode:'zh-ja',activity:'main',score:12000,correct:30,answered:35,maxCombo:14,bestRound:3,remaining:0,mistakes:[],...extra});
const record=(extra={},id=Math.random().toString())=>createRecord(fixture(extra),{id,now:1000});

test('curriculum partitions all 1000 written words into exactly 20 stable disjoint stages',()=>{
 assert.equal(STAGES.length,20);const ids=STAGES.flatMap(s=>s.wordIds);assert.equal(ids.length,1000);assert.equal(new Set(ids).size,1000);
 assert.deepEqual(new Set(ids),new Set(VOCABULARY.map(w=>w.id)));
 for(const stage of STAGES)assert.equal(stage.wordIds.length,50);
 for(const level of [0,1,2,18,19,20])assert.equal(getUnlockedWords(level).length,Math.min(20,level+1)*50);
 assert.throws(()=>getStageWords(0),RangeError);assert.throws(()=>getUnlockedWords(21),RangeError);
});
test('every stage word supports four forms, and choice distractors stay within the 50-word stage',()=>{
 for(const stage of STAGES) {
  const bank=getStageWords(stage.id),ids=new Set(bank.map(w=>w.id));
  for(const word of bank)for(const mode of Object.keys(MODES)) {
   const q=buildQuestion(word,mode,bank,{random:()=>.73});assert.equal(q.id,word.id);
   if(q.choiceWords.length){assert.equal(q.choiceWords.length,4);for(const choice of q.choiceWords)assert.ok(ids.has(choice.id));}
   if(mode==='assemble'){assert.equal(q.tiles.length,20);for(const c of new Set(q.assemblyText))assert.ok(q.tiles.includes(c));}
  }
 }
});
test('stage sessions never leak vocabulary or distractors across stage boundaries',()=>{
 for(const mode of Object.keys(MODES)) {
  const g=game(mode,{activity:'stage',stageId:7}),ids=new Set(STAGES[6].wordIds),seen=new Set();
  for(let n=0;n<50;n++){assert.ok(ids.has(g.question.id));seen.add(g.question.id);for(const c of g.question.choiceWords)assert.ok(ids.has(c.id));hit(g);if(n<49)next(g);}
  assert.equal(seen.size,50);assert.equal(g.remaining,100);assert.equal(g.activity,'stage');
 }
});
test('exams shuffle a complete four-form bag and use one stage for all questions',()=>{
 const g=game('kana',{activity:'exam',stageId:3}),seen=new Set(),ids=new Set(STAGES[2].wordIds);
 for(let n=0;n<100;n++){
  seen.add(g.question.id);assert.ok(ids.has(g.question.id));assert.equal(g.mode,g.question.mode);
  if(n%4===0)var forms=[];forms.push(g.mode);
  if(n%4===3)assert.deepEqual(new Set(forms),new Set(Object.keys(MODES)));
  hit(g);if(n<99)next(g);
 }
 assert.equal(seen.size,50);assert.equal(createRecord(g).mode,'mixed');
});
test('main, practice and mixed exams apply the current answer-form deadline in normal and RUSH',()=>{
 for(const activity of ['main','stage','exam'])for(const initialMode of activity==='exam'?['zh-ja']:Object.keys(MODES))for(const round of [0,1]) {
  const g=new Game(VOCABULARY,()=>.99);g.start(initialMode,{activity,stageId:1});const forms=new Set();
  for(let n=0;n<(activity==='exam'?4:1);n++){
   g.round=round;next(g);forms.add(g.mode);
   const expected=g.mode==='assemble'?(round?10:15):(round?5:7);
   assert.equal(g.questionLimit,expected);assert.equal(g.questionLeft,expected);
   const remaining=g.remaining;g.phase='announcing';g.tick(100);assert.equal(g.remaining,remaining);assert.equal(g.questionLeft,expected);
   g.phase='answering';assert.equal(g.tick(expected-.001),null);assert.equal(g.phase,'answering');
   assert.equal(g.tick(g.questionLeft).timeout,true);
  }
  if(activity==='exam')assert.deepEqual(forms,new Set(Object.keys(MODES)));
 }
});
test('endless allows 10 seconds for assembly and 5 for kana with no total timeout or chance mechanics',()=>{
 for(const mode of ['assemble','kana']) {
  const g=game(mode,{activity:'endless',level:2}),ids=new Set(STAGES.slice(0,3).flatMap(s=>s.wordIds));
  for(let n=0;n<300;n++){
   assert.ok(ids.has(g.question.id));assert.equal(g.questionLimit,mode==='assemble'?10:5);assert.equal(g.remaining,Infinity);assert.equal(g.phase,'answering');
   assert.equal(g.tick(4.5),null);const rng=g.random;g.random=()=>{throw new Error('Unexpected chance draw');};const r=hit(g);g.random=rng;
   assert.equal(r.points,0);assert.equal(r.special,null);assert.equal(r.entered,false);assert.equal(r.continued,null);assert.equal(g.round,0);assert.equal(g.score,0);
   assert.equal(g.visualRound,Math.min(5,Math.floor((n+1)/50)));
   if(n<299)next(g);
  }
  assert.equal(g.correct,300);assert.equal(g.elapsedSeconds,1350);assert.equal(g.visualRound,5);
  const r=createRecord(g);assert.equal(r.seconds,1350);assert.equal(r.streak,300);assert.equal(r.level,2);
 }
 assert.throws(()=>game('zh-ja',{activity:'endless'}),RangeError);
});
test('endless first miss or exact timeout ends the run, preserving its record and preventing next questions',()=>{
 for(const mode of ['assemble','kana'])for(const timeout of [false,true]) {
  const g=game(mode,{activity:'endless',level:0});for(let i=0;i<3;i++){hit(g);next(g);}
  if(timeout){g.tick((mode==='assemble'?10:5)-.001);assert.equal(g.over,false);}
  const r=timeout?g.tick(g.questionLeft):g.answer('wrong');
  assert.equal(r.ended,true);assert.equal(g.over,true);assert.equal(g.maxCombo,3);assert.equal(g.correct,3);assert.equal(g.answered,4);
  assert.equal(g.answer(g.question.answer),null);assert.equal(g.pause(),false);assert.equal(g.nextQuestion(),null);assert.equal(g.answered,4);
  assert.equal(createRecord(g).streak,3);
 }
});
test('endless announcement, pause and feedback consume no answer time',()=>{
 const g=game('kana',{activity:'endless'});
 for(const phase of ['announcing','paused','feedback','transition']){g.phase=phase;g.tick(100);assert.equal(g.elapsedSeconds,0);assert.equal(g.questionLeft,5);}
 g.phase='answering';g.tick(2);g.pause();g.tick(100);g.resume();assert.equal(g.questionLeft,3);assert.equal(g.elapsedSeconds,2);
});
test('exam S unlocks once, only after a full completed run on the next available stage',()=>{
 let p=emptyProfile();assert.deepEqual(getProgress(p),{clearedCount:0,unlockedCount:1,clearedStages:[]});
 for(const [extra,completed] of [[{activity:'main'},true],[{activity:'stage',stageId:1},true],[{activity:'exam',stageId:1,score:9999},true],[{activity:'exam',stageId:1,remaining:1},true],[{activity:'exam',stageId:1,remaining:.01},true],[{activity:'exam',stageId:2},true],[{activity:'exam',stageId:1},false]]) {
  p=appendRecord(p,createRecord(fixture(extra),{id:Math.random().toString(),completed}));assert.equal(getProgress(p).clearedCount,0);
 }
 p=appendRecord(p,record({activity:'exam',stageId:1,score:10000}));assert.equal(getProgress(p).clearedCount,1);assert.equal(getProgress(p).unlockedCount,2);
 p=appendRecord(p,record({activity:'exam',stageId:1}));assert.equal(getProgress(p).clearedCount,1);
 for(let stageId=2;stageId<=20;stageId++)p=appendRecord(p,record({activity:'exam',stageId}));
 assert.equal(getProgress(p).clearedCount,20);assert.equal(getProgress(p).unlockedCount,20);
 for(let n=0;n<60;n++)p=appendRecord(p,record());
 const saved=store();saveProfile(saved,p);assert.equal(getProgress(loadProfile(saved)).clearedCount,20);
});
test('main, stage, exam and endless form/level rankings stay independent after reload',()=>{
 let p=emptyProfile();
 for(const extra of [{activity:'main',score:500},{activity:'stage',stageId:1,score:1000},{activity:'stage',stageId:2,score:2000},{activity:'exam',stageId:1,score:3000},
  {activity:'endless',level:0,mode:'assemble',initialMode:'assemble',maxCombo:50},{activity:'endless',level:1,mode:'assemble',initialMode:'assemble',maxCombo:30},{activity:'endless',level:0,mode:'kana',initialMode:'kana',maxCombo:20}])p=appendRecord(p,record(extra));
 assert.equal(selectModeProfile(p,'zh-ja').best,500);assert.equal(p.best,500);assert.equal(p.totals.plays,1);
 assert.equal(selectModeProfile(p,'zh-ja',{activity:'stage',stageId:1}).best,1000);
 assert.equal(selectModeProfile(p,'mixed',{activity:'exam',stageId:1}).best,3000);
 assert.equal(selectModeProfile(p,'assemble',{activity:'endless',level:0}).best,50);
 assert.equal(selectModeProfile(p,'assemble',{activity:'endless',level:1}).best,30);
 assert.equal(selectModeProfile(p,'kana',{activity:'endless',level:0}).best,20);
 const saved=store();saveProfile(saved,p);assert.deepEqual(loadProfile(saved),p);
});
test('v2 history and lifetime records migrate to main without unlocking stages',()=>{
 const saved=store(),oldRecord={id:'legacy',date:1000,completed:true,mode:'kana',difficulty:'Chinese',score:25000,correct:30,answered:33,maxCombo:12,bestRound:4,seconds:100,mistakes:[]};
 saved.setItem(LEGACY_PROFILE_KEY,JSON.stringify({version:2,best:50000,totals:{plays:100,completed:95,correct:2500,answered:3000,maxCombo:30,bestRound:5},history:[oldRecord],byMode:{kana:{best:50000,totals:{plays:100,completed:95,correct:2500,answered:3000,maxCombo:30,bestRound:5}}}}));
 const p=loadProfile(saved);assert.equal(p.version,3);assert.equal(p.best,50000);assert.equal(p.history[0].activity,'main');assert.equal(selectModeProfile(p,'kana').best,50000);assert.equal(p.totals.plays,100);assert.equal(getProgress(p).clearedCount,0);
 saveProfile(saved,p);assert.deepEqual(loadProfile(saved),p);
});
