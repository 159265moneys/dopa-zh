export class LocalRecorder {
  constructor(onChange=()=>{}) {this.onChange=onChange;this.state='idle';this.stream=null;this.media=null;this.url=null;this.timer=null;this.generation=0;}
  async start() {
    if(this.state==='recording'||this.state==='requesting')return;
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('unsupported');
    const generation=++this.generation;this.state='requesting';this.onChange(this.state);
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(generation!==this.generation){stream.getTracks().forEach(t=>t.stop());return false;}
      this.stream=stream;
      const mime=['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
      const media=new MediaRecorder(stream,mime?{mimeType:mime}:{});this.media=media;const chunks=[];let stopTimer=null;
      media.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      media.onstop=()=>{
        stream.getTracks().forEach(t=>t.stop());clearTimeout(stopTimer);
        if(generation!==this.generation)return;
        if(this.stream===stream)this.stream=null;this.timer=null;this.media=null;
        if(this.url)URL.revokeObjectURL(this.url);
        this.blob=new Blob(chunks,{type:media.mimeType||mime||'audio/webm'});
        this.url=this.blob.size?URL.createObjectURL(this.blob):null;this.state=this.url?'ready':'idle';this.onChange(this.state,this.url);
      };
      media.onerror=()=>{if(generation===this.generation){this.cancel();this.onChange('error');}};
      media.start();this.state='recording';this.onChange(this.state);stopTimer=setTimeout(()=>this.stop(),8000);this.timer=stopTimer;
      return true;
    }catch(error){if(generation!==this.generation)return false;this.cancel();throw error;}
  }
  stop() {if(this.media?.state==='recording'){this.state='processing';this.onChange(this.state);this.media.stop();}}
  cancel() {
    this.generation++;clearTimeout(this.timer);this.timer=null;const media=this.media;this.media=null;if(media?.state==='recording')media.stop();this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;this.state='idle';
    if(this.url)URL.revokeObjectURL(this.url);this.url=null;this.blob=null;this.onChange('idle');
  }
}
