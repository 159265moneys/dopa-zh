import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { isNative } from './platform.js';
import { SPEECH_MANIFEST } from './data/speech-manifest.js';

const mandarin = voice => /^(zh(?:[-_](?:CN|SG|TW|Hans|Hant))?|cmn)(?:[-_]|$)/i.test(voice.lang||'') && !/HK|yue/i.test(voice.lang||'');
export const speechKey=(hanzi,pinyin)=>`${String(hanzi).normalize('NFKC')}|${String(pinyin||'').normalize('NFC').trim().toLowerCase().replace(/[\s'’]+/g,'')}`;
export class MandarinSpeech {
  constructor(onActivity=()=>{},{catalog=SPEECH_MANIFEST,getAudioContext=()=>null}={}) {
    this.onActivity=onActivity;this.voices=[];this.sequence=0;this.pending=null;this.available=false;this.voiceAvailable=false;
    this.catalog=Object.fromEntries(Object.entries(catalog).map(([key,value])=>{const split=key.indexOf('|');return[speechKey(key.slice(0,split),key.slice(split+1)),value];}));
    this.getAudioContext=getAudioContext;this.buffers=new Map();this.source=null;this.fetchController=null;
  }
  async refresh() {
    try {
      this.voices=isNative?(await TextToSpeech.getSupportedVoices()).voices:(window.speechSynthesis?.getVoices()||[]);
      this.voiceIndex=this.voices.findIndex(v=>mandarin(v)&&/CN|Hans/i.test(v.lang));
      if(this.voiceIndex<0)this.voiceIndex=this.voices.findIndex(mandarin);
      this.voiceAvailable=this.voiceIndex>=0;
    }catch{this.voiceAvailable=false;}
    this.available=this.voiceAvailable||Object.keys(this.catalog).length>0;
    return this.available;
  }
  async init() {
    await this.refresh();
    if(!isNative&&window.speechSynthesis)window.speechSynthesis.addEventListener('voiceschanged',()=>this.refresh());
  }
  stop() {
    this.sequence++;
    this.fetchController?.abort();this.fetchController=null;
    if(this.source){const source=this.source;this.source=null;try{source.stop();}catch{}source.disconnect();}
    const stopped=isNative?TextToSpeech.stop().catch(()=>{}):Promise.resolve();
    if(!isNative)window.speechSynthesis?.cancel();
    this.pending?.();this.pending=null;this.onActivity(false);
    return stopped;
  }
  async playRecorded(record,sequence,{slow=false}={}) {
    const context=this.getAudioContext();if(!context)return {ok:false,reason:'audio-unavailable'};
    this.onActivity(true);const controller=new AbortController();this.fetchController=controller;
    const deadline=setTimeout(()=>controller.abort(),6000);
    try {
      let buffer=this.buffers.get(record.src);
      if(!buffer){const response=await fetch(record.src,{signal:controller.signal});if(!response.ok)throw new Error('audio');buffer=await context.decodeAudioData(await response.arrayBuffer());this.buffers.set(record.src,buffer);if(this.buffers.size>32)this.buffers.delete(this.buffers.keys().next().value);}
      clearTimeout(deadline);if(sequence!==this.sequence)return {ok:false,reason:'cancelled'};this.fetchController=null;
      return await new Promise(resolve=>{
        const source=context.createBufferSource();source.buffer=buffer;source.playbackRate.value=slow?.78:1;source.connect(context.destination);this.source=source;
        let settled=false;
        const done=result=>{if(settled)return;settled=true;clearTimeout(timeout);source.disconnect();if(this.source===source)this.source=null;if(sequence===this.sequence){this.pending=null;this.onActivity(false);}resolve(result);};
        const timeout=setTimeout(()=>{try{source.stop();}catch{}done({ok:false,reason:'timeout'});},(buffer.duration/(slow?.78:1)+2)*1000);
        this.pending=()=>done({ok:false,reason:'cancelled'});source.onended=()=>done(sequence===this.sequence?{ok:true,source:'synthesized'}:{ok:false,reason:'cancelled'});source.start();
      });
    }catch{return {ok:false,reason:sequence!==this.sequence?'cancelled':'audio-unavailable'};}
    finally{clearTimeout(deadline);if(sequence===this.sequence){this.fetchController=null;this.onActivity(false);}}
  }
  async speak(hanzi,{slow=false,pinyin='',speechRisk=false}={}) {
    const stopped=this.stop();const sequence=this.sequence;if(isNative)await stopped;
    // No Japanese meanings, kana, or narration ever cross this speech boundary.
    const raw=String(hanzi||'').normalize('NFKC');
    if(/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(raw))return {ok:false,reason:'invalid-text'};
    // Chinese loanwords such as T恤 / 卡拉OK retain their letters; Japanese readings are rejected.
    const text=raw.replace(/[^\p{Script=Han}A-Za-z0-9，。！？、·]/gu,'');
    if(!/\p{Script=Han}/u.test(text)&&!/^[A-Z0-9]{1,5}$/.test(text))return {ok:false,reason:'invalid-text'};
    if(!text)return {ok:false,reason:'empty'};
    const record=this.catalog[speechKey(raw,pinyin)];
    if(record)return this.playRecorded(record,sequence,{slow});
    // Never guess a known ambiguous reading if the matching phoneme-rendered voice is unavailable.
    if(speechRisk)return {ok:false,reason:'audio-unavailable'};
    if(!this.voiceAvailable)await this.refresh();
    if(sequence!==this.sequence)return {ok:false,reason:'cancelled'};
    if(!this.voiceAvailable)return {ok:false,reason:'voice-unavailable'};
    this.onActivity(true);
    if(isNative) {
      return new Promise(resolve=>{
        let settled=false;
        const done=result=>{if(settled)return;settled=true;clearTimeout(timeout);if(sequence===this.sequence){this.pending=null;this.onActivity(false);}resolve(result);};
        const timeout=setTimeout(()=>{TextToSpeech.stop().catch(()=>{});done({ok:false,reason:'timeout'});},Math.max(4000,text.length*650));
        this.pending=()=>done({ok:false,reason:'cancelled'});
        TextToSpeech.speak({text,lang:this.voices[this.voiceIndex].lang,voice:this.voiceIndex,rate:slow?.65:.85,pitch:1,volume:1,category:'ambient',queueStrategy:0}).then(()=>done({ok:true}),()=>done({ok:false,reason:'speech-failed'}));
      });
    }
    return new Promise(resolve=>{
      const utterance=new SpeechSynthesisUtterance(text);utterance.voice=this.voices[this.voiceIndex];utterance.lang=utterance.voice.lang;utterance.rate=slow?.65:.85;
      let settled=false;
      const done=result=>{if(settled)return;settled=true;clearTimeout(timeout);if(sequence===this.sequence){this.pending=null;this.onActivity(false);}resolve(result);};
      const timeout=setTimeout(()=>{if(sequence===this.sequence)window.speechSynthesis.cancel();done({ok:false,reason:'timeout'});},Math.max(4000,text.length*650));
      this.pending=()=>done({ok:false,reason:'cancelled'});
      utterance.onend=()=>done({ok:true});utterance.onerror=()=>done({ok:false,reason:'speech-failed'});
      window.speechSynthesis.resume();window.speechSynthesis.speak(utterance);
    });
  }
}
