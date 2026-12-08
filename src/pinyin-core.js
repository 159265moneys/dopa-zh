/** DOM-free single-syllable reading/listening practice.
 * Items: {id,base,tone,pinyin|marked,hanzi?,meaning?,audioId,
 * alternateAudioId?,readingEligible?,requiredDirections?,masteryDirections?}.
 * PinyinSession({items,activity:'practice'|'test',stageId,directions?,snapshot?}).
 * nextQuestion() exposes only the cue for that direction. Listening starts in
 * announcing; call endAudio() after playback. answer(text|{text,tone}|choiceId)
 * returns feedback (including the expected answer) only after submission.
 * Test completion means all item x reading/listening checks passed without a
 * hint; it is not a pronunciation assessment or a claim of durable mastery.
 */
export const PINYIN_DIRECTIONS=Object.freeze(['reading','listening','sound']);
export const PINYIN_TEST_DIRECTIONS=Object.freeze(['reading','listening']);
export const PINYIN_SESSION_VERSION=1;
const ACCENTS=['','\u0304','\u0301','\u030c','\u0300'];
const numberTone=value=>value===0?5:value;
const validTone=value=>Number.isInteger(value)&&value>=1&&value<=5;
const clone=value=>JSON.parse(JSON.stringify(value));

export function formatPinyin(base,tone) {
  const spelling=String(base).normalize('NFC').toLowerCase().replace(/u:/g,'ü').replace(/v/g,'ü');
  tone=numberTone(Number(tone));
  if(!/^[a-zü]+$/u.test(spelling)||!validTone(tone))throw new RangeError('Invalid pinyin syllable or tone');
  if(tone===5)return spelling;
  let at=spelling.indexOf('a');
  if(at<0)at=spelling.indexOf('e');
  if(at<0&&spelling.includes('ou'))at=spelling.indexOf('o');
  if(at<0)for(let i=spelling.length-1;i>=0;i--)if(/[iouü]/u.test(spelling[i])){at=i;break;}
  if(at<0)at=spelling.search(/[mn]/u);
  if(at<0)throw new RangeError('No tone-bearing letter');
  return (spelling.slice(0,at+1)+ACCENTS[tone]+spelling.slice(at+1)).normalize('NFC');
}

export function normalizePinyin(value,tone=null) {
  if(value&&typeof value==='object'){tone=value.tone??tone;value=value.text??value.spelling??'';}
  const invalid=error=>({valid:false,base:'',tone:null,pinyin:'',numbered:'',error});
  if(typeof value!=='string')return invalid('invalid-input');
  let text=value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,'').replace(/u:/g,'ü').replace(/v/g,'ü');
  if(!text)return invalid('empty');
  if(tone!==null&&tone!==undefined&&tone!==''&&!(typeof tone==='number'||typeof tone==='string'&&/^[0-5]$/.test(tone)))return invalid('invalid-tone');
  const supplied=tone===null||tone===undefined||tone===''?null:numberTone(Number(tone));
  if(supplied!==null&&!validTone(supplied))return invalid('invalid-tone');
  const numeric=/([0-5])$/.exec(text),numbered=numeric?numberTone(Number(numeric[1])):null;
  if(numeric)text=text.slice(0,-1);
  const segments=[...text.normalize('NFD')],letters=[];let marked=null,marks=0;
  for(const char of segments) {
    const index=ACCENTS.indexOf(char);
    if(index>0){
      if(!letters.length||!/[aeiouümn]/u.test(letters.at(-1)))return invalid('invalid-tone-mark');
      marked=index;marks++;continue;
    }
    if(char==='\u0308'){
      if(letters.at(-1)!=='u')return invalid('invalid-umlaut');letters[letters.length-1]='ü';continue;
    }
    if(!/^[a-z]$/.test(char))return invalid('invalid-spelling');
    letters.push(char);
  }
  const base=letters.join('');
  if(!base||marks>1)return invalid('single-syllable-required');
  const tones=[supplied,numbered,marked].filter(v=>v!==null);
  if(new Set(tones).size>1)return invalid('conflicting-tones');
  const resolved=tones[0]??null;
  let pinyin;try{pinyin=resolved===null?base:formatPinyin(base,resolved);}catch{return invalid('invalid-spelling');}
  return {valid:true,base,tone:resolved,pinyin,numbered:resolved===null?base:`${base}${resolved}`,error:resolved===null?'missing-tone':null};
}

