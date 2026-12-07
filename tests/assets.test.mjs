import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {VOCABULARY} from '../src/data/vocabulary.js';
import {SPEECH_MANIFEST} from '../src/data/speech-manifest.js';
import {speechKey} from '../src/speech.js';

test('1000 canonical words provide 2000 directional prompts and every reading has synthesized audio',()=>{
  assert.equal(VOCABULARY.length,1000);assert.equal(new Set(VOCABULARY.map(v=>v.hanzi)).size,1000);
  const catalogue=new Map(Object.entries(SPEECH_MANIFEST).map(([key,m])=>{const cut=key.indexOf('|');return[speechKey(key.slice(0,cut),key.slice(cut+1)),m];}));
  const expected=new Set();
  for(const word of VOCABULARY)for(const sense of word.senses||[word]) {
    const key=speechKey(word.hanzi,sense.expectedPinyin||sense.pinyin);expected.add(key);const sound=catalogue.get(key);
    assert.ok(sound,`Missing voice for ${key}`);assert.equal(sound.readingControlled,true);
    assert.ok(sound.src.startsWith('./assets/speech/'));assert.ok(sound.duration>0&&sound.duration<10);
    const path=new URL('../'+sound.src,import.meta.url);assert.ok(fs.statSync(path).size>500);
    const handle=fs.openSync(path,'r'),head=Buffer.alloc(3);fs.readSync(handle,head,0,3,0);fs.closeSync(handle);
    assert.ok(head.toString()==='ID3'||head[0]===255,`Not an MP3: ${sound.src}`);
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
