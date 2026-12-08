import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {SPEECH_MANIFEST} from '../src/data/speech-manifest.js';
import {getStageWords} from '../src/stages.js';
import {speechKey} from '../src/speech.js';

const SAMPLE_RATE=24000;
// Silero's cross-check uses 512-sample frames at 16kHz on a zero-padded
// waveform. Its endpoint may extend one frame past the original file; it is
// not used as the trim point and is retained un-clamped in the audit record.
const VAD_FRAME_SECONDS=512/16000;
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const isHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const read=src=>fs.readFileSync(new URL('../'+src,import.meta.url));
const MANUAL={
  '大|dà':{start:.615,end:.640,sha:'7d0e7c205045277faa7cc9dfc41fbcd52ee18d82a9d55821a4acc7c718f1eff7'},
  '给|gěi':{start:.6225,end:.6475,sha:'b08f281e672bdfc22d2384cfa7d83baf5664afb7017440765b28053f0c21eb46'},
};
function pcm24(bytes,key) {
  assert.equal(bytes.toString('ascii',0,4),'RIFF',key);assert.equal(bytes.toString('ascii',8,12),'WAVE',key);
  assert.equal(bytes.readUInt32LE(4)+8,bytes.length,`Incomplete WAVE: ${key}`);
  let format,data;
  for(let offset=12;offset+8<=bytes.length;) {
    const id=bytes.toString('ascii',offset,offset+4),size=bytes.readUInt32LE(offset+4),start=offset+8;
    assert.ok(start+size<=bytes.length,`Truncated ${id} chunk: ${key}`);
    if(id==='fmt '){assert.ok(size>=16,key);format={type:bytes.readUInt16LE(start),channels:bytes.readUInt16LE(start+2),rate:bytes.readUInt32LE(start+4),byteRate:bytes.readUInt32LE(start+8),align:bytes.readUInt16LE(start+12),bits:bytes.readUInt16LE(start+14)};}
    if(id==='data')data=bytes.subarray(start,start+size);
    offset=start+size+(size%2);
  }
  assert.deepEqual(format,{type:1,channels:1,rate:SAMPLE_RATE,byteRate:SAMPLE_RATE*3,align:3,bits:24},key);
  assert.ok(data?.length>0,key);assert.equal(data.length%3,0,key);
  return data;
}

// These are reproducibility and waveform-edit contracts. They do not certify
// native-speaker pronunciation or claim that every original release was a defect.
test('terminal release v3 covers all 1002 readings with traceable unchanged input files',()=>{
  assert.equal(Object.keys(SPEECH_MANIFEST).length,1002);
  for(const [key,sound] of Object.entries(SPEECH_MANIFEST)) {
    const edit=sound.terminalRelease;
    assert.ok(edit,`Missing v3 terminal release: ${key}`);assert.equal(edit.revision,'word-release-v3',key);assert.equal(edit.applied,true,key);
    assert.match(edit.sourceSrc,/^\.\/assets\/speech\/[a-z0-9-]+\.(?:mp3|wav)$/,key);
    assert.ok(isHash(edit.sourceSha256),key);assert.equal(hash(read(edit.sourceSrc)),edit.sourceSha256,`Input source changed: ${key}`);
    assert.ok(Number.isFinite(edit.sourceDuration)&&edit.sourceDuration>0,key);
    assert.notEqual(sound.src,edit.sourceSrc,key);assert.ok(sound.src.endsWith('.wav'),key);
    const previous=sound.fricationCleanup?.applied?sound.fricationCleanup:sound.tailCleanup?.applied?sound.tailCleanup:null;
    if(previous){assert.equal(edit.sourceSrc,previous.resultSrc,key);assert.ok(Math.abs(edit.sourceDuration-previous.resultDuration)<1/SAMPLE_RATE,key);}
    else {assert.equal(edit.sourceSrc,sound.tailCleanup.originalSrc,key);assert.equal(edit.sourceSha256,sound.tailCleanup.originalSha256,key);}
  }
});