function expectedReading(item) {
  const expected=normalizePinyin(item.base??item.pinyin??item.marked,item.tone);
  if(!expected.valid||expected.tone===null)throw new TypeError('Item requires one syllable and an explicit tone');
  if(item.base&&(item.pinyin||item.marked)){const given=normalizePinyin(item.pinyin??item.marked,item.tone);if(!given.valid||given.base!==expected.base||given.tone!==expected.tone)throw new TypeError('Pinyin does not match the item reading');}
  return expected;
}

export function gradePinyin(input,item) {
  const expected=expectedReading(item),parsed=normalizePinyin(input);
  const spellingCorrect=parsed.valid&&parsed.base===expected.base;
  const toneCorrect=parsed.valid&&parsed.tone===expected.tone;
  const errors=[];
  if(!parsed.valid)errors.push('invalid');
  if(!spellingCorrect)errors.push('spelling');
  if(!toneCorrect)errors.push('tone');
  return {correct:spellingCorrect&&toneCorrect,spellingCorrect,toneCorrect,errors,parsed,expected};
}

function shuffle(values,random) {
  const result=[...values];
  for(let i=result.length-1;i>0;i--){const draw=Math.max(0,Math.min(.999999999,random()));const j=Math.floor(draw*(i+1));[result[i],result[j]]=[result[j],result[i]];}
  return result;
}
const taskKey=(itemId,direction)=>`${itemId}\u0000${direction}`;
function signature(items,directions,stageId) {
  const text=JSON.stringify([stageId,directions,[...items].sort((a,b)=>a.id.localeCompare(b.id)).map(item=>[item.id,item.base,item.tone,item.requiredDirections])]);
  let hash=2166136261;for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619)>>>0;
  return hash.toString(16).padStart(8,'0');
}
const positive=value=>Number.isFinite(value)&&value>0;

