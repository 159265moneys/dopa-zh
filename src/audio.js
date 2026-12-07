export class ArcadeAudio {
  constructor() { this.muted = false; this.nodes = new Set(); this.level = 0; this.playing = false; this.beat = 0; }
  async unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain(); this.master.gain.value = .48;
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14; compressor.ratio.value = 5;
      this.master.connect(compressor); compressor.connect(this.ctx.destination);
      this.noiseBuffer = this.ctx.createBuffer(1,this.ctx.sampleRate*.3,this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for(let i=0;i<data.length;i++) data[i] = Math.random()*2-1;
    }
    await this.ctx.resume().catch(()=>{});
    this.master.gain.value = this.muted ? 0 : .48;
  }
  setMuted(value) { this.muted=value; if(this.master) this.master.gain.setTargetAtTime(value?0:.48,this.ctx.currentTime,.02); }
  tone(freq,duration=.12,type='square',volume=.07,when=0,endFreq=null) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + when;
    const osc=this.ctx.createOscillator(), gain=this.ctx.createGain();
    osc.type=type; osc.frequency.setValueAtTime(freq,t);
    if(endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq,t+duration);
    gain.gain.setValueAtTime(0,t); gain.gain.linearRampToValueAtTime(volume,t+.006); gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(gain); gain.connect(this.master); osc.start(t); osc.stop(t+duration+.02);
    this.nodes.add(osc); osc.onended=()=>{ this.nodes.delete(osc);osc.disconnect();gain.disconnect(); };
  }
  noise(duration=.1,volume=.08,frequency=1500,when=0) {
    if (!this.ctx || this.ctx.state!=='running') return;
    const t=this.ctx.currentTime+when, source=this.ctx.createBufferSource(), filter=this.ctx.createBiquadFilter(), gain=this.ctx.createGain();
    source.buffer=this.noiseBuffer; filter.type='highpass'; filter.frequency.value=frequency;
    gain.gain.setValueAtTime(volume,t);gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    source.connect(filter);filter.connect(gain);gain.connect(this.master);source.start(t);source.stop(t+duration);
    this.nodes.add(source);source.onended=()=>{this.nodes.delete(source);source.disconnect();filter.disconnect();gain.disconnect();};
  }
  setEnergy(combo,round) {
    const phase=[0,.25,.4,.57,.75,.9][round] || 0;
    this.level=Math.min(1,phase+(round?.1:.22)*(1-Math.exp(-combo/6)));
  }
  start() { this.playing=true;this.nextBeat=this.ctx?.currentTime || 0;this.beat=0; }
  stop() { this.playing=false;for(const node of this.nodes) {try{node.stop();}catch{}}this.nodes.clear(); }
  update() {
    if(!this.playing||!this.ctx||this.ctx.state!=='running') return;
    const now=this.ctx.currentTime;
    if(this.nextBeat<now-.2)this.nextBeat=now;
    const bpm=112+64*this.level, subdivision=60/bpm/4;
    while(this.nextBeat<now+.08) {
      const delay=Math.max(0,this.nextBeat-now), b=this.beat++%64, e=this.level;
      if(b%4===0) this.tone(115,.18,'sine',.2+e*.05,delay,40);
      if(b%8===4){this.noise(.12,.07+e*.04,800,delay);this.tone(180,.09,'triangle',.08,delay,80);}
      if(b%2===0||e>.65)this.noise(.035,.025+e*.015,7000,delay);
      const bass=[65.41,65.41,77.78,58.27][Math.floor(b/16)];
      if(b%4===0||e>.35&&b%4===2)this.tone(bass,.17,'triangle',.13,delay);
      const seq=[0,7,12,7,3,7,15,12,0,7,10,7,3,10,15,7];
      if(b%2===0||e>.6) this.tone(bass*4*Math.pow(2,seq[b%16]/12),.08+e*.05,'square',.016+e*.024,delay);
      if(e>.45&&b%16===0)for(const note of [0,3,7])this.tone(bass*2*Math.pow(2,note/12),.7,'sawtooth',.018,delay);
      if(e>.78&&b%8===2)this.tone(bass*16,.23,'sine',.055,delay);
      if(e>.92&&b%4===1)this.tone(bass*8*Math.pow(2,[7,12,15,19][Math.floor(b/4)%4]/12),.14,'triangle',.05,delay);
      this.nextBeat+=subdivision;
    }
  }
  shoot() { this.noise(.09,.16,1800);this.tone(900,.1,'sawtooth',.09,0,120); }
  correct(combo,special) {
    const root=196*Math.pow(2,Math.min(combo,18)/12), steps=special?[0,4,7,12,16,19,24]:[0,4,7,12];
    steps.forEach((n,i)=>this.tone(root*Math.pow(2,n/12),.15,'square',.07,i*.045));
    this.tone(root/2,.25,'triangle',.16);
  }
  miss() {this.stop();this.level=0;this.tone(170,.23,'sawtooth',.11,0,35);this.noise(.14,.08,300);}
  fanfare(tier=1) { [0,7,12,16,19,24].forEach((n,i)=>this.tone(261.6*Math.pow(2,n/12),.3,'square',.08,i*.075));this.noise(.28,.12,1500);this.tone(60,.4,'sine',.25);if(tier>2)this.tone(1568,.8,'sine',.1,.3); }
  tick() { this.tone(880,.04,'sine',.03); }
}