test('all v3 outputs keep every pre-fade PCM24 byte and contain only the documented fade and final silence',()=>{
  for(const [key,sound] of Object.entries(SPEECH_MANIFEST)) {
    const edit=sound.terminalRelease;assert.ok(edit,key);
    assert.ok(Number.isFinite(edit.fadeStart)&&edit.fadeStart>0,key);
    assert.ok(Number.isFinite(edit.trimEnd)&&edit.trimEnd>edit.fadeStart&&edit.trimEnd<=edit.sourceDuration,key);
    assert.ok(Math.abs(edit.trimEnd-edit.fadeStart-.025)<=2/SAMPLE_RATE,`Unexpected fade length: ${key}`);
    assert.equal(edit.paddingSeconds,.04,key);
    assert.ok(Number.isInteger(edit.preservedFrames)&&edit.preservedFrames>0,key);
    assert.equal(edit.preservedFrames,Math.round(edit.fadeStart*SAMPLE_RATE),key);
    assert.ok(isHash(edit.preservedPrefixSha256),key);
    const pcm=pcm24(read(sound.src),key),paddingFrames=Math.round(edit.paddingSeconds*SAMPLE_RATE);
    assert.equal(pcm.length/3,Math.round(edit.trimEnd*SAMPLE_RATE)+paddingFrames,`Unexpected output frames: ${key}`);
    assert.ok(Math.abs(sound.duration-pcm.length/(SAMPLE_RATE*3))<1/SAMPLE_RATE,`Manifest duration mismatch: ${key}`);
    assert.equal(hash(pcm.subarray(0,edit.preservedFrames*3)),edit.preservedPrefixSha256,`Changed pre-fade samples: ${key}`);
    assert.ok(Number.isFinite(edit.prefixMaxAbsoluteError)&&edit.prefixMaxAbsoluteError>=0&&edit.prefixMaxAbsoluteError<=2**-23+1e-12,key);
    assert.ok(pcm.subarray(pcm.length-paddingFrames*3).every(byte=>byte===0),`Nonzero final silence: ${key}`);
  }
});

test('automatic boundaries respect protection and VAD guards; manual boundaries are exactly source-pinned',()=>{
  const manualKeys=[],automaticKeys=[];
  for(const [key,sound] of Object.entries(SPEECH_MANIFEST)) {
    const edit=sound.terminalRelease;assert.ok(edit,key);
    assert.ok(Number.isFinite(edit.protectedEnd)&&edit.protectedEnd>=0,key);
    assert.ok(Number.isFinite(edit.vadEnd)&&edit.vadEnd>=0&&edit.vadEnd<=edit.sourceDuration+VAD_FRAME_SECONDS+1/SAMPLE_RATE,key);
    if(MANUAL[key]) {
      manualKeys.push(key);const expected=MANUAL[key];assert.equal(edit.decision,'reviewed-manual-boundary',key);
      assert.equal(edit.sourceSha256,expected.sha,key);assert.equal(edit.fadeStart,expected.start,key);assert.equal(edit.trimEnd,expected.end,key);
    }else{
      automaticKeys.push(key);assert.equal(edit.decision,'automatic-protected-end',key);
      assert.ok(Math.abs(edit.fadeStart-edit.protectedEnd-.005)<=2/SAMPLE_RATE,`Fade starts before the protected region ends: ${key}`);
      assert.ok(edit.vadEnd-edit.trimEnd<=.080+1/SAMPLE_RATE,`VAD guard exceeded: ${key}`);
    }
  }
  assert.deepEqual(manualKeys.sort(),Object.keys(MANUAL).sort());assert.equal(automaticKeys.length,1000);
});

test('every reading in stages one and two uses the v3 release files',()=>{
  const catalog=new Map(Object.entries(SPEECH_MANIFEST).map(([key,r])=>{const cut=key.indexOf('|');return [speechKey(key.slice(0,cut),key.slice(cut+1)),r];}));
  for(const [stageId,expectedCount] of [[1,52],[2,50]]) {
    const keys=new Set(getStageWords(stageId).flatMap(word=>(word.senses||[word]).map(sense=>speechKey(word.hanzi,sense.expectedPinyin||sense.pinyin))));
    assert.equal(keys.size,expectedCount,`Stage ${stageId}`);
    for(const key of keys){const sound=catalog.get(key);assert.ok(sound,key);assert.equal(sound.terminalRelease?.revision,'word-release-v3',key);assert.equal(sound.terminalRelease?.applied,true,key);}
  }
});
