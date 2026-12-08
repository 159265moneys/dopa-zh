import test from 'node:test';
import assert from 'node:assert/strict';
import {ArcadeAudio} from '../src/audio.js';

class ObservedAudio extends ArcadeAudio {
  constructor(){super();this.ctx={currentTime:0,state:'running'};this.notes=[];}
  tone(...args){this.notes.push(['tone',...args]);}
  noise(...args){this.notes.push(['noise',...args]);}
}

test('repeated menu navigation does not restart or duplicate the active score',()=>{
  const audio=new ObservedAudio();audio.start('home');audio.update();
  const beat=audio.beat,next=audio.nextBeat,count=audio.notes.length;
  audio.start('home');audio.update();
  assert.equal(audio.beat,beat);assert.equal(audio.nextBeat,next);assert.equal(audio.notes.length,count);
  audio.ctx.currentTime=next;audio.update();assert.ok(audio.beat>beat);
});

test('home, stage and endless menus have distinct music independent of combat energy',()=>{
  const parts=['home','stage','endless'].map(scene=>{
    const audio=new ObservedAudio();audio.setEnergy(500,5);audio.start(scene);audio.update();
    assert.ok(audio.notes.length>0);assert.ok(audio.tempo<112);
    return JSON.stringify(audio.notes);
  });
  assert.equal(new Set(parts).size,3);
  const audio=new ObservedAudio();audio.start();audio.setEnergy(0,0);assert.equal(audio.tempo,112);
  audio.setEnergy(250,5);assert.equal(audio.tempo,176);
});

test('a scene transition and stop cancel every live and scheduled source',()=>{
  const audio=new ObservedAudio();audio.start('home');let stopped=0;
  audio.nodes.add({stop(){stopped++;}});audio.nodes.add({stop(){stopped++;}});
  audio.start('stage');assert.equal(stopped,2);assert.equal(audio.nodes.size,0);
  audio.nodes.add({stop(){stopped++;}});audio.stop();
  const count=audio.notes.length;audio.update();assert.equal(audio.notes.length,count);
  assert.equal(stopped,3);assert.equal(audio.playing,false);
});

test('resuming after a long background gap avoids scheduling a backlog of music',()=>{
  const audio=new ObservedAudio();audio.start('stage');audio.update();
  const beat=audio.beat;audio.ctx.currentTime=60*60*8;audio.update();
  assert.ok(audio.beat-beat<=2);assert.ok(audio.nextBeat>=audio.ctx.currentTime);
});

test('speech ducking and recording silence still respect the saved mute state',()=>{
  const audio=new ObservedAudio(),values=[];
  audio.master={gain:{setTargetAtTime(value){values.push(value);}}};
  audio.start('home');audio.duck(true);assert.equal(values.at(-1),.46*.12);
  audio.duck(0);assert.equal(values.at(-1),0);
  audio.setMuted(true);audio.duck(false);assert.equal(values.at(-1),0);
  audio.setMuted(false);assert.equal(values.at(-1),.46);
});

test('menu effects throttle rapid repeats and remain silent before audio activation',()=>{
  const audio=new ObservedAudio();assert.equal(audio.ui('select'),true);
  const count=audio.notes.length;assert.equal(audio.ui('select'),false);assert.equal(audio.notes.length,count);
  audio.ctx.currentTime=.2;assert.equal(audio.ui('confirm'),true);
  audio.setMuted(true);audio.ctx.currentTime=.4;assert.equal(audio.ui('unlock'),false);
  const locked=new ArcadeAudio();assert.equal(locked.ui('record'),false);
});


test('endless success tones step with visual tiers and clamp at rainbow',()=>{
  const tones=(combo,tier)=>{const audio=new ObservedAudio();audio.correct(combo,null,tier);return audio.notes;};
  assert.deepEqual(tones(1,0),tones(49,0));
  assert.notDeepEqual(tones(49,0),tones(50,1));
  assert.deepEqual(tones(250,5),tones(9999,5));
  assert.ok(tones(250,5).filter(note=>note[0]==='tone'&&note[3]==='square').every(note=>note[1]<=1200));
  const normal=new ObservedAudio();normal.correct(1,null);const later=new ObservedAudio();later.correct(2,null);
  assert.notDeepEqual(normal.notes,later.notes);
});

