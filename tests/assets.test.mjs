import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {VOCABULARY} from '../src/data/vocabulary.js';
import {SPEECH_MANIFEST} from '../src/data/speech-manifest.js';
import {speechKey} from '../src/speech.js';

function assertSpeechEncoding(bytes,sound) {
  if(sound.src.endsWith('.mp3')) {
    assert.ok(bytes.subarray(0,3).toString()==='ID3'||bytes[0]===255,`Not an MP3: ${sound.src}`);
    return;
  }
  assert.ok(sound.src.endsWith('.wav'),`Unsupported speech container: ${sound.src}`);
  assert.equal(bytes.subarray(0,4).toString(),'RIFF',sound.src);
  assert.equal(bytes.subarray(8,12).toString(),'WAVE',sound.src);
  assert.equal(bytes.readUInt32LE(4)+8,bytes.length,`Truncated WAVE: ${sound.src}`);
  let format=null,dataBytes=null;
  for(let offset=12;offset+8<=bytes.length;) {
    const id=bytes.subarray(offset,offset+4).toString(),size=bytes.readUInt32LE(offset+4),start=offset+8;
    assert.ok(start+size<=bytes.length,`Truncated ${id} chunk: ${sound.src}`);
    if(id==='fmt '){assert.ok(size>=16);format={encoding:bytes.readUInt16LE(start),channels:bytes.readUInt16LE(start+2),rate:bytes.readUInt32LE(start+4),byteRate:bytes.readUInt32LE(start+8),blockAlign:bytes.readUInt16LE(start+12),bits:bytes.readUInt16LE(start+14)};}
    if(id==='data')dataBytes=size;
    offset=start+size+(size%2);
  }
  assert.ok(format&&dataBytes>0,`Missing WAVE format/audio: ${sound.src}`);
  assert.equal(format.encoding,1,`Expected integer PCM: ${sound.src}`);
  assert.equal(format.channels,1);assert.equal(format.rate,24000);assert.ok([16,24].includes(format.bits));
  assert.equal(format.blockAlign,format.channels*format.bits/8);
  assert.equal(format.byteRate,format.rate*format.blockAlign);assert.equal(dataBytes%format.blockAlign,0);
  const duration=dataBytes/format.byteRate;
  assert.ok(Math.abs(duration-sound.duration)<=.001,`WAVE duration mismatch: ${sound.src}`);
}

test('1000 canonical words provide 2000 directional prompts and every reading has synthesized audio',()=>{
  assert.equal(VOCABULARY.length,1000);assert.equal(new Set(VOCABULARY.map(v=>v.hanzi)).size,1000);
  const catalogue=new Map(Object.entries(SPEECH_MANIFEST).map(([key,m])=>{const cut=key.indexOf('|');return[speechKey(key.slice(0,cut),key.slice(cut+1)),m];}));
  const expected=new Set();
  for(const word of VOCABULARY)for(const sense of word.senses||[word]) {
    const key=speechKey(word.hanzi,sense.expectedPinyin||sense.pinyin);expected.add(key);const sound=catalogue.get(key);
    assert.ok(sound,`Missing voice for ${key}`);assert.equal(sound.readingControlled,true);
    assert.ok(sound.src.startsWith('./assets/speech/'));assert.ok(sound.duration>0&&sound.duration<10);
    const path=new URL('../'+sound.src,import.meta.url);assert.ok(fs.statSync(path).size>500);
    assertSpeechEncoding(fs.readFileSync(path),sound);
    assert.ok(sense.kanaAnswers.every(value=>/^[ぁ-ゖー]+$/u.test(value)));
  }
  assert.equal(expected.size,1002);assert.equal(catalogue.size,1002);
});
test('different readings of 干 and 还 have distinct phonemes and generated audio files',()=>{
  for(const [hanzi,a,b] of [['干','gàn','gān'],['还','huán','hái']]) {
    const first=SPEECH_MANIFEST[`${hanzi}|${a}`],second=SPEECH_MANIFEST[`${hanzi}|${b}`];
    assert.notEqual(first.phonemes,second.phonemes);assert.notEqual(first.src,second.src);
    assert.notDeepEqual(fs.readFileSync(new URL('../'+first.src,import.meta.url)),fs.readFileSync(new URL('../'+second.src,import.meta.url)));
  }
});
test('dictionary tones for modal 得 and measure-word 个 are not incorrectly neutralized',()=>{
  assert.match(SPEECH_MANIFEST['得|děi'].phonemes,/ㄉㄟ3/);
  assert.match(SPEECH_MANIFEST['个|gè'].phonemes,/ㄍㄜ4/);
});
