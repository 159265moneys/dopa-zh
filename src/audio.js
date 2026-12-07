// Original pentatonic chiptune score. No textbook recordings or sampled songs.
export const PENTATONIC = Object.freeze([0, 2, 4, 7, 9]);
const LEAD = [0, 2, 4, 7, 9, 7, 4, 2, 0, 4, 7, 12, 9, 7, 4, 2];
const BASS = [65.406, 55, 49, 73.416];

export class ArcadeAudio {
  constructor() {
    this.muted=false;this.nodes=new Set();this.level=0;this.playing=false;this.beat=0;
    this.duckFactor=1;this.baseVolume=.46;this.theme='chinese-retro';
  }
  async unlock() {
    if(!this.ctx) {
      const Ctx=globalThis.AudioContext || globalThis.webkitAudioContext;
      if(!Ctx)return;
      this.ctx=new Ctx();this.master=this.ctx.createGain();
      const compressor=this.ctx.createDynamicsCompressor();
      compressor.threshold.value=-15;compressor.ratio.value=5;
      this.master.connect(compressor);compressor.connect(this.ctx.destination);
      this.noiseBuffer=this.ctx.createBuffer(1,Math.ceil(this.ctx.sampleRate*.35),this.ctx.sampleRate);
      const data=this.noiseBuffer.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    }
    await this.ctx.resume().catch(()=>{});
    this.applyGain(true);
  }
  applyGain(immediate=false) {
    if(!this.master)return;
    const value=this.muted?0:this.baseVolume*this.duckFactor;
    if(immediate)this.master.gain.value=value;
    else this.master.gain.setTargetAtTime(value,this.ctx.currentTime,this.duckFactor<1?.025:.07);
  }
  setMuted(value) {this.muted=Boolean(value);this.applyGain();}
  // true: speech is foregrounded. A numeric 0 also provides full silence for recording.
  duck(value) {
    this.duckFactor=typeof value==='number'?Math.max(0,Math.min(1,value)):value?.12:1;
    this.applyGain();
  }
  tone(freq,duration=.12,type='square',volume=.07,when=0,endFreq=null) {
    if(!this.ctx||this.ctx.state!=='running')return;
    const t=this.ctx.currentTime+Math.max(0,when),osc=this.ctx.createOscillator(),gain=this.ctx.createGain();
    osc.type=type;osc.frequency.setValueAtTime(Math.max(20,freq),t);
    if(endFreq)osc.frequency.exponentialRampToValueAtTime(Math.max(20,endFreq),t+duration);
    gain.gain.setValueAtTime(.0001,t);gain.gain.linearRampToValueAtTime(Math.max(.0001,volume),t+.006);
    gain.gain.exponentialRampToValueAtTime(.0001,t+Math.max(.01,duration));
    osc.connect(gain);gain.connect(this.master);osc.start(t);osc.stop(t+duration+.02);
    this.nodes.add(osc);osc.onended=()=>{this.nodes.delete(osc);osc.disconnect();gain.disconnect();};
  }
  noise(duration=.1,volume=.08,frequency=1500,when=0) {
    if(!this.ctx||this.ctx.state!=='running')return;
    const t=this.ctx.currentTime+Math.max(0,when),source=this.ctx.createBufferSource(),filter=this.ctx.createBiquadFilter(),gain=this.ctx.createGain();
    source.buffer=this.noiseBuffer;filter.type='highpass';filter.frequency.value=frequency;
    gain.gain.setValueAtTime(Math.max(.0001,volume),t);gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    source.connect(filter);filter.connect(gain);gain.connect(this.master);source.start(t);source.stop(t+duration);
    this.nodes.add(source);source.onended=()=>{this.nodes.delete(source);source.disconnect();filter.disconnect();gain.disconnect();};
  }
  pluck(freq,volume=.055,when=0,length=.24) {
    this.tone(freq,length,'triangle',volume,when,freq*.996);
    this.tone(freq*2,length*.36,'sine',volume*.25,when);
    this.tone(freq*3,length*.18,'sine',volume*.09,when);
  }
  flute(freq,length=.3,volume=.035,when=0) {
    this.tone(freq,length,'sine',volume,when,freq*1.003);
    this.tone(freq*2,length*.7,'triangle',volume*.12,when);
  }
  wood(volume=.055,when=0) {
    this.tone(780,.045,'triangle',volume,when,470);
    this.noise(.025,volume*.5,3200,when);
  }
  gong(strength=1,when=0) {
    for(const [ratio,gain,decay] of [[1,.11,1],[1.47,.045,.8],[2.11,.035,.65],[2.92,.019,.5],[4.1,.012,.32]])
      this.tone(146.83*ratio,decay,'sine',gain*strength,when,146.83*ratio*.98);
    this.noise(.14,.05*strength,1800,when);
  }
  setEnergy(combo,round) {
    const phase=[0,.25,.4,.57,.75,.9][round]||0;
    this.level=Math.min(1,phase+(round?.1:.22)*(1-Math.exp(-Math.max(0,combo)/6)));
  }
  get tempo() {return 112+64*this.level;}
  start() {this.playing=true;this.nextBeat=this.ctx?.currentTime||0;this.beat=0;}
  stop() {this.playing=false;for(const node of this.nodes){try{node.stop();}catch{}}this.nodes.clear();}
  update() {
    if(!this.playing||!this.ctx||this.ctx.state!=='running')return;
    const now=this.ctx.currentTime;
    if(this.nextBeat<now-.2)this.nextBeat=now;
    const subdivision=60/this.tempo/4;
    while(this.nextBeat<now+.08) {
      const delay=Math.max(0,this.nextBeat-now),b=this.beat++%64,e=this.level;
      // A light festival drum pattern gains fills with the combo/RUSH curve.
      if(b%4===0)this.tone(118,.18,'sine',.19+e*.05,delay,43);
      if(b%8===4){this.tone(210,.12,'triangle',.065+e*.035,delay,92);this.noise(.08,.035+e*.025,1400,delay);}
      if(b%4===2||e>.32&&b%8===7)this.wood(.025+e*.025,delay);
      if(b%2===0||e>.65)this.noise(.022,.012+e*.018,7600,delay);
      const bass=BASS[Math.floor(b/16)];
      if(b%4===0||e>.35&&b%4===2)this.tone(bass,.19,'triangle',.12,delay);
      // Constant-key C major pentatonic melody: guzheng-like attack with an 8-bit edge.
      const semitone=LEAD[Math.floor(b/2)%16],melody=261.626*Math.pow(2,semitone/12);
      if(b%2===0||e>.6) {
        this.pluck(melody,.026+e*.025,delay,.18+e*.12);
        if(e>.25)this.tone(melody,.065,'square',.009+e*.015,delay);
      }
      if(e>.45&&b%8===0)this.flute(melody*2,.42,.025+e*.018,delay);
      if(e>.57&&b%16===0)for(const n of [0,7,12])this.tone(bass*2*Math.pow(2,n/12),.65,'sine',.021,delay);
      if(e>.78&&b%8===2)this.pluck(melody*2,.047,delay,.35);
      if(e>.78&&b===0)this.gong(.38,delay);
      if(e>.92&&b%4===1)this.flute(523.252*Math.pow(2,[7,9,12,16][Math.floor(b/4)%4]/12),.16,.045,delay);
      if(e>.92&&b%16===15)this.wood(.075,delay);
      this.nextBeat+=subdivision;
    }
  }
  shoot() {this.wood(.09);this.noise(.065,.09,2400);this.tone(1200,.075,'square',.06,0,220);}
  correct(combo,special) {
    const step=Math.max(0,Math.min(20,combo-1));
    const semitone=PENTATONIC[step%5]+Math.floor(step/5)*12,root=146.83*Math.pow(2,semitone/12);
    const notes=special?[0,2,7,9,12,19,24]:[0,2,7,12];
    notes.forEach((n,i)=>{const freq=root*Math.pow(2,n/12);this.pluck(freq,.065,i*.045,.22);this.tone(freq,.1,'square',.025,i*.045);});
    this.tone(root/2,.25,'triangle',.13);
  }
  miss() {this.stop();this.level=0;this.tone(170,.23,'sawtooth',.09,0,35);this.wood(.045);}
  fanfare(tier=1) {
    [0,2,4,7,9,12,16,19,24].forEach((n,i)=>{const freq=261.626*Math.pow(2,n/12);this.pluck(freq,.065,i*.055,.32);this.tone(freq,.16,'square',.03,i*.055);});
    this.gong(tier>2?.85:.6);if(tier>2)this.flute(1568,.65,.065,.28);
  }
  tick() {this.wood(.025);}
}