class GainAutomation {
  constructor(value=1){this.value=value;this.events=[];this.calls=[];}
  record(type,value,time){this.events.push({type,value,time});this.calls.push({type,value,time});return this;}
  setValueAtTime(value,time){return this.record('set',value,time);}
  linearRampToValueAtTime(value,time){return this.record('linear',value,time);}
  exponentialRampToValueAtTime(value,time){return this.record('exponential',value,time);}
  setTargetAtTime(value,time,constant){this.calls.push({type:'target',value,time,constant});return this;}
  cancelScheduledValues(time){this.events=this.events.filter(event=>event.time<time);this.calls.push({type:'cancel',time});return this;}
  at(time){
    let previous={value:this.value,time:0};
    for(const event of [...this.events].sort((a,b)=>a.time-b.time)){
      if(time<event.time)return event.type==='linear'?previous.value+(event.value-previous.value)*(time-previous.time)/(event.time-previous.time):previous.value;
      previous=event;
    }
    return previous.value;
  }
}
class GraphNode {
  constructor(kind){this.kind=kind;this.outputs=[];this.gain=new GainAutomation();this.frequency=new GainAutomation();}
  connect(node){assert.ok(node,'audio output must have a destination');this.outputs.push(node);return node;}
  disconnect(){}
  start(){}
  stop(){}
}
class AudioGraph {
  constructor(){this.currentTime=0;this.state='running';this.sampleRate=8000;this.destination={};this.created=[];}
  node(kind){const node=new GraphNode(kind);this.created.push(node);return node;}
  createGain(){return this.node('gain');}
  createDynamicsCompressor(){const node=this.node('compressor');node.threshold={value:0};node.ratio={value:0};return node;}
  createBufferSource(){return this.node('noise');}
  createBiquadFilter(){return this.node('filter');}
  createOscillator(){return this.node('tone');}
  createBuffer(channels,length){return {getChannelData(){return new Float32Array(length);}};}
  async resume(){}
}
async function createGraphAudio(t,beforeUnlock=()=>{}){
  const previous=globalThis.AudioContext;globalThis.AudioContext=AudioGraph;
  t.after(()=>{if(previous===undefined)delete globalThis.AudioContext;else globalThis.AudioContext=previous;});
  const audio=new ArcadeAudio();beforeUnlock(audio);await audio.unlock();return audio;
}
const approximately=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} should equal ${expected}`);

test('all percussive noise routes through a unity bus while melodic tones keep their original route',async t=>{
  const audio=await createGraphAudio(t);audio.setEnergy(20,5);audio.start();
  for(let i=0;i<20;i++){audio.ctx.currentTime=i*.1;audio.update();}
  audio.wood();audio.gong();audio.shoot();
  const noiseSources=audio.ctx.created.filter(node=>node.kind==='noise');
  assert.ok(noiseSources.length>20);
  for(const source of noiseSources){const filter=source.outputs[0],envelope=filter.outputs[0];assert.equal(filter.kind,'filter');assert.equal(envelope.outputs[0],audio.noiseGain);}
  for(const osc of audio.ctx.created.filter(node=>node.kind==='tone'))assert.equal(osc.outputs[0].outputs[0],audio.master);
  assert.equal(audio.noiseGain.outputs[0],audio.master);assert.equal(audio.noiseGain.gain.at(0),1);assert.equal(audio.noiseGain.gain.at(60),1);
  const events=[...audio.noiseGain.gain.calls];audio.duck(false);assert.deepEqual(audio.noiseGain.gain.calls,events);
});

test('speech silences noise immediately, holds its tail for 200ms, then restores across 200ms',async t=>{
  const audio=await createGraphAudio(t),gain=audio.noiseGain.gain;
  audio.ctx.currentTime=1;audio.duck(true);assert.equal(gain.at(1),0);assert.equal(gain.at(20),0);assert.equal(audio.duckFactor,.12);
  audio.ctx.currentTime=2;audio.duck(false);
  assert.equal(gain.at(2),0);assert.equal(gain.at(2.199),0);approximately(gain.at(2.3),.5);approximately(gain.at(2.4),1);
  assert.equal(audio.duckFactor,1);
});

test('duplicate end callbacks and numeric recording ducks cannot extend the noise release guard',async t=>{
  const audio=await createGraphAudio(t),gain=audio.noiseGain.gain;
  audio.duck(true);audio.ctx.currentTime=1;audio.duck(false);const release=[...gain.calls];
  audio.ctx.currentTime=1.1;audio.duck(false);audio.duck(0);audio.duck(.5);
  assert.deepEqual(gain.calls,release);assert.equal(gain.at(1.4),1);
  audio.duck(true);const active=[...gain.calls];audio.duck(0);
  assert.equal(audio.speechActive,true);assert.deepEqual(gain.calls,active);assert.equal(gain.at(10),0);
});

test('a new utterance cancels an older scheduled release including a ramp already in progress',async t=>{
  const audio=await createGraphAudio(t),gain=audio.noiseGain.gain;
  audio.duck(true);audio.ctx.currentTime=1;audio.duck(false);
  audio.ctx.currentTime=1.3;approximately(gain.at(1.3),.5);audio.duck(true);
  assert.equal(gain.at(1.3),0);assert.equal(gain.at(100),0);
  audio.ctx.currentTime=2;audio.duck(false);
  assert.equal(gain.at(2.19),0);approximately(gain.at(2.3),.5);assert.equal(gain.at(2.41),1);
});

test('audio activation initializes the noise bus from the current speech latch',async t=>{
  const audio=await createGraphAudio(t,a=>a.duck(true));
  assert.equal(audio.noiseGain.gain.at(0),0);assert.equal(audio.master.gain.value,.46*.12);
  audio.duck(false);assert.equal(audio.noiseGain.gain.at(.199),0);approximately(audio.noiseGain.gain.at(.3),.5);assert.equal(audio.noiseGain.gain.at(.4),1);
});

test('noise gating preserves score timing and master mute throughout speech and release',async t=>{
  const audio=await createGraphAudio(t);audio.start('home');audio.update();const beat=audio.beat,next=audio.nextBeat;
  audio.duck(true);assert.equal(audio.beat,beat);assert.equal(audio.nextBeat,next);assert.equal(audio.playing,true);
  audio.setMuted(true);audio.ctx.currentTime=1;audio.duck(false);
  assert.equal(audio.noiseGain.gain.at(2),1);assert.equal(audio.master.gain.calls.at(-1).value,0);
  audio.duck(0);audio.setMuted(false);assert.equal(audio.master.gain.calls.at(-1).value,0);
  audio.ctx.currentTime=2;audio.update();assert.ok(audio.beat>beat);
});
