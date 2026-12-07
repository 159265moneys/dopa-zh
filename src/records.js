import {MODES} from './learning.js';
import {STAGE_COUNT,STAGE_MANIFEST_VERSION} from './stages.js';

export const PROFILE_KEY='zh-rush-profile-v3';
export const LEGACY_PROFILE_KEY='zh-rush-profile-v2';
export const EXAM_PASS_SCORE=10000;
const ACTIVITIES=['main','stage','exam','endless'];
const number=value=>Number.isFinite(value)&&value>=0?Math.floor(value):0;
const modeId=value=>Object.hasOwn(MODES,value)?value:'zh-ja';
const totals=()=>({plays:0,completed:0,correct:0,answered:0,maxCombo:0,bestRound:0});
const modeStats=()=>({best:0,totals:totals()});
const isStage=value=>Number.isInteger(value)&&value>=1&&value<=STAGE_COUNT;
const isLevel=value=>Number.isInteger(value)&&value>=0&&value<=STAGE_COUNT;
const scopeKey=record=>`${record.activity}:${record.stageId??'-'}:${record.level??'-'}:${record.mode}`;
export function rankForScore(score) {
  return score>=40000?['SSS','ABSOLUTE LEGEND']:score>=20000?['SS','RAINBOW HERO']:score>=10000?['S','RUSH MASTER']:score>=5000?['A','SHARP SHOOTER']:score>=2000?['B','NICE SHOT!']:['C','KEEP SHOOTING!'];
}
export function emptyProfile() {
  return {version:3,curriculumVersion:STAGE_MANIFEST_VERSION,best:0,totals:totals(),history:[],byMode:Object.fromEntries(Object.keys(MODES).map(mode=>[mode,modeStats()])),scopes:{},clearedStages:[]};
}
function sanitizeClears(values) {
 const set=new Set(Array.isArray(values)?values:[]),result=[];
 for(let id=1;id<=STAGE_COUNT&&set.has(id);id++)result.push(id);
 return result;
}
export function getProgress(profile) {
 const clearedCount=sanitizeClears(profile?.clearedStages).length;
 return {clearedCount,unlockedCount:Math.min(STAGE_COUNT,clearedCount+1),clearedStages:sanitizeClears(profile?.clearedStages)};
}
function normalizeRecord(record) {
 if(!record||typeof record!=='object')return null;
 const activity=record.activity??'main';
 return {...record,activity,stageId:['stage','exam'].includes(activity)?record.stageId:null,level:activity==='endless'?record.level:null,
   streak:activity==='endless'?(record.streak??record.maxCombo):0};
}
function validRecord(record) {
  if(!record||typeof record.id!=='string'||!record.id.length||!ACTIVITIES.includes(record.activity))return false;
  if(record.activity==='exam'?record.mode!=='mixed':!Object.hasOwn(MODES,record.mode))return false;
  if(['stage','exam'].includes(record.activity)&&!isStage(record.stageId))return false;
  if(record.activity==='endless'&&(!isLevel(record.level)||!['assemble','kana'].includes(record.mode)||record.score!==0||record.streak!==record.maxCombo))return false;
  return Number.isFinite(record.date)&&Math.abs(record.date)<=8.64e15&&typeof record.completed==='boolean'&&
    ['score','correct','answered','maxCombo','bestRound','seconds','streak'].every(key=>Number.isFinite(record[key])&&record[key]>=0)&&
    record.correct<=record.answered&&record.bestRound<=5&&
    (record.activity==='endless'||record.seconds<=100)&&Array.isArray(record.mistakes)&&
    record.mistakes.every(m=>m&&['word','meaning','example'].every(key=>typeof m[key]==='string'));
}
function mergeTotals(existing,stored) {
  const result={...existing};
  for(const key of Object.keys(result))result[key]=Math.max(result[key],number(stored?.[key]));
  result.completed=Math.min(result.completed,result.plays);result.correct=Math.min(result.correct,result.answered);
  result.bestRound=Math.min(5,result.bestRound);return result;
}
function mergeStats(existing,stored) {return {best:Math.max(existing?.best||0,number(stored?.best)),totals:mergeTotals(existing?.totals||totals(),stored?.totals)};}
function validScope(key) {
 const [activity,stage,level,mode,...extra]=key.split(':');if(extra.length||!ACTIVITIES.includes(activity))return false;
 if(activity==='exam')return isStage(Number(stage))&&level==='-'&&mode==='mixed';
 if(!Object.hasOwn(MODES,mode))return false;
 if(activity==='main')return stage==='-'&&level==='-';
 if(activity==='stage')return isStage(Number(stage))&&level==='-';
 return stage==='-'&&isLevel(Number(level))&&['assemble','kana'].includes(mode);
}
export function loadProfile(storage) {
  let profile=emptyProfile();
  try {
    const raw=storage.getItem(PROFILE_KEY)??storage.getItem(LEGACY_PROFILE_KEY);
    const data=JSON.parse(raw||'null');
    if(!data||![2,3].includes(data.version))return profile;
    if(data.version===3)profile.clearedStages=sanitizeClears(data.clearedStages);
    const seen=new Set();
    const history=Array.isArray(data.history)?data.history.map(normalizeRecord).filter(record=>{
      if(!validRecord(record)||seen.has(record.id))return false;seen.add(record.id);return true;
    }).slice(0,50):[];
    for(const record of [...history].reverse())profile=appendRecord(profile,record);
    if(data.version===3&&data.scopes&&typeof data.scopes==='object')for(const [key,stats] of Object.entries(data.scopes)) {
      if(validScope(key))profile.scopes[key]=mergeStats(profile.scopes[key],stats);
    }
    for(const mode of Object.keys(MODES)) {
      const key=`main:-:-:${mode}`;
      profile.byMode[mode]=mergeStats(profile.byMode[mode],data.byMode?.[mode]);
      profile.byMode[mode]=mergeStats(profile.byMode[mode],profile.scopes[key]);
      // Do not create empty scopes merely by loading a profile.
      if(profile.byMode[mode].totals.plays||profile.byMode[mode].best)profile.scopes[key]=mergeStats(profile.scopes[key],profile.byMode[mode]);
    }
    profile.best=Math.max(...Object.values(profile.byMode).map(stats=>stats.best));
    profile.totals=mergeTotals(profile.totals,data.totals);
  } catch {}
  return profile;
}
function snapshotMistake(m) {
  const word=typeof m.hanzi==='string'?m.hanzi:String(m.word??'');
  return {id:String(m.id??word),mode:modeId(m.mode),senseId:typeof m.senseId==='string'?m.senseId:'',word,hanzi:word,pinyin:typeof m.pinyin==='string'?m.pinyin:'',
    meaning:typeof m.meaning==='string'?m.meaning:'',example:typeof m.example==='string'?m.example:'',
    meanings:Array.isArray(m.meanings)?m.meanings.filter(v=>typeof v==='string'):[],
    kanaAnswers:Array.isArray(m.kanaAnswers)?m.kanaAnswers.filter(v=>typeof v==='string'):[],
    expected:typeof m.expected==='string'?m.expected:'',selected:typeof m.selected==='string'?m.selected:null};
}
export function createRecord(game,{completed=true,now=Date.now(),id=`${now}-${Math.random().toString(36).slice(2,10)}`}={}) {
  const activity=ACTIVITIES.includes(game.activity)?game.activity:'main';
  const mode=activity==='exam'?'mixed':modeId(game.initialMode??game.mode);
  const elapsed=activity==='endless'?Math.max(0,game.elapsedSeconds||0):Math.min(100,Math.max(0,100-game.remaining));
  return {id,date:now,completed:activity==='exam'?Boolean(completed&&game.remaining<=0):completed,mode,activity,stageId:['stage','exam'].includes(activity)?game.stageId:null,level:activity==='endless'?game.level:null,
    difficulty:'Chinese',score:activity==='endless'?0:number(game.score),streak:activity==='endless'?number(game.maxCombo):0,
    correct:number(game.correct),answered:number(game.answered),maxCombo:number(game.maxCombo),
    bestRound:number(game.bestRound),seconds:Math.round(elapsed*10)/10,
    mistakes:[...new Map((game.mistakes||[]).map(snapshotMistake).map(m=>[`${m.id}|${m.pinyin}|${m.mode}`,m])).values()]};
}
function addTotals(t,record) {
  return {plays:t.plays+1,completed:t.completed+Number(record.completed),correct:t.correct+record.correct,
    answered:t.answered+record.answered,maxCombo:Math.max(t.maxCombo,record.maxCombo),bestRound:Math.max(t.bestRound,record.bestRound)};
}
export function appendRecord(profile,record) {
  if(!validRecord(record))throw new TypeError('Invalid Chinese learning record');
  if(profile.history.some(r=>r.id===record.id))return profile;
  const key=scopeKey(record),previous=profile.scopes[key]||modeStats();
  const stats={best:Math.max(previous.best,record.activity==='endless'?record.streak:record.score),totals:addTotals(previous.totals,record)};
  const result={...profile,version:3,history:[record,...profile.history].slice(0,50),scopes:{...profile.scopes,[key]:stats},clearedStages:[...profile.clearedStages]};
  if(record.activity==='main') {
    result.best=Math.max(profile.best,record.score);result.totals=addTotals(profile.totals,record);
    result.byMode={...profile.byMode,[record.mode]:stats};
  }
  const progress=getProgress(profile);
  if(record.activity==='exam'&&record.completed&&record.seconds===100&&record.score>=EXAM_PASS_SCORE&&record.stageId===progress.clearedCount+1)result.clearedStages.push(record.stageId);
  return result;
}
export function selectModeProfile(profile,mode,{activity='main',stageId=null,level=null}={}) {
  const desiredMode=activity==='exam'?'mixed':Object.hasOwn(MODES,mode)?mode:null;
  const matches=record=>record.activity===activity&&(!desiredMode||record.mode===desiredMode)&&
    (stageId===null||record.stageId===stageId)&&(level===null||record.level===level);
  const result={best:0,totals:totals(),history:profile.history.filter(matches)};
  for(const [key,stats] of Object.entries(profile.scopes)) {
    const [a,s,l,m]=key.split(':');if(!matches({activity:a,stageId:s==='-'?null:Number(s),level:l==='-'?null:Number(l),mode:m}))continue;
    result.best=Math.max(result.best,stats.best);
    for(const field of Object.keys(result.totals))result.totals[field]=['maxCombo','bestRound'].includes(field)?Math.max(result.totals[field],stats.totals[field]):result.totals[field]+stats.totals[field];
  }
  return result;
}
export function saveProfile(storage,profile) {
  try{storage.setItem(PROFILE_KEY,JSON.stringify(profile));return true;}catch{return false;}
}
