export const PINYIN_WORD_PROFILE_KEY='zh-pinyin-words-profile-v1';
const modes=['reading','listening'];
const validStage=n=>Number.isInteger(n)&&n>=1&&n<=20;
const n=value=>Number.isFinite(value)&&value>=0?Math.floor(value):0;
const safeId=id=>typeof id==='string'&&id.length>0&&id.length<250&&!['__proto__','constructor','prototype'].includes(id);
export const emptyPinyinWordProfile=()=>({version:1,history:[],byWord:{},best:{}});
const recordKey=r=>`${r.stageId}:${r.mode}:${r.scope}`;
const better=(a,b)=>!a||b.unassisted/b.total>a.unassisted/a.total||b.unassisted/b.total===a.unassisted/a.total&&(b.total>a.total||b.total===a.total&&b.date>a.date);
const validRecord=r=>r&&safeId(r.id)&&validStage(r.stageId)&&modes.includes(r.mode)&&['new','all','review'].includes(r.scope)&&Number.isFinite(r.date)&&r.date>=0&&Number.isInteger(r.total)&&r.total>0&&r.total<=100&&Number.isInteger(r.correct)&&r.correct>=0&&r.correct<=r.total&&Number.isInteger(r.unassisted)&&r.unassisted>=0&&r.unassisted<=r.correct&&typeof r.completed==='boolean'&&Number.isFinite(r.seconds)&&r.seconds>=0&&Array.isArray(r.mistakeIds)&&r.mistakeIds.every(safeId);
export function loadPinyinWordProfile(storage){
  const profile=emptyPinyinWordProfile();
  try{
    const saved=JSON.parse(storage?.getItem(PINYIN_WORD_PROFILE_KEY)||'null');if(saved?.version!==1)return profile;
    profile.history=(Array.isArray(saved.history)?saved.history:[]).filter(validRecord).slice(0,30).map(r=>({...r,mistakeIds:[...r.mistakeIds]}));
    for(const record of [...profile.history,...Object.values(saved.best||{})])if(validRecord(record)&&record.completed&&better(profile.best[recordKey(record)],record))profile.best[recordKey(record)]={...record,mistakeIds:[...record.mistakeIds]};
    for(const [id,value] of Object.entries(saved.byWord||{}))if(safeId(id)&&value&&typeof value==='object'){
      const entry={};for(const mode of modes)if(value[mode]&&typeof value[mode]==='object'){const old=value[mode];const attempts=n(old.attempts),correct=Math.min(attempts,n(old.correct));entry[mode]={attempts,correct,unassisted:Math.min(correct,n(old.unassisted)),lastCorrect:old.lastCorrect===true};}if(Object.keys(entry).length)profile.byWord[id]=entry;
    }
  }catch{}
  return profile;
}
export function savePinyinWordProfile(storage,profile){try{storage.setItem(PINYIN_WORD_PROFILE_KEY,JSON.stringify(profile));return true;}catch{return false;}}
export function recordPinyinWordQuiz(profile,{stageId,mode,scope='new',answers,seconds=0,completed=true},{now=Date.now(),id=`${now}-${Math.random().toString(36).slice(2,9)}`}={}){
  if(!validStage(stageId)||!modes.includes(mode)||!['new','all','review'].includes(scope)||!Array.isArray(answers)||!answers.length||answers.length>100||answers.some(a=>!safeId(a.itemId)||typeof a.correct!=='boolean')||!Number.isFinite(seconds)||seconds<0)throw new TypeError('Invalid linked-word quiz');
  if(profile.history.some(r=>r.id===id))return profile;
  const byWord={...profile.byWord};
  for(const result of answers){const entry={...(byWord[result.itemId]||{})},previous=entry[mode]||{attempts:0,correct:0,unassisted:0,lastCorrect:false};entry[mode]={attempts:previous.attempts+1,correct:previous.correct+Number(result.correct),unassisted:previous.unassisted+Number(result.correct&&!result.hintUsed),lastCorrect:result.correct&&!result.hintUsed};byWord[result.itemId]=entry;}
  const record={id,date:now,stageId,mode,scope,total:answers.length,correct:answers.filter(a=>a.correct).length,unassisted:answers.filter(a=>a.correct&&!a.hintUsed).length,seconds:Math.round(seconds*10)/10,completed:Boolean(completed),mistakeIds:[...new Set(answers.filter(a=>!a.correct||a.hintUsed).map(a=>a.itemId))]};
  const best={...profile.best};if(record.completed&&better(best[recordKey(record)],record))best[recordKey(record)]=record;
  return {version:1,byWord,best,history:[record,...profile.history].slice(0,30)};
}
export function getPinyinWordBest(profile,{stageId,mode,scope='new'}){
  return profile.best?.[`${stageId}:${mode}:${scope}`]||profile.history.filter(r=>r.stageId===stageId&&r.mode===mode&&r.scope===scope&&r.completed).sort((a,b)=>b.unassisted/b.total-a.unassisted/a.total||b.total-a.total||b.date-a.date)[0]||null;
}
