import test from 'node:test';
import assert from 'node:assert/strict';
import {PinyinSession} from '../src/pinyin-core.js';
import {PINYIN_PROFILE_KEY,PINYIN_SETTINGS_KEY,emptyPinyinProfile,loadPinyinProfile,savePinyinProfile,loadPinyinSettings,savePinyinSettings,getPinyinProgress,isPinyinStageUnlocked,recordPinyinResult,getPinyinReviewItems,pinyinItemMastery,savePinyinCheckpoint,getPinyinCheckpoint,completePinyinTest} from '../src/pinyin-records.js';
const storage=()=>{const data=new Map();return {data,getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};};
const bank=[{id:'ma1',base:'ma',tone:1,hanzi:'妈',meaning:'母',audioId:'ma1.mp3'},{id:'ma2',base:'ma',tone:2,hanzi:'',meaning:'',readingEligible:false,requiredDirections:['listening'],audioId:'ma2.mp3'}];
const hit=session=>{const q=session.nextQuestion();session.endAudio();const item=session.byId.get(q.itemId);return session.answer({text:item.base,tone:item.tone});};
const completed=(stageId=1)=>{const session=new PinyinSession({items:bank,activity:'test',stageId});while(!session.complete)hit(session);return session;};
const result=(extra={})=>({itemId:'ma1',direction:'reading',correct:true,hintUsed:false,timeout:false,spellingCorrect:true,toneCorrect:true,...extra});