export class PinyinSession {
  constructor({items,activity='practice',stageId=1,directions=PINYIN_TEST_DIRECTIONS,questionSeconds=10,choiceSeconds=5,practiceSeconds=100,random=Math.random,snapshot=null}={}) {
    if(!Array.isArray(items)||!items.length)throw new RangeError('A session needs vocabulary');
    if(!['practice','test'].includes(activity))throw new RangeError('Unknown pinyin activity');
    if(!Number.isInteger(stageId)||stageId<1||stageId>20)throw new RangeError('Unknown pinyin stage');
    if(!positive(questionSeconds)||!positive(choiceSeconds)||!positive(practiceSeconds))throw new RangeError('Invalid time limit');
    if(!Array.isArray(directions)||!directions.length||new Set(directions).size!==directions.length||directions.some(d=>!PINYIN_DIRECTIONS.includes(d)))throw new RangeError('Invalid directions');
    if(activity==='test'&&(directions.length!==2||PINYIN_TEST_DIRECTIONS.some(d=>!directions.includes(d))))throw new RangeError('A test requires both reading and listening');
    this.items=items.map(item=>{
      const expected=expectedReading(item);
      const readingEligible=item.readingEligible!==false&&typeof item.hanzi==='string'&&Boolean(item.hanzi)&&typeof item.meaning==='string'&&Boolean(item.meaning);
      const enabled=item.enabled!==false&&item.audioAvailable!==false;
      if(typeof item.id!=='string'||!item.id||item.id.includes('\u0000')||enabled&&(typeof item.audioId!=='string'||!item.audioId))throw new TypeError('Incomplete pinyin item');
      const requiredDirections=item.requiredDirections??(readingEligible?[...directions]:directions.filter(direction=>direction!=='reading'));
      if(!Array.isArray(requiredDirections)||!requiredDirections.length||new Set(requiredDirections).size!==requiredDirections.length||requiredDirections.some(d=>!PINYIN_DIRECTIONS.includes(d))||requiredDirections.includes('reading')&&!readingEligible)throw new TypeError('Invalid item directions or reading cue');
      const masteryDirections=item.masteryDirections??requiredDirections;
      if(!Array.isArray(masteryDirections)||!masteryDirections.length||masteryDirections.some(d=>!PINYIN_DIRECTIONS.includes(d)))throw new TypeError('Invalid mastery directions');
      return {...item,base:expected.base,tone:expected.tone,pinyin:expected.pinyin,enabled,readingEligible,requiredDirections:[...requiredDirections],masteryDirections:[...masteryDirections]};
    });
    if(new Set(this.items.map(i=>i.id)).size!==this.items.length)throw new TypeError('Duplicate item id');
    if(activity==='test'&&this.items.some(item=>!item.enabled&&item.requiredDirections.some(direction=>directions.includes(direction))))throw new RangeError('Stage audio is incomplete');
    this.items=this.items.filter(item=>item.enabled);if(!this.items.length)throw new RangeError('No available pronunciations');
    if(directions.includes('sound')&&new Set(this.items.map(i=>i.audioId)).size<2)throw new RangeError('Sound choice requires distinct recordings');
    this.byId=new Map(this.items.map(item=>[item.id,item]));this.activity=activity;this.stageId=stageId;this.directions=[...directions];this.random=random;
    this.questionSeconds=questionSeconds;this.choiceSeconds=choiceSeconds;this.practiceSeconds=practiceSeconds;
    this.required=this.items.flatMap(item=>this.directions.filter(direction=>item.requiredDirections.includes(direction)).map(direction=>({itemId:item.id,direction,key:taskKey(item.id,direction)})));
    if(!this.required.length)throw new RangeError('No items for the selected directions');
    this.signature=signature(this.items,this.directions,stageId);this.passed=new Set();this.queue=shuffle(this.required,random).map(task=>({...task,eligible:0}));
    this.phase='ready';this.resumePhase=null;this.remaining=activity==='practice'?practiceSeconds:Infinity;this.elapsedSeconds=0;
    this.question=null;this.questionLeft=0;this.questionNumber=0;this.answered=0;this.correct=0;this.score=0;this.combo=0;this.maxCombo=0;
    this.complete=false;this.lastResult=null;this.current=null;this.hintUsed=false;this.audioEpoch=0;this.lastTaskKey=null;this.attempts={};
    if(snapshot)this.restore(snapshot);
  }
  get coverage(){return {passed:this.passed.size,total:this.required.length,remaining:this.required.length-this.passed.size};}
  get over(){return this.phase==='finished';}
  get progress(){return this.coverage;}
  get completed(){return this.complete;}
  nextQuestion() {
    if(this.phase==='paused'||this.over)return null;
    if(['answering','announcing'].includes(this.phase))throw new Error('Current question has not been answered');
    if(this.activity==='test'&&this.passed.size===this.required.length){this.complete=true;this.phase='finished';this.question=null;return null;}
    if(this.remaining<=0){this.phase='finished';this.question=null;return null;}
    if(!this.queue.length)this.queue=shuffle(this.required,this.random).map(task=>({...task,eligible:0}));
    let index=this.queue.findIndex(task=>task.retry&&task.eligible<=this.answered&&task.key!==this.lastTaskKey);
    if(index<0)index=this.queue.findIndex(task=>task.retry&&task.eligible<=this.answered);
    if(index<0)index=this.queue.findIndex(task=>task.eligible<=this.answered&&task.key!==this.lastTaskKey);
    if(index<0)index=this.queue.findIndex(task=>task.eligible<=this.answered);
    let task;
    if(index>=0)task=this.queue.splice(index,1)[0];
    else {
      // Passed items fill the spacing gap; with a tiny bank only the available
      // alternatives can be used. A failed filler is returned to the test queue.
      const alternatives=this.required.filter(t=>t.key!==this.lastTaskKey&&!this.queue.some(q=>q.key===t.key));
      task=alternatives.length?shuffle(alternatives,this.random)[0]:this.queue.shift();
    }
    this.current=task;this.lastTaskKey=task.key;this.hintUsed=false;this.audioEpoch++;this.questionNumber++;
    this.attempts[task.key]=(this.attempts[task.key]||0)+1;
    const item=this.byId.get(task.itemId),kind=task.direction==='sound'?'choice':'typing',limit=kind==='choice'?this.choiceSeconds:this.questionSeconds;
    const question={id:`${this.stageId}-${this.questionNumber}`,itemId:item.id,direction:task.direction,kind,limit,prompt:null};
    if(task.direction==='reading')question.prompt={hanzi:item.hanzi,meaning:item.meaning};
    if(task.direction==='listening')question.audioId=this.attempts[task.key]>1&&item.alternateAudioId?item.alternateAudioId:item.audioId;
    if(task.direction==='sound'){
      question.prompt={pinyin:item.pinyin};
      const candidates=shuffle(this.items.filter(candidate=>candidate.id!==item.id&&candidate.audioId!==item.audioId),this.random);
      const nearby=candidates.filter(candidate=>candidate.base===item.base||candidate.tone===item.tone);
      const selected=[],used=new Set([item.audioId]);
      for(const candidate of [...nearby,...candidates])if(!used.has(candidate.audioId)&&selected.length<3){selected.push(candidate);used.add(candidate.audioId);}
      question.choices=shuffle([item,...selected],this.random).map(candidate=>({id:candidate.id,audioId:candidate.alternateAudioId||candidate.audioId}));
    }
    this.question=question;this.questionLeft=limit;this.phase=task.direction==='listening'?'announcing':'answering';return question;
  }
  markHint(){if(this.current&&!this.over)this.hintUsed=true;}
  beginAudio({hint=false}={}) {
    if(!this.question||this.over)return null;if(hint)this.markHint();
    const token={epoch:++this.audioEpoch,questionId:this.question.id};
    if(this.phase==='answering')this.phase='announcing';
    else if(this.phase==='paused'&&this.resumePhase==='answering')this.resumePhase='announcing';
    return token;
  }
  endAudio(token=null,{success=true}={}) {
    if(!this.question||this.over||token&&(token.epoch!==this.audioEpoch||token.questionId!==this.question.id))return false;
    if(!success)return false;
    if(this.phase==='announcing'){this.phase='answering';return true;}
    if(this.phase==='paused'&&this.resumePhase==='announcing'){this.resumePhase='answering';return true;}
    return false;
  }
  pause(){if(['ready','answering','announcing','feedback'].includes(this.phase)){this.resumePhase=this.phase;this.phase='paused';return true;}return false;}
  resume(){if(this.phase!=='paused')return false;this.phase=this.resumePhase;this.resumePhase=null;return true;}
  tick(seconds) {
    if(this.phase!=='answering'||!positive(seconds))return null;
    const elapsed=Math.min(seconds,this.questionLeft,this.remaining);this.elapsedSeconds+=elapsed;this.remaining-=elapsed;this.questionLeft=Math.max(0,this.questionLeft-elapsed);
    if(this.remaining<=0){this.remaining=0;this.phase='finished';this.audioEpoch++;return {type:'end',reason:'time',complete:false};}
    if(this.questionLeft<=0)return this.answer(null);
    return null;
  }
  answer(input,{hintUsed=false}={}) {
    if(this.phase!=='answering'||!this.current)return null;
    const item=this.byId.get(this.current.itemId),timeout=this.questionLeft<=0||input===null;
    const grading=this.question.kind==='choice'?{correct:input===item.id,spellingCorrect:null,toneCorrect:null,errors:input===item.id?[]:['recognition'],expected:expectedReading(item)}:gradePinyin(input,item);
    const correct=!timeout&&grading.correct,assisted=this.hintUsed||Boolean(hintUsed),passed=correct&&!assisted;
    this.phase='feedback';this.audioEpoch++;this.answered++;this.correct+=Number(correct);this.combo=correct?this.combo+1:0;this.maxCombo=Math.max(this.maxCombo,this.combo);this.score+=correct?100:0;
    if(passed)this.passed.add(this.current.key);else this.passed.delete(this.current.key);
    if(!passed&&!this.queue.some(q=>q.key===this.current.key))this.queue.push({...this.current,eligible:this.answered+3,retry:true});
    const result={...grading,type:'answer',itemId:item.id,direction:this.current.direction,requiredDirections:[...item.masteryDirections],questionId:this.question.id,correct,passed,hintUsed:assisted,timeout,errors:timeout?['timeout']:grading.errors,audioId:item.audioId,
      hanzi:item.hanzi,meaning:item.meaning,answerSeconds:this.question.limit-this.questionLeft,coverage:this.coverage,score:this.score};
    this.complete=this.activity==='test'&&this.coverage.remaining===0;result.complete=this.complete;this.lastResult=result;return result;
  }
  snapshot() {
    const queue=this.queue.map(task=>({...task}));
    // A split during an unanswered prompt never turns exposure into a pass.
    if(this.current&&['answering','announcing'].includes(this.phase==='paused'?this.resumePhase:this.phase)&&!queue.some(task=>task.key===this.current.key))queue.unshift({...this.current,eligible:this.answered});
    return {version:PINYIN_SESSION_VERSION,signature:this.signature,activity:this.activity,stageId:this.stageId,directions:[...this.directions],questionSeconds:this.questionSeconds,choiceSeconds:this.choiceSeconds,practiceSeconds:this.practiceSeconds,
      passed:[...this.passed],queue,answered:this.answered,correct:this.correct,score:this.score,combo:this.combo,maxCombo:this.maxCombo,elapsedSeconds:this.elapsedSeconds,remaining:Number.isFinite(this.remaining)?this.remaining:null,questionNumber:this.questionNumber,attempts:{...this.attempts},complete:this.complete};
  }
  restore(snapshot) {
    const s=clone(snapshot),known=new Set(this.required.map(task=>task.key));
    if(s.version!==PINYIN_SESSION_VERSION||s.signature!==this.signature||s.activity!==this.activity||s.stageId!==this.stageId||!Array.isArray(s.passed)||!Array.isArray(s.queue)||new Set(s.passed).size!==s.passed.length||s.passed.some(key=>!known.has(key)))throw new TypeError('Checkpoint does not match this curriculum');
    for(const field of ['answered','correct','score','combo','maxCombo','elapsedSeconds','questionNumber'])if(!Number.isFinite(s[field])||s[field]<0)throw new TypeError('Invalid checkpoint counters');
    for(const field of ['answered','correct','score','combo','maxCombo','questionNumber'])if(!Number.isInteger(s[field]))throw new TypeError('Invalid checkpoint counters');
    if(s.passed.length>s.correct||s.correct>s.answered||s.combo>s.maxCombo||s.maxCombo>s.correct||s.questionNumber<s.answered)throw new TypeError('Invalid checkpoint totals');
    if(this.activity==='practice'&&(!Number.isFinite(s.remaining)||s.remaining<0||s.remaining>this.practiceSeconds))throw new TypeError('Invalid checkpoint clock');
    const seen=new Set();
    for(const task of s.queue){if(!known.has(task.key)||task.key!==taskKey(task.itemId,task.direction)||seen.has(task.key)||!Number.isInteger(task.eligible)||task.eligible<0)throw new TypeError('Invalid checkpoint queue');seen.add(task.key);}
    if(this.activity==='test'&&this.required.some(task=>!s.passed.includes(task.key)&&!seen.has(task.key)))throw new TypeError('Checkpoint omits an unfinished check');
    if(s.complete!== (this.activity==='test'&&s.passed.length===this.required.length))throw new TypeError('Invalid checkpoint completion');
    this.passed=new Set(s.passed);this.queue=s.queue;this.attempts={};
    for(const [key,count] of Object.entries(s.attempts||{}))if(known.has(key)&&Number.isInteger(count)&&count>=0)this.attempts[key]=count;
    for(const field of ['answered','correct','score','combo','maxCombo','elapsedSeconds','questionNumber'])this[field]=s[field];
    this.remaining=this.activity==='practice'?s.remaining:Infinity;this.complete=s.complete;this.phase=this.complete||this.remaining===0?'finished':'ready';
  }
}
