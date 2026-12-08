// Original pentatonic chiptune score. No textbook recordings or sampled songs.
export const PENTATONIC = Object.freeze([0, 2, 4, 7, 9]);
const LEAD = [0, 2, 4, 7, 9, 7, 4, 2, 0, 4, 7, 12, 9, 7, 4, 2];
const BASS = [65.406, 55, 49, 73.416];
// Separate melodies for the lobby, stage map, and endless selection. Rest notes
// and long phrases leave room for the flute; gameplay retains its dense pulse.
const MENU_SCORES = Object.freeze({
  home: {tempo:88,root:261.626,bass:[0,-3,-5,2],melody:[
    7,9,12,null,9,7,4,2, 4,7,9,7,4,null,2,0,
    2,4,7,null,9,12,14,12, 9,7,4,2,0,null,2,4,
  ]},
  stage: {tempo:102,root:293.665,bass:[0,-5,-3,-5],melody:[
    0,4,7,9,7,null,4,2, 7,9,12,14,12,9,7,null,
    4,7,9,12,9,7,4,2, 4,2,0,null,2,4,7,0,
  ]},
  endless: {tempo:94,root:220,bass:[0,-5,-2,-5],melody:[
    0,null,7,10,12,10,7,5, 3,5,7,null,5,3,0,null,
    7,10,12,15,12,null,10,7, 5,7,10,7,5,3,0,null,
  ]},
});

