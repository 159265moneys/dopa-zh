// Pure learning rules. No browser, audio, storage, or native platform dependency.
export const MODES = Object.freeze({
  'zh-ja': Object.freeze({id:'zh-ja',label:'中国語 → 日本語',kind:'choice',normalSeconds:7,rushSeconds:5}),
  'ja-zh': Object.freeze({id:'ja-zh',label:'日本語 → 中国語',kind:'choice',normalSeconds:7,rushSeconds:5}),
  assemble: Object.freeze({id:'assemble',label:'漢字組み立て',kind:'assemble',normalSeconds:15,rushSeconds:10,endlessSeconds:10}),
  kana: Object.freeze({id:'kana',label:'ひらがな回答',kind:'kana',normalSeconds:7,rushSeconds:5,endlessSeconds:5}),
});

export function getMode(mode='zh-ja') {
  if(!Object.hasOwn(MODES,mode))throw new RangeError(`Unknown learning mode: ${mode}`);
  return MODES[mode];
}
export function shuffle(values,random=Math.random) {
  const result=[...values];
  for(let i=result.length-1;i>0;i--) {
    const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}
export function normalizeKana(value) {
  return typeof value==='string'?value.normalize('NFKC').replace(/[ァ-ヶ]/gu,char=>String.fromCharCode(char.charCodeAt(0)-0x60)).replace(/\s+/gu,''):'';
}
export function normalizeHanzi(value) {
  return typeof value==='string'?value.normalize('NFKC').replace(/\s+/gu,''):'';
}
function uniqueStrings(values) {return [...new Set(values.filter(value=>typeof value==='string').map(value=>value.trim()).filter(Boolean))];}
function meaningKeys(meanings) {
  return new Set(meanings.flatMap(text=>text.split(/[、,，/／;；]/u)).map(text=>
    text.normalize('NFKC').replace(/\([^)]*\)|（[^）]*）/gu,'').replace(/[\s。.!！?？〜～…・]/gu,'')
  ).filter(Boolean));
}
function reviewed(status) {return !status||['reviewed','verified','confirmed','approved'].includes(status);}
function prepareSense(sense,entry,index) {
  const pinyin=typeof sense.pinyin==='string'?sense.pinyin:typeof entry.pinyin==='string'?entry.pinyin:'';
  return {...sense,id:String(sense.id??`${entry.id??entry.hanzi??entry.word}:sense:${index}`),
    pinyin,expectedPinyin:typeof sense.expectedPinyin==='string'?sense.expectedPinyin:pinyin,
    speechRisk:sense.speechRisk??entry.speechRisk??null,
    meanings:uniqueStrings(Array.isArray(sense.meanings)?sense.meanings:[sense.meaning]),
    kanaAnswers:uniqueStrings((Array.isArray(sense.kanaAnswers)?sense.kanaAnswers:[]).map(normalizeKana)),
    pos:sense.pos??entry.pos??entry.type??'other',category:sense.category??entry.category??'',
    groups:uniqueStrings([...(Array.isArray(sense.groups)?sense.groups:[]),sense.group,sense.semanticGroup,sense.confusionGroup]),
    source:sense.source??entry.source,example:typeof sense.example==='string'?sense.example:typeof entry.example==='string'?entry.example:''};
}
const prepared=new WeakMap();
export function prepareEntry(entry) {
  if(!entry||typeof entry!=='object')throw new TypeError('Vocabulary entries must be objects');
  if(prepared.has(entry))return prepared.get(entry);
  const hanzi=normalizeHanzi(entry.hanzi??entry.word??'');
  const explicitSenses=Array.isArray(entry.senses)&&entry.senses.length>0;
  const senses=(explicitSenses?entry.senses:[entry])
    .filter(sense=>sense&&typeof sense==='object'&&reviewed(sense.reviewStatus))
    .map((sense,index)=>prepareSense(sense,entry,index)).filter(sense=>sense.meanings.length);
  const meanings=uniqueStrings(senses.flatMap(sense=>sense.meanings));
  const kanaAnswers=uniqueStrings(senses.flatMap(sense=>sense.kanaAnswers).map(normalizeKana));
  const result={...entry,id:String(entry.id??hanzi),hanzi,pinyin:typeof entry.pinyin==='string'?entry.pinyin:'',
    senses,meanings,kanaAnswers,pos:entry.pos??entry.type??'other',category:entry.category??'',
    groups:uniqueStrings([...(Array.isArray(entry.groups)?entry.groups:[]),entry.group,entry.semanticGroup,entry.confusionGroup,...senses.flatMap(sense=>sense.groups)]),
    example:typeof entry.example==='string'?entry.example:''};
  result.assemblyText=normalizeHanzi(typeof entry.assemblyText==='string'?entry.assemblyText:hanzi.replace(/[^\p{Script=Han}A-Za-z0-9]/gu,''));
  result.meaningKeys=meaningKeys(meanings);result.kanaKeys=new Set(kanaAnswers);
  prepared.set(entry,result);prepared.set(result,result);return result;
}
export function isPlayableEntry(entry,mode='zh-ja') {
  const item=prepareEntry(entry),status=item.reviewStatus;
  return reviewed(status)&&Boolean(item.hanzi&&item.meanings.length&&item.senses.length)&&(mode!=='kana'||item.kanaAnswers.length>0)&&(mode!=='assemble'||item.assemblyText.length>0);
}
function overlaps(a,b) {for(const value of a)if(b.has(value))return true;return false;}
export function meaningsOverlap(first,second) {
  const a=prepareEntry(first),b=prepareEntry(second);
  return a.hanzi===b.hanzi||overlaps(a.meaningKeys,b.meaningKeys)||overlaps(a.kanaKeys,b.kanaKeys)||a.groups.some(group=>b.groups.includes(group));
}
function similarity(a,b) {
  let score=a.category&&a.category===b.category?4:0;
  const chars=new Set(a.hanzi);
  if([...b.hanzi].some(char=>chars.has(char)))score+=2;
  const sound=text=>text.normalize('NFD').replace(/[\u0300-\u036f\s]/gu,'').toLowerCase();
  if(a.pinyin&&b.pinyin&&sound(a.pinyin).slice(0,2)===sound(b.pinyin).slice(0,2))score++;
  return score;
}
function choiceOption(entry,sense,mode) {return {entry,sense,label:mode==='ja-zh'?entry.hanzi:sense.meanings[0]};}
function choiceSignature(choices) {return [...choices].sort().join('\u0000');}
function pinyinIdentity(value) {return value.normalize('NFC').toLowerCase().replace(/[\s'’ʼ]/gu,'');}
function kanaForReading(entry,sense) {
  const reading=pinyinIdentity(sense.pinyin);
  const matching=reading?entry.senses.filter(candidate=>pinyinIdentity(candidate.pinyin)===reading):[sense];
  return uniqueStrings(matching.flatMap(candidate=>candidate.kanaAnswers));
}
function chooseDistractors(target,sense,mode,bank,random,previousChoices=[]) {
  const answer=choiceOption(target,sense,mode).label,seen=new Set([answer]);
  let eligible=shuffle(bank.map(prepareEntry).filter(entry=>isPlayableEntry(entry,mode)&&entry.id!==target.id&&!meaningsOverlap(target,entry)),random)
    .map(entry=>{
      const matching=entry.senses.filter(candidate=>candidate.pos===sense.pos);
      const chosen=matching.find(candidate=>candidate.category===sense.category)??matching[0]??entry.senses[0];
      return choiceOption(entry,chosen,mode);
    }).filter(option=>{if(seen.has(option.label))return false;seen.add(option.label);return true;});
  const samePos=eligible.filter(option=>option.sense.pos===sense.pos);
  if(samePos.length>=3)eligible=samePos;
  if(eligible.length<3)throw new RangeError(`Not enough unambiguous alternatives for ${target.id} (${mode})`);
  const nearby=shuffle(eligible.filter(option=>similarity({...sense,hanzi:target.hanzi},{...option.sense,hanzi:option.entry.hanzi})>0),random);
  const selected=nearby.slice(0,Math.min(2,nearby.length));
  const remaining=shuffle(eligible.filter(entry=>!selected.includes(entry)),random);
  selected.push(...remaining.slice(0,3-selected.length));
  // Change the answer set as well as the order when the same item returns.
  if(choiceSignature([answer,...selected.map(option=>option.label)])===choiceSignature(previousChoices)) {
    const alternative=eligible.find(entry=>!selected.includes(entry));
    if(alternative)selected[selected.length-1]=alternative;
  }
  return selected;
}
const TILE_FALLBACK=[...'人入大小上下左右日目月田由甲申木本末未水永火灭土士王玉天夫今令口回国中山出手毛心必白百自耳子了好妈姐妹谢谢看见听说问答去来学书车雨风饭食衣住行'];
const LOOKALIKE_GROUPS=['人入八','土士干','未末木本','日目曰白百自','口囗回田','大太天夫','己已巳','问间闲','买卖头','有友右','今令会','乌鸟马','体休住','请清情晴','说悦税','喝渴','捉抓','住往','他她地','王玉主','行衍街'];
export function buildTiles(entry,bank,random=Math.random,count=20) {
  const target=prepareEntry(entry),required=[...new Set([...target.assemblyText])];
  if(required.length>count)count=required.length;
  const candidates=shuffle([...new Set(bank.flatMap(item=>[...prepareEntry(item).assemblyText]))],random);
  const near=shuffle([...new Set(LOOKALIKE_GROUPS.filter(group=>required.some(char=>group.includes(char))).join(''))],random);
  const result=[...required];
  for(const char of [...near,...candidates,...shuffle(TILE_FALLBACK,random)])if(!result.includes(char)&&result.length<count)result.push(char);
  return shuffle(result,random);
}
export function buildQuestion(entry,mode,bank,{random=Math.random,previousChoices=[]}={}) {
  const config=getMode(mode),target=prepareEntry(entry);
  if(!isPlayableEntry(target,mode))throw new RangeError(`Unreviewed or incomplete vocabulary: ${target.id}`);
  const available=mode==='kana'?target.senses.filter(candidate=>kanaForReading(target,candidate).length):target.senses;
  if(!available.length)throw new RangeError(`No registered kana answers for ${target.id}`);
  const sense=available[Math.min(available.length-1,Math.floor(random()*available.length))],senseIndex=target.senses.indexOf(sense);
  const kanaAnswers=kanaForReading(target,sense);
  const answer=mode==='zh-ja'?sense.meanings[0]:mode==='kana'?(sense.kanaAnswers[0]??kanaAnswers[0]):mode==='assemble'?target.assemblyText:target.hanzi;
  const question={id:target.id,sourceEntryId:sense.sourceIds?.[0]??sense.id,senseId:sense.id,senseIndex,mode,
    word:mode==='zh-ja'||mode==='kana'?target.hanzi:sense.meanings.join('／'),
    meaning:answer,answer,hanzi:target.hanzi,assemblyText:target.assemblyText,pinyin:sense.pinyin,
    expectedPinyin:sense.expectedPinyin,speechRisk:sense.speechRisk,meanings:[...sense.meanings],allMeanings:[...target.meanings],
    kanaAnswers,allKanaAnswers:[...target.kanaAnswers],pos:sense.pos,type:sense.pos,category:sense.category,
    example:sense.example,source:sense.source,choices:[],choiceWords:[]};
  if(config.kind==='choice') {
    let entries=shuffle([choiceOption(target,sense,mode),...chooseDistractors(target,sense,mode,bank,random,previousChoices)],random);
    if(entries.every((option,index)=>option.label===previousChoices[index]))entries=[...entries.slice(1),entries[0]];
    question.choiceWords=entries.map(option=>({id:option.entry.id,senseId:option.sense.id,label:option.label,hanzi:option.entry.hanzi,
      pinyin:option.sense.pinyin,expectedPinyin:option.sense.expectedPinyin,speechRisk:option.sense.speechRisk,correct:option.entry.id===target.id}));
    question.choices=question.choiceWords.map(item=>item.label);
  } else if(config.kind==='assemble')question.tiles=buildTiles(target,bank,random);
  return question;
}
export function isCorrectAnswer(question,input) {
  if(typeof input!=='string'||!input.trim())return false;
  if(question.mode==='kana')return question.kanaAnswers.some(answer=>normalizeKana(input)===normalizeKana(answer));
  if(question.mode==='assemble')return normalizeHanzi(input)===question.assemblyText;
  if(question.mode==='ja-zh')return normalizeHanzi(input)===normalizeHanzi(question.hanzi);
  return input===question.answer;
}
