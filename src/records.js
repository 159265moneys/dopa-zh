export const PROFILE_KEY = 'zh-rush-profile-v1';
const number = value => Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
export function rankForScore(score) {
  return score>=40000?['SSS','ABSOLUTE LEGEND']:score>=20000?['SS','RAINBOW HERO']:score>=10000?['S','RUSH MASTER']:score>=5000?['A','SHARP SHOOTER']:score>=2000?['B','NICE SHOT!']:['C','KEEP SHOOTING!'];
}
export function emptyProfile() {
  return {version:1,best:0,totals:{plays:0,completed:0,correct:0,answered:0,maxCombo:0,bestRound:0},history:[]};
}
export function loadProfile(storage) {
  const profile=emptyProfile();
  try {
    const data=JSON.parse(storage.getItem(PROFILE_KEY)||'null');
    if(data&&typeof data==='object') {
      profile.best=number(data.best);
      for(const key of Object.keys(profile.totals))profile.totals[key]=number(data.totals?.[key]);
      profile.history=Array.isArray(data.history)?data.history.filter(r=>
        r&&typeof r.id==='string'&&Number.isFinite(r.date)&&Math.abs(r.date)<=8.64e15&&
        ['score','correct','answered','maxCombo','bestRound','seconds'].every(key=>Number.isFinite(r[key])&&r[key]>=0)&&
        r.correct<=r.answered&&r.bestRound<=5&&r.seconds<=100&&Array.isArray(r.mistakes)&&
        r.mistakes.every(m=>m&&['word','meaning','example'].every(key=>typeof m[key]==='string'))
      ).slice(0,50):[];
    }
  } catch {}
  try{profile.best=Math.max(profile.best,number(Number(storage.getItem('zh-rush-best'))));}catch{}
  return profile;
}
export function createRecord(game,{completed=true,now=Date.now(),id=`${now}-${Math.random().toString(36).slice(2,10)}`}={}) {
  return {id,date:now,completed,difficulty:'TOEIC',score:number(game.score),
    correct:number(game.correct),answered:number(game.answered),maxCombo:number(game.maxCombo),
    bestRound:number(game.bestRound),seconds:Math.round(Math.max(0,100-game.remaining)*10)/10,
    mistakes:[...new Map(game.mistakes.map(m=>[m.word,{word:m.word,meaning:m.meaning,example:m.example}])).values()]};
}
export function appendRecord(profile,record) {
  if(profile.history.some(r=>r.id===record.id))return profile;
  const t=profile.totals;
  return {version:1,best:Math.max(profile.best,record.score),totals:{
    plays:t.plays+1,completed:t.completed+Number(record.completed),
    correct:t.correct+record.correct,answered:t.answered+record.answered,
    maxCombo:Math.max(t.maxCombo,record.maxCombo),bestRound:Math.max(t.bestRound,record.bestRound)
  },history:[record,...profile.history].slice(0,50)};
}
export function saveProfile(storage,profile) {
  try {storage.setItem(PROFILE_KEY,JSON.stringify(profile));storage.setItem('zh-rush-best',String(profile.best));return true;}catch{return false;}
}
