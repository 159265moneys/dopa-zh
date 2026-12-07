import {MODES} from './learning.js';

export const PROFILE_KEY='zh-rush-profile-v2';
const number=value=>Number.isFinite(value)&&value>=0?Math.floor(value):0;
const modeId=value=>Object.hasOwn(MODES,value)?value:'zh-ja';
const totals=()=>({plays:0,completed:0,correct:0,answered:0,maxCombo:0,bestRound:0});
const modeStats=()=>({best:0,totals:totals()});
export function rankForScore(score) {
  return score>=40000?['SSS','ABSOLUTE LEGEND']:score>=20000?['SS','RAINBOW HERO']:score>=10000?['S','RUSH MASTER']:score>=5000?['A','SHARP SHOOTER']:score>=2000?['B','NICE SHOT!']:['C','KEEP SHOOTING!'];
}
export function emptyProfile() {
  return {version:2,best:0,totals:totals(),history:[],byMode:Object.fromEntries(Object.keys(MODES).map(mode=>[mode,modeStats()]))};
}
function validRecord(record) {
  return record&&typeof record.id==='string'&&record.id.length>0&&Object.hasOwn(MODES,record.mode)&&
    Number.isFinite(record.date)&&Math.abs(record.date)<=8.64e15&&typeof record.completed==='boolean'&&
    ['score','correct','answered','maxCombo','bestRound','seconds'].every(key=>Number.isFinite(record[key])&&record[key]>=0)&&
    record.correct<=record.answered&&record.bestRound<=5&&record.seconds<=100&&Array.isArray(record.mistakes)&&
    record.mistakes.every(m=>m&&['word','meaning','example'].every(key=>typeof m[key]==='string'));
}
function mergeTotals(existing,stored) {
  const result={...existing};
  for(const key of Object.keys(result))result[key]=Math.max(result[key],number(stored?.[key]));
  result.completed=Math.min(result.completed,result.plays);result.correct=Math.min(result.correct,result.answered);
  result.bestRound=Math.min(5,result.bestRound);return result;
}
export function loadProfile(storage) {
  let profile=emptyProfile();
  try {
    const data=JSON.parse(storage.getItem(PROFILE_KEY)||'null');
    if(!data||data.version!==2)return profile;
    const seen=new Set();
    const history=Array.isArray(data.history)?data.history.filter(record=>{
      if(!validRecord(record)||seen.has(record.id))return false;seen.add(record.id);return true;
    }).slice(0,50):[];
    for(const record of [...history].reverse())profile=appendRecord(profile,record);
    for(const mode of Object.keys(MODES)) {
      profile.byMode[mode].best=Math.max(profile.byMode[mode].best,number(data.byMode?.[mode]?.best));
      profile.byMode[mode].totals=mergeTotals(profile.byMode[mode].totals,data.byMode?.[mode]?.totals);
    }
    profile.best=Math.max(...Object.values(profile.byMode).map(stats=>stats.best));
    profile.totals=mergeTotals(profile.totals,data.totals);
  } catch {}
  // The former prototype used TOEIC data and different timers. Never import its scores.
  return profile;
}
function snapshotMistake(m) {
  const word=typeof m.hanzi==='string'?m.hanzi:String(m.word??'');
  return {id:String(m.id??word),word,hanzi:word,pinyin:typeof m.pinyin==='string'?m.pinyin:'',
    meaning:typeof m.meaning==='string'?m.meaning:'',example:typeof m.example==='string'?m.example:'',
    meanings:Array.isArray(m.meanings)?m.meanings.filter(v=>typeof v==='string'):[],
    kanaAnswers:Array.isArray(m.kanaAnswers)?m.kanaAnswers.filter(v=>typeof v==='string'):[],
    expected:typeof m.expected==='string'?m.expected:'',selected:typeof m.selected==='string'?m.selected:null};
}
export function createRecord(game,{completed=true,now=Date.now(),id=`${now}-${Math.random().toString(36).slice(2,10)}`}={}) {
  const mode=modeId(game.mode);
  return {id,date:now,completed,mode,difficulty:'Chinese',score:number(game.score),
    correct:number(game.correct),answered:number(game.answered),maxCombo:number(game.maxCombo),
    bestRound:number(game.bestRound),seconds:Math.round(Math.min(100,Math.max(0,100-game.remaining))*10)/10,
    mistakes:[...new Map((game.mistakes||[]).map(snapshotMistake).map(m=>[`${m.id}|${m.pinyin}`,m])).values()]};
}
function addTotals(t,record) {
  return {plays:t.plays+1,completed:t.completed+Number(record.completed),correct:t.correct+record.correct,
    answered:t.answered+record.answered,maxCombo:Math.max(t.maxCombo,record.maxCombo),bestRound:Math.max(t.bestRound,record.bestRound)};
}
export function appendRecord(profile,record) {
  if(!validRecord(record))throw new TypeError('Invalid Chinese learning record');
  if(profile.history.some(r=>r.id===record.id))return profile;
  const previous=profile.byMode[record.mode]||modeStats();
  return {version:2,best:Math.max(profile.best,record.score),totals:addTotals(profile.totals,record),
    history:[record,...profile.history].slice(0,50),byMode:{...profile.byMode,
      [record.mode]:{best:Math.max(previous.best,record.score),totals:addTotals(previous.totals,record)}}};
}
export function selectModeProfile(profile,mode) {
  if(!Object.hasOwn(MODES,mode))return {best:profile.best,totals:profile.totals,history:profile.history};
  const stats=profile.byMode[mode]||modeStats();
  return {best:stats.best,totals:stats.totals,history:profile.history.filter(record=>record.mode===mode)};
}
export function saveProfile(storage,profile) {
  try{storage.setItem(PROFILE_KEY,JSON.stringify(profile));return true;}catch{return false;}
}
