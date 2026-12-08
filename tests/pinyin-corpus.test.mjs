import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  PINYIN_SYLLABLES as syllables, PINYIN_ITEMS as items,
  PINYIN_STAGES as stages, PINYIN_AUDIO_MANIFEST as audio,
  PINYIN_CORPUS_META as meta, PINYIN_RULES as rules,
} from '../src/data/pinyin-curriculum.js';
import {PinyinSession} from '../src/pinyin-core.js';
import {emptyPinyinProfile,completePinyinTest,getPinyinProgress} from '../src/pinyin-records.js';

const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const sorted=values=>[...values].sort();
const ascii=base=>base.normalize('NFC').replaceAll('ü','v');
const byId=new Map(items.map(item=>[item.id,item]));
const bySyllable=new Map(syllables.map(syllable=>[syllable.id,syllable]));
// Frozen release scope, independently reviewed before accepting generated data.
// An intentional curriculum revision must explicitly review this fingerprint.
const INVENTORY_SHA256='9c5f9473719fa4c64437a7744e7a7b45b9e658505dc2ddc4d9f2d1da2c3108ad';
const EXCLUDED_TONES=['bang2','yo2','yo3','yo4'];
const TONE_MARKS=new Map([['\u0304',1],['\u0301',2],['\u030c',3],['\u0300',4]]);

// This parser is deliberately separate from the game's grading implementation.
function readingKey(text) {
  const source=String(text).normalize('NFC').toLowerCase().replaceAll('u:','ü').replaceAll('v','ü').replace(/\s+/gu,'');
  const number=/([1-5])$/.exec(source);let value=number?source.slice(0,-1):source,tone=number?Number(number[1]):null;
  const marks=[...value.normalize('NFD')].filter(char=>TONE_MARKS.has(char));
  assert.ok(marks.length<=1,`Multiple tones in ${text}`);
  if(marks.length){const marked=TONE_MARKS.get(marks[0]);if(tone!==null)assert.equal(tone,marked,text);tone=marked;}
  const base=[...value.normalize('NFD')].filter(char=>!TONE_MARKS.has(char)).join('').normalize('NFC');
  assert.match(base,/^[a-zü]+$/u,text);assert.ok(tone!==null,`No explicit tone: ${text}`);
  return ascii(base)+tone;
}

test('pinyin curriculum retains the reviewed 410-syllable scope and documented source adjustments',()=>{
  assert.equal(syllables.length,410);assert.equal(new Set(syllables.map(s=>s.base)).size,410);
  assert.equal(new Set(syllables.map(s=>s.id)).size,410);
  assert.equal(hash(sorted(syllables.map(s=>s.base)).join('\n')),INVENTORY_SHA256);
  const source=meta.inventorySource;
  assert.match(source.sha256,/^[a-f0-9]{64}$/);assert.ok(source.url.startsWith('https://'));
  const reconstructed=new Set(source.originalInventory);
  for(const exception of source.excluded){assert.ok(reconstructed.delete(exception.base),exception.base);assert.ok(exception.reason);}
  for(const added of source.added)reconstructed.add(added);
  assert.deepEqual(sorted(reconstructed),sorted(syllables.map(s=>ascii(s.base))));
  assert.deepEqual(sorted(source.inventory),sorted(reconstructed));
  assert.equal(meta.syllableCount,syllables.length);
});

test('all 20 stages are disjoint, exhaustive and ordered by the declared syllable-frequency estimate',()=>{
  assert.deepEqual(stages.map(s=>s.id),Array.from({length:20},(_,i)=>i+1));
  const all=stages.flatMap(s=>s.syllableIds);
  assert.equal(all.length,410);assert.equal(new Set(all).size,410);
  assert.deepEqual(sorted(all),sorted(bySyllable.keys()));
  assert.ok(stages.every(s=>s.syllableIds.length===20||s.syllableIds.length===21));
  for(const [index,id] of all.entries())assert.equal(bySyllable.get(id).rank,index+1,id);
  for(const stage of stages)for(const id of stage.syllableIds)assert.equal(bySyllable.get(id).stageId,stage.id,id);
  const ordered=all.map(id=>bySyllable.get(id));
  for(const [index,s] of ordered.entries()){
    assert.ok(Number.isInteger(s.frequency.weight)&&s.frequency.weight>=0,s.id);
    assert.equal(s.frequency.source,'subtlex');assert.equal(s.frequency.unit,'estimated-syllable-tokens');
    if(index){const previous=ordered[index-1];assert.ok(previous.frequency.weight>=s.frequency.weight,s.id);
      if(previous.frequency.weight===s.frequency.weight)assert.ok(ascii(previous.base)<ascii(s.base),s.id);}
  }
  assert.equal(meta.frequencySource.corpus,'SUBTLEX-CH film/TV subtitles');
  assert.ok(meta.frequencySource.method.includes('first listed pronunciation'));
  assert.ok(meta.frequencySource.ambiguousRows>0);assert.match(meta.frequencySource.sha256,/^[a-f0-9]{64}$/);
});

