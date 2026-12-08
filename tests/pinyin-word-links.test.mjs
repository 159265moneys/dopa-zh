import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {VOCABULARY} from '../src/data/vocabulary.js';
import {SPEECH_MANIFEST} from '../src/data/speech-manifest.js';
import {PINYIN_SYLLABLES,PINYIN_RULES} from '../src/data/pinyin-curriculum.js';
import {PINYIN_WORD_LINKS as links,PINYIN_WORD_LINK_META as meta} from '../src/data/pinyin-word-links.js';
import {
  PINYIN_LINKED_SENSES as senses,PINYIN_LINKED_WORDS as words,
  getPinyinStageWords,getPinyinSyllableWords,selectPinyinWordQuizWords,
  getPinyinWordDistractors,gradePinyinWord,PinyinWordSession,
} from '../src/pinyin-words.js';

const sorted=values=>[...values].sort();
const unique=values=>[...new Set(values)];
const identity=text=>String(text).normalize('NFKC').toLowerCase().replace(/[\s'’ʼ]/gu,'');
const rawSenses=VOCABULARY.flatMap(word=>word.senses.map(sense=>({word,sense})));
const sourceBySense=new Map(rawSenses.map(row=>[row.sense.id,row]));
const courseById=new Map(PINYIN_SYLLABLES.map(row=>[row.id,row]));
const ruleById=new Map(PINYIN_RULES.map(row=>[row.id,row]));
const numbered=segments=>segments.map(segment=>({text:segment.base,tone:segment.tone}));
const tones=segments=>segments.map(segment=>segment.tone);
const wordNamed=(hanzi,reading)=>words.find(word=>word.hanzi===hanzi&&(!reading||identity(word.dictionaryPinyin)===identity(reading)));

test('word links preserve every one of the 1007 original senses and resolve their exact current recordings',()=>{
  assert.equal(VOCABULARY.length,1000);assert.equal(rawSenses.length,1007);
  assert.equal(links.length,1007);assert.equal(senses.length,1007);
  assert.deepEqual(sorted(links.map(link=>link.senseId)),sorted(sourceBySense.keys()));
  assert.equal(new Set(links.map(link=>link.id)).size,1007);
  for(const linked of senses){
    const {word,sense}=sourceBySense.get(linked.senseId),reading=sense.expectedPinyin||sense.pinyin;
    assert.equal(linked.wordId,word.id,linked.id);assert.equal(linked.hanzi,word.hanzi,linked.id);
    assert.equal(linked.sourcePinyin,reading,linked.id);assert.deepEqual(linked.meanings,sense.meanings,linked.id);
    assert.equal(identity(linked.speechKey),identity(`${word.hanzi}|${reading}`),linked.id);
    assert.equal(linked.audio,SPEECH_MANIFEST[linked.speechKey],linked.id);
    assert.ok(linked.audio.src.startsWith('./assets/speech/'),linked.id);
    assert.equal(linked.audio.terminalRelease.revision,'word-release-v3',linked.id);
  }
  assert.equal(new Set(senses.map(sense=>sense.audio.src)).size,1002);
});

test('1002 pronunciation cards merge only same-character same-reading senses without losing meanings',()=>{
  assert.equal(words.length,1002);
  const expected=new Map();
  for(const sense of senses){const key=`${sense.hanzi}|${identity(sense.dictionaryPinyin)}`;const group=expected.get(key)||[];group.push(sense);expected.set(key,group);}
  assert.equal(expected.size,words.length);
  for(const word of words){
    const group=expected.get(`${word.hanzi}|${identity(word.dictionaryPinyin)}`);assert.ok(group,word.id);
    assert.deepEqual(sorted(word.senseIds),sorted(group.map(s=>s.senseId)),word.id);
    assert.deepEqual(sorted(word.sourceLinkIds),sorted(group.map(s=>s.id)),word.id);
    assert.deepEqual(sorted(word.meanings),sorted(unique(group.flatMap(s=>s.meanings))),word.id);
    assert.ok(group.every(s=>s.audio===word.audio&&s.stageId===word.stageId),word.id);
  }
  for(const [hanzi,readings] of [['干',['gàn','gān']],['还',['huán','hái']]]){
    const cards=words.filter(word=>word.hanzi===hanzi);assert.equal(cards.length,2);
    assert.deepEqual(sorted(cards.map(word=>word.dictionaryPinyin)),sorted(readings));
    assert.notEqual(cards[0].audio.src,cards[1].audio.src);
  }
  assert.equal(words.filter(word=>word.hanzi==='在').length,1);
  assert.deepEqual(new Set(wordNamed('在').meanings),new Set(['いる','ある','で','に']));
});

test('every segment and required sound rule is available at the word assigned stage, with original recording tones retained',()=>{
  for(const link of links){
    const {word}=sourceBySense.get(link.senseId),record=SPEECH_MANIFEST[link.speechKey];
    assert.equal(link.dictionarySegments.map(s=>s.hanzi).join(''),word.hanzi.replace(/[^\p{Script=Han}]/gu,''),link.id);
    assert.equal(link.dictionarySegments.length,link.surfaceSegments.length,link.id);
    assert.deepEqual(tones(link.recordedSegments),[...record.phonemes.matchAll(/[1-5]/g)].map(m=>Number(m[0])),link.id);
    for(const [index,segment] of link.dictionarySegments.entries()){
      const course=courseById.get(segment.syllableId);assert.ok(course,link.id);
      assert.equal(segment.courseBase,course.base,link.id);assert.equal(segment.stageId,course.stageId,link.id);
      assert.equal(segment.base,segment.erhua?`${segment.courseBase}r`:segment.courseBase,link.id);
      assert.equal(link.surfaceSegments[index].base,segment.base,link.id);
      assert.equal(link.recordedSegments[index].base,segment.base,link.id);
      if(segment.erhua)assert.ok(link.ruleIds.includes('erhua'),link.id);
      if(segment.tone===5)assert.ok(link.ruleIds.includes('neutral'),link.id);
    }
    const prerequisiteStages=link.dictionarySegments.map(s=>s.stageId);
    for(const id of link.ruleIds){assert.ok(ruleById.has(id),id);prerequisiteStages.push(ruleById.get(id).stageId);}
    assert.equal(link.stageId,Math.max(...prerequisiteStages),link.id);
    assert.deepEqual(sorted(link.syllableIds),sorted(unique(link.dictionarySegments.map(s=>s.syllableId))),link.id);
  }
});

test('new and cumulative word sets match the independently computed scope on all 20 stages',()=>{
  const allNew=[];
  for(let stage=1;stage<=20;stage++){
    const current=getPinyinStageWords(stage),cumulative=getPinyinStageWords(stage,{cumulative:true});
    assert.deepEqual(sorted(current.map(w=>w.id)),sorted(words.filter(w=>w.stageId===stage).map(w=>w.id)));
    assert.deepEqual(sorted(cumulative.map(w=>w.id)),sorted(words.filter(w=>w.stageId<=stage).map(w=>w.id)));
    assert.ok(cumulative.every(w=>w.dictionarySegments.every(s=>s.stageId<=stage)&&w.ruleIds.every(id=>ruleById.get(id).stageId<=stage)));
    allNew.push(...current.map(w=>w.id));
    const count=meta.stageCounts.find(row=>row.stageId===stage);
    assert.equal(count.senseCount,links.filter(link=>link.stageId===stage).length);
    assert.equal(count.cumulativeSenseCount,links.filter(link=>link.stageId<=stage).length);
  }
  assert.equal(new Set(allNew).size,1002);assert.equal(allNew.length,1002);
  assert.equal(getPinyinStageWords(19).length,3);assert.equal(getPinyinStageWords(20).length,1);
  assert.throws(()=>getPinyinStageWords(0),RangeError);assert.throws(()=>getPinyinStageWords(21),RangeError);
  for(const syllabus of PINYIN_SYLLABLES){const selected=getPinyinSyllableWords(syllabus.id,{maxStage:syllabus.stageId});assert.ok(selected.every(w=>w.stageId<=syllabus.stageId&&w.syllableIds.includes(syllabus.id)));}
  assert.match(meta.ordering,/not a measured word-frequency ranking/);
});

test('neutral tone, independent er, erhua and paired-phrase boundaries stay distinct',()=>{
  const daughter=wordNamed('女儿'),where=wordNamed('哪儿'),sons=wordNamed('儿子');
  assert.deepEqual(daughter.dictionarySegments.map(s=>s.base),['nü','er']);assert.ok(daughter.dictionarySegments.every(s=>!s.erhua));
  assert.ok(!daughter.ruleIds.includes('erhua'));
  assert.deepEqual(where.dictionarySegments.map(s=>s.base),['nar']);assert.equal(where.dictionarySegments[0].courseBase,'na');assert.ok(where.ruleIds.includes('erhua'));
  assert.equal(gradePinyinWord(['nv3','er2'],daughter).correct,true);
  assert.equal(gradePinyinWord(['nu:3','er2'],daughter).correct,true);
  assert.equal(gradePinyinWord(['nü3','er2'],daughter).correct,true);
  assert.equal(gradePinyinWord(['u:3','er2'],daughter).correct,false);
  assert.equal(gradePinyinWord(['nar3'],where).correct,true);
  assert.equal(gradePinyinWord(['na3','er2'],where).correct,false);
  assert.equal(gradePinyinWord(['er2','zi5'],sons).correct,true);
  assert.equal(gradePinyinWord(['er2','zi0'],sons).correct,true);
  assert.equal(gradePinyinWord(['er2','zi3'],sons).correct,false);
  const alternating=wordNamed('一会儿…一会儿…');assert.equal(alternating.dictionarySegments.length,4);
  assert.deepEqual(alternating.dictionarySegments.map(s=>s.hanzi),['一','会儿','一','会儿']);
  const gap=wordNamed('即使…也…');assert.equal(gap.dictionarySegments[2].boundaryBefore,true);
  assert.equal(gap.surfaceSegments[1].tone,3,'Do not join shǐ and yě across the missing phrase');
});

test('reading grading accepts complete basic or connected readings but not an invented per-position mixture',()=>{
  for(const word of words){
    assert.equal(gradePinyinWord(numbered(word.dictionarySegments),word,{reading:'either'}).correct,true,word.id);
    assert.equal(gradePinyinWord(numbered(word.surfaceSegments),word,{reading:'either'}).correct,true,word.id);
    assert.equal(gradePinyinWord(word.dictionarySegments.map((s,index)=>({text:s.base,tone:word.sourceTones[index]})),word,{reading:'either'}).correct,true,word.id);
  }
  const alternating=wordNamed('一会儿…一会儿…');
  assert.equal(gradePinyinWord(['yi1','huir4','yi1','huir4'],alternating,{reading:'either'}).correct,true);
  assert.equal(gradePinyinWord(['yi2','huir4','yi2','huir4'],alternating,{reading:'either'}).correct,true);
  assert.equal(gradePinyinWord(['yi1','huir4','yi2','huir4'],alternating,{reading:'either'}).correct,false);
  const only=wordNamed('只有…才…');
  assert.equal(gradePinyinWord(['zhi3','you3','cai2'],only,{reading:'either'}).correct,true);
  assert.equal(gradePinyinWord(['zhi2','you3','cai2'],only,{reading:'either'}).correct,true);
  for(const word of [wordNamed('干','gàn'),wordNamed('还','huán')]){
    const other=words.find(other=>other.hanzi===word.hanzi&&other.id!==word.id);
    assert.equal(gradePinyinWord(numbered(other.dictionarySegments),word,{reading:'either'}).correct,false);
  }
});

test('listening alternatives exclude same sounds and meanings within the available cumulative vocabulary',()=>{
  for(let stage=1;stage<=20;stage++){
    const bank=getPinyinStageWords(stage,{cumulative:true});
    for(const target of getPinyinStageWords(stage)){
      const signatures=word=>[word.dictionarySegments,word.surfaceSegments,word.recordedSegments].map(series=>series.map(s=>`${s.base}${s.tone}`).join('|'));
      const targetSounds=new Set(signatures(target));
      const family=bank.filter(word=>signatures(word).some(key=>targetSounds.has(key)));
      const excludedMeanings=new Set(family.flatMap(word=>word.meanings));
      const candidates=getPinyinWordDistractors(target,bank);assert.ok(candidates.length>=3,target.id);
      assert.equal(new Set(candidates.map(word=>word.meanings[0])).size,candidates.length,target.id);
      for(const candidate of candidates){assert.ok(candidate.stageId<=stage);assert.notEqual(candidate.hanzi,target.hanzi);assert.ok(!signatures(candidate).some(key=>targetSounds.has(key)));assert.ok(!candidate.meanings.some(meaning=>excludedMeanings.has(meaning)),target.id);}
    }
  }
});

test('real word quizzes respect both scopes and modes, hide answers, and finish without repeating scarce new words',()=>{
  for(let stage=1;stage<=20;stage++)for(const cumulative of [false,true])for(const mode of ['reading','listening']){
    const pool=getPinyinStageWords(stage,{cumulative}),expected=Math.min(10,pool.length),allowed=new Set(pool.map(word=>word.id));
    const picks=selectPinyinWordQuizWords(stage,{cumulative,random:()=>.31});assert.equal(picks.length,expected);
    const quiz=new PinyinWordSession({words:pool,mode,distractorWords:getPinyinStageWords(stage,{cumulative:true}),random:()=>.61});
    assert.equal(quiz.total,expected);const seen=new Set();
    while(!quiz.complete){
      const q=quiz.nextQuestion();assert.ok(allowed.has(q.itemId));assert.ok(!seen.has(q.itemId));seen.add(q.itemId);
      const word=pool.find(w=>w.id===q.itemId);
      assert.ok(!Object.hasOwn(q,'answer')&&!Object.hasOwn(q,'pinyin')&&!Object.hasOwn(q,'surfacePinyin'));
      if(mode==='reading'){
        assert.equal(q.prompt.hanzi,word.hanzi);assert.equal(q.audioId,undefined);assert.equal(q.prompt.pinyin,undefined);
        assert.equal(quiz.answer(numbered(word.dictionarySegments)).correct,true);
      }else{
        assert.equal(q.prompt,null);assert.equal(q.audioId,word.audioId);assert.equal(q.choices.length,4);
        assert.equal(new Set(q.choices.map(choice=>choice.label)).size,4);
        for(const choice of q.choices)assert.ok(words.find(w=>w.id===choice.id).stageId<=stage);
        assert.equal(quiz.phase,'announcing');const before=quiz.questionLeft;quiz.tick(20);assert.equal(quiz.questionLeft,before);
        quiz.endAudio(null,{success:false});assert.equal(quiz.phase,'announcing');quiz.endAudio();
        assert.equal(quiz.answer(word.id).correct,true);
      }
    }
    assert.equal(quiz.answered,expected);assert.equal(seen.size,expected);assert.equal(quiz.nextQuestion(),null);
  }
});

test('the committed bridge can be reproduced without speech generation or local model artefacts',()=>{
  const run=spawnSync('python3',['scripts/build_pinyin_word_links.py','--check'],{cwd:new URL('..',import.meta.url),encoding:'utf8'});
  assert.equal(run.status,0,run.stderr||run.stdout);
});