export class ArcadeAudio {
  constructor() {
    this.muted=false;this.nodes=new Set();this.level=0;this.playing=false;this.beat=0;
    this.duckFactor=1;this.baseVolume=.46;this.theme='chinese-retro';this.scene='combat';this.lastUiTime=-Infinity;
    this.speechActive=false;this.noiseReleaseStarted=null;
  }
  async unlock() {
    if(!this.ctx) {
      const Ctx=globalThis.AudioContext || globalThis.webkitAudioContext;
      if(!Ctx)return;
      this.ctx=new Ctx();this.master=this.ctx.createGain();
      const compressor=this.ctx.createDynamicsCompressor();
      compressor.threshold.value=-15;compressor.ratio.value=5;
      this.master.connect(compressor);compressor.connect(this.ctx.destination);
      this.noiseGain=this.ctx.createGain();this.noiseGain.connect(this.master);this.applyNoiseGate();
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
    if(value===true) {
      this.speechActive=true;this.noiseReleaseStarted=null;this.applyNoiseGate();
    } else if(value===false&&this.speechActive) {
      this.speechActive=false;this.noiseReleaseStarted=this.ctx?.currentTime??0;this.applyNoiseGate();
    }
    this.duckFactor=typeof value==='number'?Math.max(0,Math.min(1,value)):value?.12:1;
    this.applyGain();
  }
  applyNoiseGate() {
    if(!this.noiseGain||!this.ctx)return;
    const gain=this.noiseGain.gain,now=this.ctx.currentTime;
    gain.cancelScheduledValues(now);
    if(this.speechActive){gain.setValueAtTime(0,now);return;}
    if(this.noiseReleaseStarted===null){gain.setValueAtTime(1,now);return;}
    // Keep percussive frication away from the word's tail; melodic voices keep
    // their normal master duck and the score's clock continues uninterrupted.
    const holdUntil=this.noiseReleaseStarted+.2,restoreAt=holdUntil+.2;
    if(now>=restoreAt){gain.setValueAtTime(1,now);return;}
    gain.setValueAtTime(Math.max(0,(now-holdUntil)/.2),now);
    if(now<holdUntil)gain.setValueAtTime(0,holdUntil);
    gain.linearRampToValueAtTime(1,restoreAt);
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
    source.connect(filter);filter.connect(gain);gain.connect(this.noiseGain);source.start(t);source.stop(t+duration);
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
  get tempo() {return MENU_SCORES[this.scene]?.tempo??112+64*this.level;}
  start(scene='combat') {
    const next=Object.hasOwn(MENU_SCORES,scene)?scene:'combat';
    if(this.playing&&this.scene===next)return;
    if(this.scene!==next)this.stop();
    this.scene=next;this.playing=true;this.nextBeat=this.ctx?.currentTime||0;this.beat=0;
  }
  stop() {this.playing=false;for(const node of this.nodes){try{node.stop();}catch{}}this.nodes.clear();}
  update() {
    if(!this.playing||!this.ctx||this.ctx.state!=='running')return;
    const now=this.ctx.currentTime;
    if(this.nextBeat<now-.2)this.nextBeat=now;
    const subdivision=60/this.tempo/4;
    while(this.nextBeat<now+.08) {
      const delay=Math.max(0,this.nextBeat-now),step=this.beat++,b=step%64,e=this.level;
      if(MENU_SCORES[this.scene]) {
        this.menuBeat(step,delay);this.nextBeat+=subdivision;continue;
      }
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
  menuBeat(step,delay) {
    const score=MENU_SCORES[this.scene],b=step%128,phrase=Math.floor(step/128)%2;
    const bass=score.root/4*Math.pow(2,score.bass[Math.floor(b/32)]/12);
    // Spacious drum and wooden-clapper figures, with a gentle gong on the turn.
    if(b%16===0)this.tone(100,.26,'sine',.095,delay,46);
    if(b%16===8){this.wood(.035,delay);this.tone(176,.14,'triangle',.027,delay,104);}
    if(b%8===6)this.wood(.018,delay);
    if(this.scene==='stage'&&b%8===2)this.noise(.035,.016,5100,delay);
    if(b===0)this.gong(.2,delay);
    if(b%8===0)this.tone(bass,.7,'sine',.07,delay);
    if(b%16===12)this.pluck(bass*2,.024,delay,.38);
    const index=Math.floor(b/4),note=score.melody[index];
    if(note===null)return;
    const melody=score.root*Math.pow(2,note/12);
    if(b%4===0) {
      // Guzheng-like plucks answer a bamboo-flute phrase. A quiet square layer
      // keeps the original retro-game character without dominating the timbre.
      this.pluck(melody,.06,delay,.43);
      this.tone(melody,.07,'square',.008,delay);
      if(index%8===0||phrase&&index%4===2)this.flute(melody*2,.62,.034,delay+.025);
      if(index%8===5){this.pluck(melody*1.12246,.022,delay+.055,.12);this.pluck(melody,.026,delay+.105,.26);}
    }
    if(b%16===14)this.pluck(melody*2,.017,delay,.17);
  }
  ui(action='select') {
    if(!this.ctx||this.ctx.state!=='running'||this.muted)return false;
    const now=this.ctx.currentTime;
    if(now-this.lastUiTime<(action==='select'?.055:.09))return false;
    this.lastUiTime=now;
    if(action==='unlock') {
      [0,4,7,12,16,19,24].forEach((n,i)=>this.pluck(261.626*Math.pow(2,n/12),.055,i*.055,.3));
      this.gong(.42);this.flute(1046.5,.5,.03,.22);
    } else if(action==='record') {
      [7,9,12,19,24].forEach((n,i)=>this.pluck(261.626*Math.pow(2,n/12),.05,i*.06,.25));
      this.gong(.25,.1);
    } else if(action==='confirm') {
      [0,7,12].forEach((n,i)=>this.pluck(523.252*Math.pow(2,n/12),.045,i*.04,.19));this.wood(.025);
    } else {
      this.pluck(783.991,.034,0,.11);this.wood(.012);
    }
    return true;
  }
  shoot() {this.wood(.09);this.noise(.065,.09,2400);this.tone(1200,.075,'square',.06,0,220);}
  correct(combo,special,visualTier=null) {
    const step=Math.max(0,Math.min(20,combo-1));
    const tier=visualTier===null?null:Math.max(0,Math.min(5,Math.floor(visualTier)));
    const semitone=tier===null?PENTATONIC[step%5]+Math.floor(step/5)*12:[0,4,7,12,16,24][tier];
    const root=146.83*Math.pow(2,semitone/12);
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
