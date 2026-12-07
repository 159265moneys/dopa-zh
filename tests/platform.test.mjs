import test from 'node:test';
import assert from 'node:assert/strict';
import {MandarinSpeech,speechKey} from '../src/speech.js';
import {LocalRecorder} from '../src/recorder.js';
import {PronunciationAssessment} from '../src/pronunciation-assessment.js';

function speechMock(voices=[{lang:'en-US',name:'English'},{lang:'zh-HK',name:'Cantonese'},{lang:'zh-CN',name:'Mandarin'}]) {
  const utterances=[];
  globalThis.window={speechSynthesis:{getVoices:()=>voices,addEventListener(){},cancel(){},resume(){},speak(u){utterances.push(u);}}};
  globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  return utterances;
}
test('speech chooses Mandarin, rejects Japanese narration, preserves Chinese loanwords, and resolves completion',async()=>{
  const utterances=speechMock(),events=[];const speech=new MandarinSpeech(v=>events.push(v),{catalog:{}});await speech.init();
  assert.equal((await speech.speak('こんにちは')).reason,'invalid-text');assert.equal(utterances.length,0);
  const spoken=speech.speak('T恤');assert.equal(utterances[0].text,'T恤');assert.equal(utterances[0].lang,'zh-CN');
  utterances[0].onend();assert.deepEqual(await spoken,{ok:true});assert.equal(events.at(-1),false);
});
test('Cantonese/English-only devices never silently read Mandarin in the wrong language',async()=>{
  const utterances=speechMock([{lang:'en-US'},{lang:'zh-HK'},{lang:'yue-CN'}]);const speech=new MandarinSpeech(()=>{},{catalog:{}});await speech.init();
  assert.equal((await speech.speak('学习')).reason,'voice-unavailable');assert.equal(utterances.length,0);
});
test('a new spoken word cancels the previous word without hanging feedback',async()=>{
  const utterances=speechMock();const speech=new MandarinSpeech(()=>{},{catalog:{}});await speech.init();
  const first=speech.speak('学习'),second=speech.speak('谢谢');assert.equal((await first).reason,'cancelled');utterances[1].onend();assert.equal((await second).ok,true);
});
test('a microphone permission resolved after leaving the screen immediately releases tracks',async()=>{
  let release,stopped=0;Object.defineProperty(globalThis.navigator,'mediaDevices',{configurable:true,value:{getUserMedia:()=>new Promise(resolve=>release=resolve)}});
  globalThis.window={MediaRecorder:class{}};
  const recorder=new LocalRecorder();const starting=recorder.start();recorder.cancel();release({getTracks:()=>[{stop(){stopped++;}}]});await starting;
  assert.equal(stopped,1);assert.equal(recorder.state,'idle');
});
test('recordings remain local and release microphone tracks on stop',async()=>{
  let stopped=0;Object.defineProperty(globalThis.navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop(){stopped++;}}]})}});
  class FakeRecorder {
    static isTypeSupported(type){return type==='audio/webm';}
    constructor(){this.state='inactive';this.mimeType='audio/webm';}
    start(){this.state='recording';}
    stop(){this.state='inactive';this.ondataavailable({data:new Blob(['sample'])});this.onstop();}
  }
  globalThis.MediaRecorder=FakeRecorder;globalThis.window={MediaRecorder:FakeRecorder};
  const recorder=new LocalRecorder();await recorder.start();assert.equal(recorder.state,'recording');recorder.stop();
  assert.equal(recorder.state,'ready');assert.ok(recorder.blob.size>0);assert.equal(stopped,1);assert.ok(recorder.url.startsWith('blob:'));recorder.cancel();assert.equal(recorder.url,null);
});
test('pronunciation assessment never fabricates a score without a configured provider',async()=>{
  const client=new PronunciationAssessment();assert.equal(client.available,false);await assert.rejects(()=>client.assess({audio:new Blob(),hanzi:'好',pinyin:'hǎo'}),/not-configured/);
});
test('late stop/error events from an old recording cannot clear a new microphone session',async()=>{
  const instances=[],streams=[];
  Object.defineProperty(globalThis.navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{const stream={stops:0,getTracks:()=>[{stop(){stream.stops++;}}]};streams.push(stream);return stream;}}});
  class DelayedRecorder {static isTypeSupported(){return true;}constructor(){this.state='inactive';this.mimeType='audio/mp4';instances.push(this);}start(){this.state='recording';}stop(){this.state='inactive';}}
  globalThis.MediaRecorder=DelayedRecorder;globalThis.window={MediaRecorder:DelayedRecorder};
  const recorder=new LocalRecorder();await recorder.start();recorder.cancel();await recorder.start();const timer=recorder.timer;
  instances[0].onstop();instances[0].onerror();
  assert.equal(recorder.state,'recording');assert.equal(recorder.stream,streams[1]);assert.equal(recorder.timer,timer);assert.equal(streams[1].stops,0);
  recorder.cancel();assert.equal(streams[1].stops,1);
});
test('an old microphone rejection after navigation cannot stop a later recording',async()=>{
  let rejectFirst,request=0,stopped=0;const stream={getTracks:()=>[{stop(){stopped++;}}]};
  Object.defineProperty(globalThis.navigator,'mediaDevices',{configurable:true,value:{getUserMedia:()=>++request===1?new Promise((resolve,reject)=>rejectFirst=reject):Promise.resolve(stream)}});
  class FakeRecorder{static isTypeSupported(){return true;}constructor(){this.state='inactive';this.mimeType='audio/mp4';}start(){this.state='recording';}stop(){this.state='inactive';}}
  globalThis.MediaRecorder=FakeRecorder;globalThis.window={MediaRecorder:FakeRecorder};
  const recorder=new LocalRecorder();const first=recorder.start();recorder.cancel();await recorder.start();rejectFirst(new Error('old rejection'));await first;
  assert.equal(recorder.state,'recording');assert.equal(recorder.stream,stream);assert.equal(stopped,0);recorder.cancel();
});
test('recorded Mandarin selects distinct audio for the same hanzi with different tones',async()=>{
  const utterances=speechMock(),fetched=[],sources=[],originalFetch=globalThis.fetch;
  globalThis.fetch=async url=>{fetched.push(url);return{ok:true,arrayBuffer:async()=>new ArrayBuffer(4)};};
  const context={destination:{},decodeAudioData:async()=>({duration:.1}),createBufferSource(){const source={playbackRate:{value:1},connect(){},disconnect(){},start(){sources.push(this);},stop(){this.onended?.();}};return source;}};
  const catalog={[speechKey('还','huán')]:{src:'return.mp3'},[speechKey('还','hái')]:{src:'still.mp3'}};
  try {
    const speech=new MandarinSpeech(()=>{},{catalog,getAudioContext:()=>context});await speech.init();
    const first=speech.speak('还',{pinyin:'huán',speechRisk:true});await new Promise(resolve=>setImmediate(resolve));sources[0].onended();assert.equal((await first).ok,true);
    const second=speech.speak('还',{pinyin:'hái',speechRisk:true});await new Promise(resolve=>setImmediate(resolve));speech.stop();assert.equal((await second).reason,'cancelled');
    assert.deepEqual(fetched,['return.mp3','still.mp3']);assert.equal(utterances.length,0);
    assert.equal((await speech.speak('干',{pinyin:'gān',speechRisk:true})).reason,'audio-unavailable');
  }finally{globalThis.fetch=originalFetch;}
});
