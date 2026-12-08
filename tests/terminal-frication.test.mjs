import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {SPEECH_MANIFEST} from '../src/data/speech-manifest.js';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=src=>fs.readFileSync(new URL('../'+src,import.meta.url));
function data(bytes){let offset=12;while(offset+8<=bytes.length){const n=bytes.readUInt32LE(offset+4),id=bytes.toString('ascii',offset,offset+4);offset+=8;if(id==='data')return bytes.subarray(offset,offset+n);offset+=n+(n%2);}throw Error('Missing data');}
test('connected frication edits retain every pre-fade PCM24 sample and correct phonemes',()=>{
 const expected={'难|nán':[.640,.665,'ㄋㄢ2.'],'明白|míng bai':[.800,.830,null]};
 for(const [key,[start,end,phonemes]] of Object.entries(expected)){
  const r=SPEECH_MANIFEST[key],edit=r.fricationCleanup;assert.equal(edit.revision,'terminal-frication-v2');assert.equal(edit.fadeStart,start);assert.equal(edit.trimEnd,end);
  if(r.terminalRelease?.applied)assert.ok(edit.resultSrc&&Number.isFinite(edit.resultDuration),`Missing historical frication result: ${key}`);
  const resultSrc=edit.resultSrc||r.src,resultDuration=edit.resultDuration??r.duration;
  assert.equal(hash(read(edit.sourceSrc)),edit.sourceSha256);assert.equal(edit.preservedFrames,Math.round(start*24000));
  const pcm=data(read(resultSrc));assert.equal(hash(pcm.subarray(0,edit.preservedFrames*3)),edit.preservedPrefixSha256);
  assert.ok(edit.prefixMaxAbsoluteError<=2**-23+1e-12);assert.ok(Math.abs(resultDuration-(end+.04))<1/24000);assert.ok(pcm.subarray(pcm.length-960*3).every(b=>b===0));
  if(phonemes)assert.equal(r.phonemes,phonemes);assert.equal(r.readingControlled,true);
 }
});
test('the historical v2 frication ledger contains only the two reviewed recordings',()=>{
 assert.deepEqual(Object.keys(SPEECH_MANIFEST).filter(key=>SPEECH_MANIFEST[key].fricationCleanup).sort(),['明白|míng bai','难|nán'].sort());
});
