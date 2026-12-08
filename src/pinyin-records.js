/** Independent local profile. Calendar review is selected only when the app is
 * opened; this module starts no timers, notifications, or background jobs.
 * recordPinyinResult(profile,result,{day?,now?}) and completePinyinTest(profile,
 * session,{now?}) return new profiles. savePinyinCheckpoint(profile,session)
 * returns a profile; persist it with savePinyinProfile(storage,profile).
 */
export const PINYIN_PROFILE_KEY='zh-pinyin-profile-v1';
export const PINYIN_SETTINGS_KEY='zh-pinyin-settings-v1';
export const PINYIN_PROFILE_VERSION=1;
export const PINYIN_DEFAULT_SETTINGS=Object.freeze({questionSeconds:10,choiceSeconds:5,sound:true,readingHints:true});
const DIRECTIONS=['reading','listening','sound'];
const copy=value=>JSON.parse(JSON.stringify(value));
const safeId=value=>typeof value==='string'&&value.length>0&&value.length<200&&!['__proto__','prototype','constructor'].includes(value);
const count=value=>Number.isFinite(value)&&value>=0?Math.floor(value):0;
const stage=value=>Number.isInteger(value)&&value>=1&&value<=20;
export function pinyinDay(now=Date.now()) {const d=new Date(now);if(!Number.isFinite(d.getTime()))throw new RangeError('Invalid date');return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function validDay(day){if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;const date=new Date(`${day}T00:00:00Z`);return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===day;}
function addDays(day,days){const date=new Date(`${day}T00:00:00Z`);date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);}
const blankLane=()=>({attempts:0,correct:0,unassistedCorrect:0,hints:0,timeouts:0,spellingErrors:0,toneErrors:0,successDays:[],lastDay:null,nextReviewDay:null,mastered:false});
export function emptyPinyinProfile(){return {version:1,clearedStages:[],items:{},checkpoints:{},testHistory:[]};}
export function getPinyinProgress(profile,{stageCount=20}={}) {
  if(!Number.isInteger(stageCount)||stageCount<1||stageCount>20)throw new RangeError('Invalid stage count');
  const clears=new Set(profile?.clearedStages||[]),clearedStages=[];
  for(let id=1;id<=stageCount&&clears.has(id);id++)clearedStages.push(id);
  return {clearedCount:clearedStages.length,unlockedCount:Math.min(stageCount,clearedStages.length+1),clearedStages};
}
export function isPinyinStageUnlocked(profile,stageId){return stage(stageId)&&stageId<=getPinyinProgress(profile).unlockedCount;}
export function recordPinyinResult(profile,result,{now=Date.now(),day=pinyinDay(now)}={}) {
  if(!validDay(day))throw new RangeError('Invalid review date');
  if(!result||!safeId(result.itemId)||!DIRECTIONS.includes(result.direction)||typeof result.correct!=='boolean')throw new TypeError('Invalid pinyin result');
  const next=copy(profile),lanes=next.items[result.itemId]??{},old=lanes[result.direction]??blankLane(),lane={...old,successDays:[...old.successDays]};
  lane.attempts++;lane.correct+=Number(result.correct);lane.hints+=Number(Boolean(result.hintUsed));lane.timeouts+=Number(Boolean(result.timeout));
  lane.spellingErrors+=Number(result.spellingCorrect===false);lane.toneErrors+=Number(result.toneCorrect===false);lane.lastDay=day;
  if(result.correct&&!result.hintUsed&&!result.timeout){
    lane.unassistedCorrect++;
    if(!lane.successDays.includes(day))lane.successDays.push(day);
    lane.successDays.sort();lane.successDays=lane.successDays.slice(-6);
    const interval=[1,3,7,14,30,60][Math.min(5,lane.successDays.length-1)];lane.nextReviewDay=addDays(day,interval);
    lane.mastered=lane.successDays.length>=2;
  }else{lane.successDays=[];lane.nextReviewDay=day;lane.mastered=false;}
  const required=Array.isArray(result.requiredDirections)?[...new Set(result.requiredDirections.filter(direction=>DIRECTIONS.includes(direction)))]:null;
  next.items[result.itemId]={...lanes,...(required?.length?{requiredDirections:required}:{}),[result.direction]:lane};return next;
}
export function getPinyinReviewItems(profile,items,{now=Date.now(),day=pinyinDay(now),directions=['reading','listening'],limit=Infinity}={}) {
  if(!validDay(day))throw new RangeError('Invalid review date');
  return items.map(item=>({item,directions:directions.filter(direction=>{const lane=profile.items?.[item.id]?.[direction];return lane&&validDay(lane.nextReviewDay)&&lane.nextReviewDay<=day;})})).filter(entry=>entry.directions.length).sort((a,b)=>{
    const due=entry=>Math.min(...entry.directions.map(direction=>Date.parse(profile.items[entry.item.id][direction].nextReviewDay)));
    return due(a)-due(b)||a.item.id.localeCompare(b.item.id);
  }).slice(0,Math.max(0,limit));
}
export function pinyinItemMastery(profile,itemOrId) {
  const itemId=typeof itemOrId==='object'?itemOrId.id:itemOrId,lanes=profile.items?.[itemId]||{};
  const required=(typeof itemOrId==='object'?itemOrId.requiredDirections:null)??lanes.requiredDirections??['reading','listening'];
  return {reading:Boolean(lanes.reading?.mastered),listening:Boolean(lanes.listening?.mastered),sound:Boolean(lanes.sound?.mastered),mastered:Array.isArray(required)&&required.length>0&&required.every(direction=>DIRECTIONS.includes(direction)&&lanes[direction]?.mastered)};
}
export function savePinyinCheckpoint(profile,session) {
  const snapshot=typeof session?.snapshot==='function'?session.snapshot():session;
  if(!snapshot||snapshot.version!==1||snapshot.activity!=='test'||!isPinyinStageUnlocked(profile,snapshot.stageId))throw new TypeError('Invalid or locked test checkpoint');
  const next=copy(profile);next.checkpoints[snapshot.stageId]=copy(snapshot);return next;
}
export function getPinyinCheckpoint(profile,stageId){const checkpoint=profile.checkpoints?.[stageId];return checkpoint?copy(checkpoint):null;}
export function completePinyinTest(profile,session,{now=Date.now()}={}) {
  const snapshot=typeof session?.snapshot==='function'?session.snapshot():session;
  if(!snapshot||snapshot.activity!=='test'||!snapshot.complete||!stage(snapshot.stageId)||!isPinyinStageUnlocked(profile,snapshot.stageId))return profile;
  if(!Array.isArray(snapshot.passed)||!snapshot.passed.length||!Array.isArray(snapshot.directions)||snapshot.directions.length!==2||!['reading','listening'].every(d=>snapshot.directions.includes(d)))return profile;
  const pairs=new Map();
  for(const key of snapshot.passed){if(typeof key!=='string')return profile;const [id,direction,...extra]=key.split('\u0000');if(extra.length||!safeId(id)||!['reading','listening'].includes(direction))return profile;const set=pairs.get(id)||new Set();set.add(direction);pairs.set(id,set);}
  if(new Set(snapshot.passed).size!==snapshot.passed.length||snapshot.queue?.length)return profile;
  // Session's validated required set is available on the live object; a restored
  // checkpoint must be reconstructed through PinyinSession before completion.
  if(!Array.isArray(session.required)||session.required.length!==snapshot.passed.length||session.required.some(task=>!snapshot.passed.includes(task.key)))return profile;
  const next=copy(profile),progress=getPinyinProgress(profile);
  if(snapshot.stageId===progress.clearedCount+1)next.clearedStages.push(snapshot.stageId);
  delete next.checkpoints[snapshot.stageId];
  next.testHistory=[{stageId:snapshot.stageId,date:Number.isFinite(now)?now:Date.now(),checks:snapshot.passed.length,answered:snapshot.answered,seconds:snapshot.elapsedSeconds},...next.testHistory].slice(0,50);return next;
}
function sanitizeLane(value) {
  if(!value||typeof value!=='object')return null;const lane=blankLane();
  for(const key of ['attempts','correct','unassistedCorrect','hints','timeouts','spellingErrors','toneErrors'])lane[key]=count(value[key]);
  lane.correct=Math.min(lane.correct,lane.attempts);lane.unassistedCorrect=Math.min(lane.unassistedCorrect,lane.correct);
  for(const key of ['hints','timeouts','spellingErrors','toneErrors'])lane[key]=Math.min(lane[key],lane.attempts);
  lane.successDays=[...new Set(Array.isArray(value.successDays)?value.successDays.filter(validDay):[])].sort().slice(-6);
  lane.lastDay=validDay(value.lastDay)?value.lastDay:null;lane.nextReviewDay=validDay(value.nextReviewDay)?value.nextReviewDay:null;
  lane.mastered=lane.successDays.length>=2&&lane.unassistedCorrect>=2;return lane;
}
export function loadPinyinProfile(storage) {
  const clean=emptyPinyinProfile();
  try{
    const raw=JSON.parse(storage.getItem(PINYIN_PROFILE_KEY)||'null');if(!raw||raw.version!==1)return clean;
    clean.clearedStages=getPinyinProgress(raw).clearedStages;
    for(const [id,lanes] of Object.entries(raw.items||{}))if(safeId(id)&&lanes&&typeof lanes==='object'){
      const entry={};for(const direction of DIRECTIONS){const lane=sanitizeLane(lanes[direction]);if(lane)entry[direction]=lane;}
      const required=Array.isArray(lanes.requiredDirections)?[...new Set(lanes.requiredDirections.filter(direction=>DIRECTIONS.includes(direction)))]:[];
      if(required.length)entry.requiredDirections=required;if(Object.keys(entry).length)clean.items[id]=entry;
    }
    for(const [key,snapshot] of Object.entries(raw.checkpoints||{}))if(stage(Number(key))&&isPinyinStageUnlocked(clean,Number(key))&&snapshot?.version===1&&snapshot.activity==='test'&&snapshot.stageId===Number(key)&&typeof snapshot.signature==='string')clean.checkpoints[key]=copy(snapshot);
    clean.testHistory=(Array.isArray(raw.testHistory)?raw.testHistory:[]).filter(r=>r&&stage(r.stageId)&&Number.isFinite(r.date)&&Number.isFinite(r.seconds)&&r.seconds>=0&&Number.isInteger(r.checks)&&r.checks>0&&Number.isInteger(r.answered)&&r.answered>=r.checks).slice(0,50).map(r=>({stageId:r.stageId,date:r.date,seconds:r.seconds,checks:r.checks,answered:r.answered}));
  }catch{}
  return clean;
}
export function savePinyinProfile(storage,profile){try{storage.setItem(PINYIN_PROFILE_KEY,JSON.stringify(profile));return true;}catch{return false;}}
export function loadPinyinSettings(storage) {
  try{const value=JSON.parse(storage.getItem(PINYIN_SETTINGS_KEY)||'null');return {questionSeconds:Number.isFinite(value?.questionSeconds)&&value.questionSeconds>=1&&value.questionSeconds<=120?value.questionSeconds:10,choiceSeconds:Number.isFinite(value?.choiceSeconds)&&value.choiceSeconds>=1&&value.choiceSeconds<=120?value.choiceSeconds:5,sound:typeof value?.sound==='boolean'?value.sound:true,readingHints:typeof value?.readingHints==='boolean'?value.readingHints:true};}catch{return {...PINYIN_DEFAULT_SETTINGS};}
}
export function savePinyinSettings(storage,settings){try{storage.setItem(PINYIN_SETTINGS_KEY,JSON.stringify(settings));return true;}catch{return false;}}