test('the playable tone set is exactly the frozen inventory minus explicitly documented omissions',()=>{
  const expected=syllables.flatMap(s=>[1,2,3,4].map(tone=>ascii(s.base)+tone)).filter(key=>!EXCLUDED_TONES.includes(key));
  assert.equal(items.length,1636);assert.equal(new Set(items.map(i=>i.id)).size,items.length);
  assert.deepEqual(sorted(items.map(i=>readingKey(i.numbered))),sorted(expected));
  assert.deepEqual(sorted(meta.excludedToneVariants.map(e=>ascii(e.base)+e.tone)),sorted(EXCLUDED_TONES));
  for(const entry of meta.excludedToneVariants)assert.ok(typeof entry.reason==='string'&&entry.reason.length>10);
  assert.equal(meta.itemCount,items.length);assert.equal(meta.availableItemCount,items.length);
  for(const syllable of syllables){
    const variants=items.filter(item=>item.syllableId===syllable.id);
    assert.deepEqual(syllable.variants.map(i=>i.id),variants.map(i=>i.id));
    assert.ok(variants.some(i=>i.id===syllable.primaryItemId),syllable.id);
    for(const item of variants){assert.equal(item.base,syllable.base);assert.equal(item.stageId,syllable.stageId);assert.equal(item.rank,syllable.rank);}
  }
});

test('every marked spelling, number and source label points to the same syllable and tone',()=>{
  for(const item of items){
    const expected=ascii(item.base)+item.tone;
    assert.equal(readingKey(item.pinyin),expected,item.id);
    assert.equal(readingKey(item.marked),expected,item.id);
    assert.equal(readingKey(item.numbered),expected,item.id);
    assert.equal(item.pinyin,item.pinyin.normalize('NFC'),item.id);
    const source=audio[item.audioId];assert.ok(source,item.audioId);
    // jv4 is the upstream file-name alias for the standard spelling ju4.
    const label=source.sourceLabel==='jv4'?'ju4':source.sourceLabel;
    assert.equal(readingKey(label),expected,item.id);
    assert.equal(item.audio.src,source.src,item.id);assert.equal(item.audio.duration,source.duration,item.id);
  }
  for(const [id,marked] of Object.entries({'py-liu-4':'liù','py-gui-4':'guì','py-lv-4':'lǜ','py-nv-3':'nǚ','py-lve-4':'lüè','py-ju-4':'jù','py-ou-3':'ǒu'}))assert.equal(byId.get(id)?.pinyin,marked,id);
  assert.equal(new Set(items.map(item=>audio[item.audioId].sha256)).size,items.length,'Different tone questions must not reuse identical files');
});

