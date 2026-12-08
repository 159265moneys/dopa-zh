// Pronunciation playback never guesses a reading or falls back to system TTS.
export function setPinyinAudioFocus(audio,active) {
  audio.duck(active);
  if(active){
    audio.duck(0);
    if(audio.master&&audio.ctx){const now=audio.ctx.currentTime;audio.master.gain.cancelScheduledValues(now);audio.master.gain.setValueAtTime(0,now);}
  }
}
export class PinyinAudio {
  constructor({catalog,getContext,onActivity=()=>{}}) {
    this.catalog=catalog;this.getContext=getContext;this.onActivity=onActivity;
    this.sequence=0;this.cache=new Map();this.pending=null;this.source=null;this.controller=null;
  }
  getRecord(id) {
    const record=this.catalog[id];
    if(!record?.src)throw new Error('missing-pronunciation');
    return record;
  }
  stop() {
    ++this.sequence;this.controller?.abort();this.controller=null;
    const done=this.pending;this.pending=null;
    if(this.source){const source=this.source;this.source=null;try{source.stop();}catch{}try{source.disconnect();}catch{}}
    done?.({ok:false,reason:'cancelled'});this.onActivity(false);
  }
  async play(id) {
    this.stop();const sequence=this.sequence,context=this.getContext();
    if(!context||context.state!=='running')return {ok:false,reason:'audio-unavailable'};
    let record;try{record=this.getRecord(id);}catch{return {ok:false,reason:'missing-pronunciation'};}
    this.onActivity(true);const controller=new AbortController();this.controller=controller;
    const deadline=setTimeout(()=>controller.abort(),10000);
    try {
      let buffer=this.cache.get(record.src);
      if(!buffer) {
        const response=await fetch(record.src,{signal:controller.signal});
        if(!response.ok)throw new Error('audio-unavailable');
        buffer=await context.decodeAudioData(await response.arrayBuffer());
        if(sequence!==this.sequence)return {ok:false,reason:'cancelled'};
        this.cache.set(record.src,buffer);if(this.cache.size>48)this.cache.delete(this.cache.keys().next().value);
      }
      clearTimeout(deadline);if(sequence!==this.sequence)return {ok:false,reason:'cancelled'};
      this.controller=null;
      return await new Promise(resolve=>{
        const source=context.createBufferSource();source.buffer=buffer;source.playbackRate.value=1;
        source.connect(context.destination);this.source=source;let settled=false,tailGuard=null;
        const finish=result=>{
          if(settled)return;settled=true;clearTimeout(timeout);clearTimeout(tailGuard);try{source.disconnect();}catch{}
          if(this.source===source)this.source=null;
          if(sequence===this.sequence){this.pending=null;this.onActivity(false);}
          resolve(result);
        };
        const timeout=setTimeout(()=>{finish({ok:false,reason:'timeout'});try{source.stop();}catch{}},(buffer.duration+3)*1000);
        this.pending=()=>finish({ok:false,reason:'cancelled'});
        source.onended=()=>{if(sequence!==this.sequence)return finish({ok:false,reason:'cancelled'});clearTimeout(timeout);tailGuard=setTimeout(()=>finish({ok:true}),150);};
        try{source.start();}catch{finish({ok:false,reason:'audio-unavailable'});}
      });
    }catch{return {ok:false,reason:sequence===this.sequence?'audio-unavailable':'cancelled'};}
    finally{clearTimeout(deadline);if(sequence===this.sequence){this.controller=null;this.onActivity(false);}}
  }
}
