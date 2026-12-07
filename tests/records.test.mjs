import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProfile,loadProfile,createRecord,appendRecord,saveProfile,PROFILE_KEY} from '../src/records.js';
const memory=()=>{const data=new Map();return{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};};
const game={score:1200,correct:8,answered:10,maxCombo:6,bestRound:2,remaining:0,mistakes:[{word:'invoice',meaning:'請求書',example:'Please send the invoice.'},{word:'invoice',meaning:'請求書',example:'Please send the invoice.'}]};
test('results survive reload with all summary values and review words',()=>{
  const store=memory();const record=createRecord(game,{id:'one',now:1000});const profile=appendRecord(emptyProfile(),record);
  assert.equal(saveProfile(store,profile),true);const loaded=loadProfile(store);assert.deepEqual(loaded,profile);
  assert.equal(loaded.history[0].mistakes.length,1);assert.equal(loaded.history[0].seconds,100);assert.equal(loaded.totals.correct,8);
});
test('legacy best remains when upgrading without invented history',()=>{
  const store=memory();store.setItem('zh-rush-best','9000');const p=loadProfile(store);assert.equal(p.best,9000);assert.equal(p.history.length,0);assert.equal(p.totals.plays,0);
});
test('history retains 50 games while lifetime totals retain every game',()=>{
  let p=emptyProfile();for(let i=0;i<65;i++)p=appendRecord(p,createRecord(game,{id:String(i),now:1000+i,completed:i%2===0}));
  assert.equal(p.history.length,50);assert.equal(p.history[0].id,'64');assert.equal(p.totals.plays,65);assert.equal(p.totals.correct,520);assert.equal(p.totals.completed,33);
  assert.equal(appendRecord(p,p.history[0]).totals.plays,65);
});
test('retired games preserve elapsed time and snapshot without mutation',()=>{
  const g={...game,remaining:74.25,mistakes:[...game.mistakes]};const record=createRecord(g,{completed:false});g.mistakes.length=0;g.score=0;
  assert.equal(record.completed,false);assert.equal(record.seconds,25.8);assert.equal(record.score,1200);assert.equal(record.mistakes.length,1);
});
test('unavailable or corrupt storage never prevents playing',()=>{
  assert.deepEqual(loadProfile(undefined),emptyProfile());const store=memory();store.setItem(PROFILE_KEY,'{broken');assert.deepEqual(loadProfile(store),emptyProfile());
  assert.equal(saveProfile({setItem(){throw new Error('quota');}},emptyProfile()),false);
});
test('incomplete history entries are ignored while legacy best is preserved',()=>{
  const store=memory();store.setItem('zh-rush-best','9500');store.setItem(PROFILE_KEY,JSON.stringify({history:[{id:'bad',date:1000,score:200,mistakes:[]}]}));
  const p=loadProfile(store);assert.equal(p.history.length,0);assert.equal(p.best,9500);
  store.setItem(PROFILE_KEY,'broken');assert.equal(loadProfile(store).best,9500);
});