test('reading prompts have a real dictionary-matched example and nonlexical tone shapes never invent a meaning',()=>{
  for(const item of items){
    if(item.readingEligible){
      assert.ok(item.hanzi&&item.meaning,item.id);assert.match(item.hanzi,/^\p{Script=Han}$/u,item.id);
      assert.deepEqual(item.requiredDirections,['reading','listening'],item.id);
      assert.equal(item.lexicalExampleVerification.dictionaryChecked,true,item.id);
      assert.equal(readingKey(item.sourceReading),readingKey(item.numbered),item.id);
      assert.equal(item.exampleSource.dictionary,'CC-CEDICT',item.id);
      assert.equal(readingKey(item.exampleSource.numbered),readingKey(item.numbered),item.id);
      assert.equal(item.exampleSource.entryKey,`${item.hanzi}|${item.numbered}`,item.id);
      assert.equal(item.exampleSource.release,meta.dictionarySource.date,item.id);
      assert.ok(item.exampleSource.url.startsWith('https://www.mdbg.net/'),item.id);
    }else{
      assert.equal(item.hanzi,'',item.id);assert.equal(item.meaning,'',item.id);
      assert.deepEqual(item.requiredDirections,['listening'],item.id);
      assert.equal(item.lexicalExampleVerification.dictionaryChecked,false,item.id);
    }
  }
  const noReading=syllables.filter(s=>!items.some(i=>i.syllableId===s.id&&i.readingEligible)).map(s=>s.base);
  assert.deepEqual(sorted(noReading),['lo','me']);
  assert.equal(meta.readingItemCount,items.filter(i=>i.readingEligible).length);
  assert.match(meta.dictionarySource.sha256,/^[a-f0-9]{64}$/);
});

function inspectWave(bytes,record,id){
  assert.equal(bytes.toString('ascii',0,4),'RIFF',id);assert.equal(bytes.toString('ascii',8,12),'WAVE',id);
  assert.equal(bytes.readUInt32LE(4)+8,bytes.length,id);
  let format,dataSize;
  for(let at=12;at+8<=bytes.length;){const name=bytes.toString('ascii',at,at+4),size=bytes.readUInt32LE(at+4),start=at+8;
    assert.ok(start+size<=bytes.length,`Truncated ${id}/${name}`);
    if(name==='fmt '){assert.ok(size>=16);format={encoding:bytes.readUInt16LE(start),channels:bytes.readUInt16LE(start+2),rate:bytes.readUInt32LE(start+4),byteRate:bytes.readUInt32LE(start+8),align:bytes.readUInt16LE(start+12),bits:bytes.readUInt16LE(start+14)};}
    if(name==='data')dataSize=size;at=start+size+(size%2);
  }
  assert.ok(format&&dataSize>0,id);assert.equal(format.encoding,1,id);assert.equal(format.channels,1,id);
  assert.ok([16,24].includes(format.bits),id);assert.equal(format.align,format.channels*format.bits/8,id);
  assert.equal(format.byteRate,format.rate*format.align,id);assert.equal(dataSize%format.align,0,id);
  assert.ok(Math.abs(dataSize/format.byteRate-record.duration)<.001,id);
}

test('every shipped pinyin recording matches its fingerprint, container and complete attribution',()=>{
  assert.equal(Object.keys(audio).length,meta.audioCount);
  const credits=new Map(meta.audioSources.map(source=>[source.id,source]));
  const paths=new Set();
  for(const [id,record] of Object.entries(audio)){
    assert.match(record.src,/^\.\/assets\/pinyin-speech\/[a-z0-9/-]+\.(?:mp3|wav)$/i,id);
    assert.ok(!paths.has(record.src),`Duplicate destination: ${id}`);paths.add(record.src);
    assert.ok(Number.isFinite(record.duration)&&record.duration>.1&&record.duration<10,id);
    assert.equal(record.kind,'native-recording',id);assert.ok(credits.has(record.provenanceId),id);
    assert.ok(record.author&&record.license&&record.licenseUrl&&record.licenseEvidence,id);
    assert.ok(record.originalUrl.startsWith('https://'),id);assert.match(record.originalSha256,/^[a-f0-9]{64}$/,id);
    const bytes=fs.readFileSync(new URL('../'+record.src,import.meta.url));
    assert.equal(bytes.length,record.bytes,id);assert.equal(hash(bytes),record.sha256,id);
    if(record.unchangedBytes)assert.equal(record.sha256,record.originalSha256,id);
    else {assert.ok(record.conversion,id);assert.ok(record.pcmMaxAbsoluteError<=2**-23+1e-12,id);}
    if(record.src.endsWith('.wav'))inspectWave(bytes,record,id);
    else assert.ok(bytes.toString('ascii',0,3)==='ID3'||bytes[0]===255,`Not MP3: ${id}`);
    assert.equal(record.speechVerification.decoded,true,id);assert.equal(record.speechVerification.sourceLabelChecked,true,id);
    assert.equal(record.speechVerification.humanListeningReviewed,false,id);
    assert.equal(record.speechVerification.allPhonemesVerified,false,id);
  }
  assert.equal(meta.syntheticAudioCount,0);assert.equal(meta.nativeAudioCount,Object.keys(audio).length);
  assert.equal(meta.verification.humanListeningAllFiles,false);assert.equal(meta.verification.fullPhoneticAccuracyCertified,false);
});

