import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {SPEECH_MANIFEST} from '../src/data/speech-manifest.js';

const audioPath=src=>new URL('../'+src,import.meta.url);
const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const isHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

test('tail cleanup keeps all 1002 curated characters, readings and phoneme plans unchanged',()=>{
  const plan=Object.keys(SPEECH_MANIFEST).sort().map(key=>{const r=SPEECH_MANIFEST[key];return [key,r.hanzi,r.pinyin,r.phonemes];});
  // Baseline: ecf6adc, before the isolated-tail cleanup. A future intentional
  // pronunciation correction must review and update this fingerprint explicitly.
  assert.equal(sha256(JSON.stringify(plan)),'d505d0e3678c9a63a5f2555e4ad12eb70bc3f02accf17b76f4b0172766e1bf3d');
});

// These assertions verify coverage, retained files and edit boundaries. Acoustic
// preservation and perceptual pronunciation quality require the separate audit.
test('every pronunciation has an explicit tail audit and unchanged files retain their original bytes',()=>{
  assert.equal(Object.keys(SPEECH_MANIFEST).length,1002);
  for(const [key,sound] of Object.entries(SPEECH_MANIFEST)) {
    const edit=sound.tailCleanup;
    assert.ok(edit,`Missing tail audit: ${key}`);
    assert.equal(edit.revision,'isolated-tail-v1',key);
    assert.equal(typeof edit.applied,'boolean',key);
    assert.ok(Number.isFinite(edit.originalDuration)&&edit.originalDuration>0,key);
    assert.ok(isHash(edit.originalSha256),`Missing original hash: ${key}`);
    assert.match(edit.originalSrc,/^\.\/assets\/speech\/[a-f0-9]+\.mp3$/,key);
    if(!edit.applied&&!sound.fricationCleanup?.applied&&!sound.terminalRelease?.applied) {
      assert.equal(sound.src,edit.originalSrc,`Unchanged pronunciation moved: ${key}`);
      assert.ok(Math.abs(sound.duration-edit.originalDuration)<=.001,`Unchanged duration: ${key}`);
      assert.equal(edit.fadeStart,null,key);assert.equal(edit.trimEnd,null,key);
      assert.equal(sha256(fs.readFileSync(audioPath(sound.src))),edit.originalSha256,`Unchanged audio bytes differ: ${key}`);
    }
  }
});

test('historical tail edits preserve their pre-fade samples and documented output even after later cleanup',()=>{
  let changed=0;
  for(const [key,sound] of Object.entries(SPEECH_MANIFEST)) {
    const edit=sound.tailCleanup;if(!edit?.applied)continue;changed++;
    if(sound.terminalRelease?.applied)assert.ok(edit.resultSrc&&Number.isFinite(edit.resultDuration),`Missing historical tail result: ${key}`);
    const resultSrc=edit.resultSrc||sound.src,resultDuration=edit.resultDuration??sound.duration;
    assert.ok(resultSrc.endsWith('.wav'),`Cleaned audio must use lossless PCM: ${key}`);
    assert.notEqual(resultSrc,edit.originalSrc,key);
    assert.ok(Number.isFinite(edit.fadeStart)&&edit.fadeStart>0,key);
    assert.ok(Number.isFinite(edit.trimEnd)&&edit.trimEnd>edit.fadeStart,key);
    assert.ok(edit.trimEnd<edit.originalDuration,`Trim exceeds original duration: ${key}`);
    assert.ok(Math.abs(edit.trimEnd-edit.fadeStart-.015)<=2/24000,`Unexpected fade length: ${key}`);
    assert.equal(edit.paddingSeconds,.04,key);
    assert.ok(Math.abs(resultDuration-(edit.trimEnd+edit.paddingSeconds))<=.001,`Output duration/padding mismatch: ${key}`);
    const bytes=fs.readFileSync(audioPath(resultSrc));let data,bits;
    for(let offset=12;offset+8<=bytes.length;){const size=bytes.readUInt32LE(offset+4),id=bytes.toString('ascii',offset,offset+4);if(id==='fmt ')bits=bytes.readUInt16LE(offset+8+14);if(id==='data')data=bytes.subarray(offset+8,offset+8+size);offset+=8+size+(size%2);}
    assert.equal(bits,24,`Expected PCM24 after cleanup: ${key}`);
    assert.ok(data,`Missing PCM samples: ${key}`);
    assert.ok(Number.isInteger(edit.preservedFrames)&&edit.preservedFrames>0,key);
    assert.equal(edit.preservedFrames,Math.round(edit.fadeStart*24000),key);
    assert.ok(isHash(edit.preservedPrefixSha256),`Missing preserved prefix hash: ${key}`);
    assert.equal(sha256(data.subarray(0,edit.preservedFrames*3)),edit.preservedPrefixSha256,`Pre-fade PCM changed: ${key}`);
    assert.ok(Number.isFinite(edit.prefixMaxAbsoluteError)&&edit.prefixMaxAbsoluteError>=0&&edit.prefixMaxAbsoluteError<=2**-23+1e-12,`Pre-fade quantization exceeds PCM24: ${key}`);
    // Applied output is 24-bit mono 24kHz. The final 40ms must contain exactly
    // silence, rather than carrying the discarded late lobe into a new file.
    const silenceBytes=Math.round(edit.paddingSeconds*24000)*3;
    assert.ok(data.length>silenceBytes,key);
    assert.ok(data.subarray(data.length-silenceBytes).every(byte=>byte===0),`Nonzero documented silence: ${key}`);
  }
  assert.ok(changed>0,'No cleaned audio was published');
});

test('reported face, do and how-many pronunciations use the cleaned files without changing their phonemes',()=>{
  for(const key of ['脸|liǎn','干|gàn','几|jǐ']) {
    const sound=SPEECH_MANIFEST[key];assert.ok(sound?.tailCleanup?.applied,`Known late component remains untreated: ${key}`);
    assert.equal(sound.readingControlled,true,key);
  }
  assert.equal(SPEECH_MANIFEST['脸|liǎn'].pinyin,'liǎn');
  assert.equal(SPEECH_MANIFEST['干|gàn'].pinyin,'gàn');
  assert.equal(SPEECH_MANIFEST['几|jǐ'].pinyin,'jǐ');
  assert.match(SPEECH_MANIFEST['脸|liǎn'].phonemes,/3\.$/);
  assert.match(SPEECH_MANIFEST['干|gàn'].phonemes,/4\.$/);
  assert.match(SPEECH_MANIFEST['几|jǐ'].phonemes,/3\.$/);
});