test('pinyin profile and settings neither import nor overwrite Chinese/TOEIC scores',()=>{
  const store=storage();store.setItem('zh-rush-profile-v3','original');store.setItem('zh-rush-settings','original-settings');
  assert.deepEqual(loadPinyinProfile(store),emptyPinyinProfile());assert.equal(savePinyinProfile(store,emptyPinyinProfile()),true);
  assert.equal(savePinyinSettings(store,{questionSeconds:12,choiceSeconds:6,sound:false}),true);
  assert.equal(store.getItem('zh-rush-profile-v3'),'original');assert.equal(store.getItem('zh-rush-settings'),'original-settings');
  assert.ok(store.getItem(PINYIN_PROFILE_KEY));assert.ok(store.getItem(PINYIN_SETTINGS_KEY));assert.deepEqual(loadPinyinSettings(store),{questionSeconds:12,choiceSeconds:6,sound:false,readingHints:true});
});
test('stage one starts unlocked; only the full current test opens the next stage',()=>{
  let profile=emptyPinyinProfile();assert.deepEqual(getPinyinProgress(profile),{clearedCount:0,unlockedCount:1,clearedStages:[]});
  assert.equal(isPinyinStageUnlocked(profile,2),false);assert.equal(completePinyinTest(profile,completed(2)),profile);
  const partial=new PinyinSession({items:bank,activity:'test'});hit(partial);assert.equal(completePinyinTest(profile,partial),profile);
  const practice=new PinyinSession({items:bank});for(let i=0;i<3;i++)hit(practice);assert.equal(completePinyinTest(profile,practice),profile);
  profile=completePinyinTest(profile,completed());assert.equal(getPinyinProgress(profile).unlockedCount,2);
  profile=completePinyinTest(profile,completed());assert.equal(getPinyinProgress(profile).clearedCount,1);
  for(let stageId=2;stageId<=20;stageId++)profile=completePinyinTest(profile,completed(stageId));
  assert.equal(getPinyinProgress(profile).clearedCount,20);assert.equal(getPinyinProgress(profile).unlockedCount,20);
});
test('listening-only tone variants count toward complete coverage without fabricated reading checks',()=>{
  const session=completed();assert.equal(session.coverage.total,3);
  const profile=completePinyinTest(emptyPinyinProfile(),session);assert.deepEqual(profile.clearedStages,[1]);assert.equal(profile.testHistory[0].checks,3);
  assert.equal(completePinyinTest(emptyPinyinProfile(),session.snapshot()).clearedStages.length,0,'raw checkpoints must be validated by a session first');
});
test('checkpoint persistence survives reload and completion removes only its own checkpoint',()=>{
  const session=new PinyinSession({items:bank,activity:'test'});hit(session);
  let profile=savePinyinCheckpoint(emptyPinyinProfile(),session);const store=storage();savePinyinProfile(store,profile);profile=loadPinyinProfile(store);
  const restored=new PinyinSession({items:bank,activity:'test',snapshot:getPinyinCheckpoint(profile,1)});assert.equal(restored.coverage.passed,1);
  while(!restored.complete)hit(restored);profile=completePinyinTest(profile,restored);
  assert.equal(getPinyinCheckpoint(profile,1),null);assert.equal(getPinyinProgress(profile).unlockedCount,2);
  assert.throws(()=>savePinyinCheckpoint(emptyPinyinProfile(),new PinyinSession({items:bank,activity:'test',stageId:2})),/locked/);
});
test('same-day repetition does not become delayed mastery; reading and listening stay separate',()=>{
  let profile=emptyPinyinProfile();
  for(let i=0;i<10;i++)profile=recordPinyinResult(profile,result(),{day:'2026-12-08'});
  assert.equal(pinyinItemMastery(profile,'ma1').reading,false);assert.equal(profile.items.ma1.reading.nextReviewDay,'2026-12-09');
  profile=recordPinyinResult(profile,result(),{day:'2026-12-09'});assert.equal(pinyinItemMastery(profile,'ma1').reading,true);assert.equal(pinyinItemMastery(profile,'ma1').mastered,false);
  profile=recordPinyinResult(profile,result({direction:'listening'}),{day:'2026-12-08'});profile=recordPinyinResult(profile,result({direction:'listening'}),{day:'2026-12-09'});
  assert.equal(pinyinItemMastery(profile,'ma1').mastered,true);
  profile=recordPinyinResult(profile,result({correct:false,spellingCorrect:false}),{day:'2026-12-10'});assert.equal(pinyinItemMastery(profile,'ma1').reading,false);assert.equal(pinyinItemMastery(profile,'ma1').listening,true);
});
test('hints and timeouts do not establish mastery; spelling and tone errors remain inspectable',()=>{
  let profile=recordPinyinResult(emptyPinyinProfile(),result({hintUsed:true}),{day:'2026-12-08'});
  profile=recordPinyinResult(profile,result({correct:false,timeout:true,spellingCorrect:false,toneCorrect:false}),{day:'2026-12-09'});
  const lane=profile.items.ma1.reading;assert.equal(lane.hints,1);assert.equal(lane.timeouts,1);assert.equal(lane.unassistedCorrect,0);assert.equal(lane.spellingErrors,1);assert.equal(lane.toneErrors,1);assert.equal(lane.mastered,false);
  assert.equal(getPinyinReviewItems(profile,bank,{day:'2026-12-09'})[0].item.id,'ma1');
});
test('listening-only variants can reach delayed confirmation using their actual required direction',()=>{
  let profile=emptyPinyinProfile();
  for(const day of ['2026-12-08','2026-12-09'])profile=recordPinyinResult(profile,result({itemId:'ma2',direction:'listening',requiredDirections:['listening']}),{day});
  assert.equal(pinyinItemMastery(profile,bank[1]).mastered,true);assert.equal(pinyinItemMastery(profile,'ma2').mastered,true);assert.equal(pinyinItemMastery(profile,'ma2').reading,false);
  const store=storage();savePinyinProfile(store,profile);profile=loadPinyinProfile(store);assert.equal(pinyinItemMastery(profile,'ma2').mastered,true);
});
test('review is selected on opening by calendar day, including month boundaries, without notifications',()=>{
  let profile=recordPinyinResult(emptyPinyinProfile(),result(),{day:'2026-12-31'});
  assert.equal(profile.items.ma1.reading.nextReviewDay,'2027-01-01');assert.equal(getPinyinReviewItems(profile,bank,{day:'2026-12-31'}).length,0);
  const due=getPinyinReviewItems(profile,bank,{day:'2027-01-01'});assert.equal(due.length,1);assert.deepEqual(due[0].directions,['reading']);
  assert.throws(()=>recordPinyinResult(profile,result(),{day:'2026-02-30'}),/date/);
});
test('profile round-trip preserves learning and corrupted or denied storage falls back safely',()=>{
  const store=storage();let profile=recordPinyinResult(emptyPinyinProfile(),result(),{day:'2026-12-08'});profile=completePinyinTest(profile,completed());
  savePinyinProfile(store,profile);assert.deepEqual(loadPinyinProfile(store),profile);
  store.setItem(PINYIN_PROFILE_KEY,'{bad');assert.deepEqual(loadPinyinProfile(store),emptyPinyinProfile());assert.deepEqual(loadPinyinProfile(null),emptyPinyinProfile());
  assert.equal(savePinyinProfile({setItem(){throw Error('quota');}},profile),false);
  store.setItem(PINYIN_SETTINGS_KEY,JSON.stringify({questionSeconds:-1,choiceSeconds:Infinity,sound:'yes'}));assert.deepEqual(loadPinyinSettings(store),{questionSeconds:10,choiceSeconds:5,sound:true,readingHints:true});
});