test('reported broken recordings are replaced with the independently retrieved originals or excluded before study',()=>{
  const replacements={
    'py-san-1':'b0061957acf0106debf338a8d1b6bb38019b9f06e9daf6d6a67b9b4dc01507f1',
    'py-bang-4':'0d7282d8e34bd5f1ad770d06aaa093a6b982d6bd04f96957ba96bce5b48f68c1',
    'py-zhu-2':'7b1d6d9db431769e5a3d2ba294f67308d776a48f44074a8d8113f4f65771d526',
    'py-zhu-4':'e20bd90b7199bcbac36df274788fce7ae93f62455369a1b4c26182ce9ccd617b',
  };
  for(const [id,originalHash] of Object.entries(replacements)){
    assert.equal(audio[id].originalSha256,originalHash,id);
    assert.ok(audio[id].originalUrl.startsWith('https://upload.wikimedia.org/'),id);
    assert.ok(audio[id].replacementFor.includes('/syllabs/'),id);
  }
  assert.equal(byId.has('py-bang-2'),false);assert.equal(Object.hasOwn(audio,'py-bang-2'),false);
  assert.ok(bySyllable.has('py-bang'));assert.ok(items.filter(i=>i.syllableId==='py-bang').length>=1);
  assert.ok(!items.some(i=>i.tone===5));
});

test('word-level sound rules use complete recordings and retain lexical/surface tone distinctions',()=>{
  const ids=new Set();
  for(const rule of rules){assert.ok(!ids.has(rule.id),rule.id);ids.add(rule.id);
    for(const example of rule.examples||[]){assert.ok(example.hanzi&&example.pinyin,rule.id);assert.ok(audio[example.audioId],example.audioId);assert.equal(example.audioAvailable,true);}
  }
  for(const required of ['neutral','third-tone','bu-tone','yi-tone','umlaut','yw','short-finals','tone-mark','erhua','boundary'])assert.ok(ids.has(required),required);
  const third=rules.find(r=>r.id==='third-tone'),bu=rules.find(r=>r.id==='bu-tone');
  assert.deepEqual(third.lexicalTones,[3,3]);assert.deepEqual(third.surfaceTones,[2,3]);
  assert.deepEqual(bu.lexicalTones,[4,4]);assert.deepEqual(bu.surfaceTones,[2,4]);
});

test('the real corpus can complete all 20 stages and checkpoints retain every required direction',()=>{
  let profile=emptyPinyinProfile();
  for(const stage of stages){
    const set=new Set(stage.syllableIds),bank=items.filter(item=>set.has(item.syllableId));
    let session=new PinyinSession({items:bank,activity:'test',stageId:stage.id,random:()=>.37});
    const expected=bank.reduce((sum,item)=>sum+1+Number(item.readingEligible),0);
    assert.equal(session.coverage.total,expected);const observed=new Set();
    while(!session.complete){
      const q=session.nextQuestion(),item=byId.get(q.itemId);assert.ok(set.has(item.syllableId));
      const key=`${q.itemId}:${q.direction}`;assert.ok(!observed.has(key),key);observed.add(key);
      if(q.direction==='reading')assert.deepEqual(q.prompt,{hanzi:item.hanzi,meaning:item.meaning});
      else {assert.equal(q.prompt,null);assert.equal(q.audioId,item.audioId);assert.equal(session.phase,'announcing');session.endAudio();}
      assert.equal(session.answer(item.numbered).correct,true,item.id);
      if(session.answered===10){const snapshot=session.snapshot();session=new PinyinSession({items:bank,activity:'test',stageId:stage.id,random:()=>.37,snapshot});assert.equal(session.coverage.passed,10);}
    }
    assert.equal(observed.size,expected);assert.equal(session.coverage.remaining,0);assert.equal(session.snapshot().queue.length,0);
    profile=completePinyinTest(profile,session);assert.equal(getPinyinProgress(profile).clearedCount,stage.id);
  }
  assert.equal(getPinyinProgress(profile).unlockedCount,20);
});
