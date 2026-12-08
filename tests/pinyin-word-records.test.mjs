import test from 'node:test';
import assert from 'node:assert/strict';
import {PINYIN_WORD_PROFILE_KEY,emptyPinyinWordProfile,loadPinyinWordProfile,savePinyinWordProfile,recordPinyinWordQuiz,getPinyinWordBest} from '../src/pinyin-word-records.js';
const memory=()=>{const data=new Map();return{data,getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)}};
const quiz=(overrides={})=>({stageId:1,mode:'reading',scope:'new',answers:[{itemId:'word-a',correct:true},{itemId:'word-b',correct:false}],seconds:8,completed:true,...overrides});
test('word practice saves to an independent key and does not touch either existing profile',()=>{
 const storage=memory();storage.setItem('zh-pinyin-profile-v1','pinyin');storage.setItem('zh-rush-profile-v3','words');
 const profile=recordPinyinWordQuiz(emptyPinyinWordProfile(),quiz(),{id:'a',now:1000});assert.equal(savePinyinWordProfile(storage,profile),true);
 assert.equal(storage.getItem('zh-pinyin-profile-v1'),'pinyin');assert.equal(storage.getItem('zh-rush-profile-v3'),'words');assert.ok(storage.getItem(PINYIN_WORD_PROFILE_KEY));assert.deepEqual(loadPinyinWordProfile(storage),profile);
});
test('reading, listening, stage and scope results remain distinct and hints are not unassisted successes',()=>{
 let profile=emptyPinyinWordProfile();profile=recordPinyinWordQuiz(profile,quiz(),{id:'a',now:1000});
 profile=recordPinyinWordQuiz(profile,quiz({mode:'listening',answers:[{itemId:'word-a',correct:true,hintUsed:true}]}),{id:'b',now:2000});
 assert.equal(getPinyinWordBest(profile,{stageId:1,mode:'reading'}).unassisted,1);assert.equal(getPinyinWordBest(profile,{stageId:1,mode:'listening'}).unassisted,0);assert.equal(getPinyinWordBest(profile,{stageId:2,mode:'reading'}),null);assert.equal(getPinyinWordBest(profile,{stageId:1,mode:'reading',scope:'all'}),null);
 assert.equal(profile.byWord['word-a'].reading.attempts,1);assert.equal(profile.byWord['word-a'].listening.lastCorrect,false);
});
test('duplicate result ids are idempotent and trimming history preserves word totals',()=>{
 let profile=emptyPinyinWordProfile();for(let i=0;i<40;i++)profile=recordPinyinWordQuiz(profile,quiz(),{id:String(i),now:1000+i});
 assert.equal(profile.history.length,30);assert.equal(profile.byWord['word-a'].reading.attempts,40);assert.equal(recordPinyinWordQuiz(profile,quiz(),{id:'39',now:2000}),profile);
 const storage=memory();savePinyinWordProfile(storage,profile);assert.deepEqual(loadPinyinWordProfile(storage),profile);
});
test('corrupt storage and invalid answers never create false success',()=>{
 const storage=memory();storage.setItem(PINYIN_WORD_PROFILE_KEY,'oops');assert.deepEqual(loadPinyinWordProfile(storage),emptyPinyinWordProfile());
 storage.setItem(PINYIN_WORD_PROFILE_KEY,JSON.stringify({version:1,history:[{id:'fake',stageId:1,mode:'reading',scope:'new',total:1,correct:99}]}));assert.equal(loadPinyinWordProfile(storage).history.length,0);
 assert.throws(()=>recordPinyinWordQuiz(emptyPinyinWordProfile(),quiz({answers:[{itemId:'__proto__',correct:true}]})),TypeError);
 assert.equal(savePinyinWordProfile({setItem(){throw Error('quota')}},emptyPinyinWordProfile()),false);
});
test('a best result survives removal from the 30-session history and a reload',()=>{
 let profile=recordPinyinWordQuiz(emptyPinyinWordProfile(),quiz({answers:[{itemId:'word-a',correct:true},{itemId:'word-b',correct:true}]}),{id:'best',now:1000});
 for(let i=0;i<40;i++)profile=recordPinyinWordQuiz(profile,quiz(),{id:`later-${i}`,now:2000+i});
 assert.equal(profile.history.some(r=>r.id==='best'),false);assert.equal(getPinyinWordBest(profile,{stageId:1,mode:'reading'}).id,'best');
 const storage=memory();savePinyinWordProfile(storage,profile);assert.equal(getPinyinWordBest(loadPinyinWordProfile(storage),{stageId:1,mode:'reading'}).id,'best');
});
