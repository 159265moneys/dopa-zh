/** Word bridge: the original word/audio catalogues remain authoritative.
 * PINYIN_LINKED_SENSES retains the 1007 source senses; PINYIN_LINKED_WORDS
 * merges only identical hanzi + dictionary reading into pronunciation cards.
 * PinyinWordSession presents a ten-question quiz without altering either
 * existing game's records or pronunciation-stage progress.
 */
import {VOCABULARY} from './data/vocabulary.js';
import {SPEECH_MANIFEST} from './data/speech-manifest.js';
import {PINYIN_WORD_LINKS,PINYIN_WORD_LINK_META} from './data/pinyin-word-links.js';
import {normalizePinyin,gradePinyin,formatPinyin} from './pinyin-core.js';
import {meaningsOverlap} from './learning.js';

export {PINYIN_WORD_LINK_META};
const identity=text=>String(text).normalize('NFKC').toLowerCase().replace(/[\s'’ʼ]/gu,'');
const unique=values=>[...new Set(values)];
const rawWords=new Map(VOCABULARY.map(word=>[word.id,word]));
const speech=new Map(Object.entries(SPEECH_MANIFEST).map(([key,value])=>[identity(key),value]));

export const PINYIN_LINKED_SENSES=Object.freeze(PINYIN_WORD_LINKS.map(link=>{
  const source=rawWords.get(link.wordId),sense=source?.senses.find(s=>s.id===link.senseId);
  const audio=SPEECH_MANIFEST[link.speechKey]??speech.get(identity(`${source?.hanzi}|${link.sourcePinyin}`));
  if(!source||!sense||!audio)throw new Error(`Missing original word or pronunciation: ${link.id}`);
  return Object.freeze({...link,hanzi:source.hanzi,meanings:[...sense.meanings],meaning:sense.meanings.join('／'),kanaAnswers:[...sense.kanaAnswers],
    pos:sense.pos,category:sense.category,groups:unique([...(source.groups||[]),source.semanticGroup,...(sense.groups||[]),sense.semanticGroup].filter(Boolean)),
    audio,audioId:link.id});
}));

function mergeReadings(senses) {
  const merged=new Map();
  for(const sense of senses){
    const key=`${sense.hanzi}\u0000${identity(sense.dictionaryPinyin)}`,existing=merged.get(key);
    if(!existing){merged.set(key,{...sense,senseIds:[sense.senseId],sourceLinkIds:[sense.id],sourcePinyins:[sense.sourcePinyin]});continue;}
    if(existing.audio.src!==sense.audio.src||existing.stageId!==sense.stageId||identity(existing.surfacePinyin)!==identity(sense.surfacePinyin))throw new Error(`Inconsistent readings cannot merge: ${sense.id}`);
    existing.senseIds.push(sense.senseId);existing.sourceLinkIds.push(sense.id);existing.sourcePinyins=unique([...existing.sourcePinyins,sense.sourcePinyin]);
    existing.meanings=unique([...existing.meanings,...sense.meanings]);existing.kanaAnswers=unique([...existing.kanaAnswers,...sense.kanaAnswers]);existing.groups=unique([...existing.groups,...sense.groups]);existing.meaning=existing.meanings.join('／');
  }
  return [...merged.values()].sort((a,b)=>a.dictionarySegments.length-b.dictionarySegments.length||a.sourceOrder-b.sourceOrder||a.id.localeCompare(b.id)).map(word=>Object.freeze(word));
}
export const PINYIN_LINKED_WORDS=Object.freeze(mergeReadings(PINYIN_LINKED_SENSES));
const validStage=stage=>Number.isInteger(stage)&&stage>=1&&stage<=20;
export function getPinyinStageWords(stageId,{cumulative=false}={}) {
  if(!validStage(stageId))throw new RangeError('Unknown pronunciation stage');
  return PINYIN_LINKED_WORDS.filter(word=>cumulative?word.stageId<=stageId:word.stageId===stageId);
}
export function getPinyinSyllableWords(syllableId,{maxStage=20}={}) {
  if(!validStage(maxStage))throw new RangeError('Unknown pronunciation stage');
  return PINYIN_LINKED_WORDS.filter(word=>word.stageId<=maxStage&&word.syllableIds.includes(syllableId));
}
function shuffled(items,random=Math.random){const result=[...items];for(let i=result.length-1;i>0;i--){const draw=random();const j=Math.floor(Math.max(0,Math.min(.999999999,Number.isFinite(draw)?draw:0))*(i+1));[result[i],result[j]]=[result[j],result[i]];}return result;}
export function selectPinyinWordQuizWords(stageId,{cumulative=false,count=10,random=Math.random}={}) {
  if(!Number.isInteger(count)||count<1)throw new RangeError('Invalid quiz length');
  return shuffled(getPinyinStageWords(stageId,{cumulative}),random).slice(0,count);
}
export function normalizePinyinWord(input) {
  if(!Array.isArray(input))return {valid:false,segments:[],error:'syllable-array-required'};
  const segments=input.map(value=>normalizePinyin(value));
  return {valid:segments.length>0&&segments.every(segment=>segment.valid&&segment.tone!==null),segments,error:segments.some(segment=>!segment.valid)?'invalid-syllable':segments.some(segment=>segment.tone===null)?'missing-tone':segments.length?null:'empty'};
}
function gradeSeries(input,segments,pinyin) {
  const normalized=normalizePinyinWord(input),lengthCorrect=Array.isArray(input)&&input.length===segments.length;
  const results=segments.map((expected,index)=>({index,...gradePinyin(Array.isArray(input)?input[index]:null,expected)}));
  const spellingCorrect=lengthCorrect&&results.every(result=>result.spellingCorrect),toneCorrect=lengthCorrect&&results.every(result=>result.toneCorrect);
  const errors=[];if(!lengthCorrect)errors.push('length');if(!spellingCorrect)errors.push('spelling');if(!toneCorrect)errors.push('tone');
  return {correct:spellingCorrect&&toneCorrect,lengthCorrect,spellingCorrect,toneCorrect,errors,normalized,segments:results,expected:{pinyin,segments}};
}
export function gradePinyinWord(input,word,{reading='dictionary'}={}) {
  if(!['dictionary','surface','either'].includes(reading))throw new RangeError('Unknown reading target');
  const dictionary=gradeSeries(input,word.dictionarySegments,word.dictionaryPinyin);
  if(reading==='dictionary')return {...dictionary,reading:'dictionary'};
  const surface=gradeSeries(input,word.surfaceSegments,word.surfacePinyin);
  if(reading==='surface')return {...surface,reading:'surface'};
  // Whole attested sequences are alternatives; independent per-syllable OR
  // would incorrectly accept mixtures that are neither dictionary nor surface.
  if(dictionary.correct)return {...dictionary,reading:'dictionary'};
  if(surface.correct)return {...surface,reading:'surface'};
  if(Array.isArray(word.sourceTones)&&word.sourceTones.length===word.dictionarySegments.length){
    const sourceSegments=word.dictionarySegments.map((segment,index)=>({...segment,tone:word.sourceTones[index],pinyin:formatPinyin(segment.base,word.sourceTones[index])}));
    const source=gradeSeries(input,sourceSegments,sourceSegments.map(segment=>segment.pinyin).join(' '));
    if(source.correct)return {...source,reading:'surface',readingSource:'registered-source'};
  }
  return {...dictionary,reading:'dictionary'};
}
const soundIdentity=segments=>segments.map(segment=>`${segment.base}${segment.tone}`).join('|');
const soundKeys=word=>unique([word.dictionarySegments,word.surfaceSegments,word.recordedSegments].filter(Boolean).map(soundIdentity));
export function getPinyinWordDistractors(target,bank) {
  const sounds=new Set(soundKeys(target)),sameSound=word=>soundKeys(word).some(key=>sounds.has(key));
  const family=[target,...bank.filter(word=>word.id!==target.id&&sameSound(word))];
  const seen=new Set(target.meanings);
  return bank.filter(candidate=>{
    const label=candidate.meanings[0];
    if(candidate.id===target.id||candidate.hanzi===target.hanzi||sameSound(candidate)||!label||seen.has(label)||family.some(word=>meaningsOverlap(word,candidate)))return false;
    seen.add(label);return true;
  });
}

export class PinyinWordSession {
  constructor({words,mode='reading',count=10,questionSeconds=15,choiceSeconds=7,random=Math.random,distractorWords=words}={}) {
    if(!Array.isArray(words)||!words.length)throw new RangeError('A word quiz needs available words');
    if(!['reading','listening'].includes(mode))throw new RangeError('Unknown word quiz mode');
    if(!Number.isInteger(count)||count<1||!Number.isFinite(questionSeconds)||questionSeconds<=0||!Number.isFinite(choiceSeconds)||choiceSeconds<=0)throw new RangeError('Invalid quiz limits');
    for(const word of words)if(!word?.id||!word.audioId||!word.hanzi||!word.meanings?.length||!word.dictionarySegments?.length||!word.surfaceSegments?.length)throw new TypeError('Incomplete linked word');
    if(new Set(words.map(word=>word.id)).size!==words.length)throw new TypeError('Duplicate quiz word');
    this.words=[...words];this.byId=new Map(words.map(word=>[word.id,word]));this.mode=mode;this.random=random;this.questionSeconds=questionSeconds;this.choiceSeconds=choiceSeconds;
    this.deck=shuffled(words,random).slice(0,count);this.total=this.deck.length;this.distractorWords=distractorWords??words;
    if(mode==='listening'&&this.deck.some(word=>getPinyinWordDistractors(word,this.distractorWords).length<3))throw new RangeError('Not enough unambiguous listening choices');
    this.phase='ready';this.resumePhase=null;this.question=null;this.questionLeft=0;this.questionNumber=0;this.answered=0;this.correct=0;this.score=0;this.complete=false;this.elapsedSeconds=0;this.results=[];this.hintUsed=false;this.audioEpoch=0;
  }
  get over(){return this.phase==='finished';}
  get progress(){return {answered:this.answered,total:this.total,remaining:this.total-this.answered};}
  nextQuestion(){
    if(this.phase==='paused'||this.over)return null;
    if(['answering','announcing'].includes(this.phase))throw new Error('Current word has not been answered');
    if(this.complete||!this.deck.length){this.complete=this.answered===this.total;this.phase='finished';this.question=null;return null;}
    const word=this.deck.shift();this.current=word;this.questionNumber++;this.hintUsed=false;this.audioEpoch++;
    const reading=this.mode==='reading',segmentCount=word.dictionarySegments.length,limit=reading?Math.min(30,this.questionSeconds+Math.max(0,segmentCount-2)*3):this.choiceSeconds;
    const question={id:`word-${this.questionNumber}`,itemId:word.id,wordId:word.wordId,kind:reading?'typing':'choice',direction:this.mode,limit,segmentCount,prompt:null};
    if(reading)question.prompt={hanzi:word.hanzi,meaning:word.meaning,meanings:[...word.meanings],segmentCount,characters:word.dictionarySegments.map(segment=>segment.hanzi)};
    else{question.audioId=word.audioId;const alternatives=shuffled(getPinyinWordDistractors(word,this.distractorWords),this.random).slice(0,3);question.choices=shuffled([word,...alternatives],this.random).map(candidate=>({id:candidate.id,label:candidate.meanings[0]}));}
    this.question=question;this.questionLeft=limit;this.phase=reading?'answering':'announcing';return question;
  }
  markHint(){if(this.question&&!this.over)this.hintUsed=true;}
  beginAudio({hint=false}={}){if(!this.question||this.over)return null;if(hint)this.markHint();const token={epoch:++this.audioEpoch,questionId:this.question.id};if(this.phase==='answering')this.phase='announcing';else if(this.phase==='paused'&&this.resumePhase==='answering')this.resumePhase='announcing';return token;}
  endAudio(token=null,{success=true}={}){if(!this.question||this.over||!success||token&&(token.epoch!==this.audioEpoch||token.questionId!==this.question.id))return false;if(this.phase==='announcing'){this.phase='answering';return true;}if(this.phase==='paused'&&this.resumePhase==='announcing'){this.resumePhase='answering';return true;}return false;}
  pause(){if(['ready','answering','announcing','feedback'].includes(this.phase)){this.resumePhase=this.phase;this.phase='paused';return true;}return false;}
  resume(){if(this.phase!=='paused')return false;this.phase=this.resumePhase;this.resumePhase=null;return true;}
  tick(seconds){if(this.phase!=='answering'||!Number.isFinite(seconds)||seconds<=0)return null;const elapsed=Math.min(seconds,this.questionLeft);this.questionLeft=Math.max(0,this.questionLeft-elapsed);this.elapsedSeconds+=elapsed;if(this.questionLeft<=0)return this.answer(null);return null;}
  answer(input,{hintUsed=false}={}){
    if(this.phase!=='answering'||!this.current)return null;
    const word=this.current,timeout=input===null||this.questionLeft<=0;
    const grade=this.mode==='reading'?gradePinyinWord(input,word,{reading:'either'}):{correct:input===word.id,spellingCorrect:null,toneCorrect:null,errors:input===word.id?[]:['meaning'],expected:{pinyin:word.dictionaryPinyin,segments:word.dictionarySegments}};
    const correct=!timeout&&grade.correct;
    this.phase='feedback';this.audioEpoch++;this.answered++;this.correct+=Number(correct);this.score+=correct?100:0;this.complete=this.answered===this.total;
    const result={...grade,type:'answer',itemId:word.id,wordId:word.wordId,senseIds:[...word.senseIds],direction:this.mode,correct,hintUsed:this.hintUsed||Boolean(hintUsed),timeout,errors:timeout?['timeout']:grade.errors,
      expected:{...grade.expected,meaning:word.meaning},audioId:word.audioId,hanzi:word.hanzi,meaning:word.meaning,dictionaryPinyin:word.dictionaryPinyin,surfacePinyin:word.surfacePinyin,answerSeconds:this.question.limit-this.questionLeft,complete:this.complete};
    this.results.push(result);return result;
  }
}
