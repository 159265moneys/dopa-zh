import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProfile,loadProfile,createRecord,appendRecord,saveProfile,selectModeProfile,PROFILE_KEY} from '../src/records.js';
const memory=()=>{const data=new Map();return{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};};
const game={mode:'zh-ja',score:1200,correct:8,answered:10,maxCombo:6,bestRound:2,remaining:0,mistakes:[{id:'kan',word:'看',hanzi:'看',pinyin:'kàn',meaning:'読む／見る',example:'',kanaAnswers:['よむ','みる']},{id:'kan',word:'看',hanzi:'看',pinyin:'kàn',meaning:'読む／見る',example:'',kanaAnswers:['よむ','みる']}]};
test('results survive reload with mode, pronunciation, summary, and review words',()=>{
 const store=memory();const record=createRecord(game,{id:'one',now:1000});const profile=appendRecord(emptyProfile(),record);
 assert.equal(saveProfile(store,profile),true);const loaded=loadProfile(store);assert.deepEqual(loaded,profile);
 assert.equal(loaded.history[0].mistakes.length,1);assert.equal(loaded.history[0].seconds,100);assert.equal(loaded.totals.correct,8);assert.equal(loaded.history[0].mistakes[0].pinyin,'kàn');
});
test('different answer modes keep independent scores, totals, and filtered history',()=>{
 let profile=appendRecord(emptyProfile(),createRecord(game,{id:'a'}));
 profile=appendRecord(profile,createRecord({...game,mode:'assemble',score:5000,correct:4,answered:5},{id:'b'}));
 profile=appendRecord(profile,createRecord({...game,mode:'kana',score:800},{id:'c'}));
 assert.equal(selectModeProfile(profile,'zh-ja').best,1200);assert.equal(selectModeProfile(profile,'assemble').best,5000);
 assert.equal(selectModeProfile(profile,'ja-zh').best,0);assert.equal(selectModeProfile(profile,'kana').best,800);
 assert.equal(selectModeProfile(profile,'assemble').totals.correct,4);assert.deepEqual(selectModeProfile(profile,'assemble').history.map(r=>r.id),['b']);
 const store=memory();saveProfile(store,profile);assert.deepEqual(loadProfile(store),profile);
});
test('old prototype and TOEIC scores are never imported into Chinese mode rankings',()=>{
 const store=memory();store.setItem('dopa-best','99999');store.setItem('zh-rush-best','90000');store.setItem('zh-rush-profile-v1',JSON.stringify({best:90000,history:[]}));
 assert.deepEqual(loadProfile(store),emptyProfile());
});
test('history retains 50 games while lifetime mode totals retain every game',()=>{
 let p=emptyProfile();for(let i=0;i<65;i++)p=appendRecord(p,createRecord({...game,mode:i%2?'assemble':'zh-ja'},{id:String(i),now:1000+i,completed:i%2===0}));
 assert.equal(p.history.length,50);assert.equal(p.history[0].id,'64');assert.equal(p.totals.plays,65);assert.equal(p.totals.correct,520);assert.equal(p.totals.completed,33);
 assert.equal(selectModeProfile(p,'zh-ja').totals.plays,33);assert.equal(selectModeProfile(p,'assemble').totals.plays,32);
 assert.equal(appendRecord(p,p.history[0]).totals.plays,65);
 const store=memory();saveProfile(store,p);assert.deepEqual(loadProfile(store),p);
});
test('retired games preserve elapsed time and independent review snapshots',()=>{
 const g={...game,remaining:74.25,mistakes:[{...game.mistakes[0],kanaAnswers:['よむ','みる']}]};const record=createRecord(g,{completed:false});g.mistakes[0].kanaAnswers.length=0;g.mistakes.length=0;g.score=0;
 assert.equal(record.completed,false);assert.equal(record.seconds,25.8);assert.equal(record.score,1200);assert.equal(record.mistakes.length,1);assert.deepEqual(record.mistakes[0].kanaAnswers,['よむ','みる']);
});
test('unavailable, corrupt, and incomplete storage does not prevent playing',()=>{
 assert.deepEqual(loadProfile(undefined),emptyProfile());const store=memory();store.setItem(PROFILE_KEY,'{broken');assert.deepEqual(loadProfile(store),emptyProfile());
 assert.equal(saveProfile({setItem(){throw new Error('quota');}},emptyProfile()),false);
 store.setItem(PROFILE_KEY,JSON.stringify({version:2,history:[{id:'bad',date:1000,score:200,mistakes:[]}]}));assert.deepEqual(loadProfile(store),emptyProfile());
});
