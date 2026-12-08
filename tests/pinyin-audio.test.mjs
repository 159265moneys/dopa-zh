import test from 'node:test';
import assert from 'node:assert/strict';
import {PinyinAudio,setPinyinAudioFocus} from '../src/pinyin-audio.js';
import {ArcadeAudio} from '../src/audio.js';

const flush=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const response=(value=1)=>({ok:true,arrayBuffer:async()=>Uint8Array.of(value).buffer});
function harness(t,{fetcher=null,decoder=null,startThrows=false,synchronousStop=false,duration=.2,onActivity=()=>{}}={}) {
  t.mock.timers.enable({apis:['setTimeout']});
  const activities=[],requests=[],sources=[];
  const context={state:'running',destination:{},decodeAudioData:decoder|| (async data=>({duration,tag:new Uint8Array(data)[0]})),createBufferSource(){
    const source={buffer:null,playbackRate:{value:1},started:false,stops:0,disconnects:0,connects:0,
      connect(){this.connects++;},disconnect(){this.disconnects++;},
      start(){if(startThrows)throw new Error('device start failed');this.started=true;},
      stop(){this.stops++;if(synchronousStop)this.onended?.();}};
    sources.push(source);return source;
  }};
  t.mock.method(globalThis,'fetch',async(url,options)=>{requests.push({url,signal:options?.signal});return fetcher?fetcher(url,options):response(url==='a.mp3'?1:2);});
  const player=new PinyinAudio({catalog:{a:{src:'a.mp3'},b:{src:'b.mp3'}},getContext:()=>context,onActivity:active=>{activities.push(active);onActivity(active);}});
  t.after(()=>player.stop());
  return {player,context,activities,requests,sources};
}
async function endNaturally(t,source,promise){source.onended();await flush();t.mock.timers.tick(150);await flush();return promise;}

test('natural pronunciation ending keeps audio activity asserted through the 150ms silent guard',async t=>{
  const h=harness(t);let settled=false;const playback=h.player.play('a').then(result=>{settled=true;return result;});await flush();
  assert.equal(h.sources.length,1);assert.equal(h.sources[0].playbackRate.value,1);assert.equal(h.activities.at(-1),true);
  h.sources[0].onended();await flush();assert.equal(settled,false);assert.equal(h.activities.at(-1),true);
  t.mock.timers.tick(149);await flush();assert.equal(settled,false);assert.equal(h.activities.at(-1),true);
  t.mock.timers.tick(1);await flush();assert.deepEqual(await playback,{ok:true});assert.equal(h.activities.at(-1),false);assert.ok(h.sources[0].disconnects>0);assert.equal(h.player.source,null);
});

test('a late natural ending cannot turn into a watchdog timeout during the silent guard',async t=>{
  const h=harness(t);const playback=h.player.play('a');await flush();
  t.mock.timers.tick(3150);h.sources[0].onended();await flush();
  t.mock.timers.tick(100);await flush();assert.equal(h.activities.at(-1),true);
  t.mock.timers.tick(50);await flush();assert.deepEqual(await playback,{ok:true});
});

test('stopping during the silent guard cancels once and cannot unmute a subsequent pronunciation',async t=>{
  const h=harness(t);const first=h.player.play('a');await flush();h.sources[0].onended();await flush();t.mock.timers.tick(50);
  h.player.stop();assert.equal((await first).reason,'cancelled');
  const second=h.player.play('b');await flush();const activityCount=h.activities.length;
  t.mock.timers.tick(150);await flush();assert.equal(h.activities.length,activityCount);assert.equal(h.activities.at(-1),true);
  assert.deepEqual(await endNaturally(t,h.sources[1],second),{ok:true});
});

test('switching pronunciation releases the previous source and ignores its delayed ended callback',async t=>{
  const h=harness(t,{synchronousStop:true});const first=h.player.play('a');await flush();const old=h.sources[0];
  const second=h.player.play('b');await flush();assert.equal((await first).reason,'cancelled');assert.ok(old.stops>=1);assert.ok(old.disconnects>=1);assert.equal(h.sources.length,2);
  const activityCount=h.activities.length;old.onended();t.mock.timers.tick(200);await flush();
  assert.equal(h.activities.length,activityCount);assert.equal(h.activities.at(-1),true);assert.equal(h.player.source,h.sources[1]);
  assert.deepEqual(await endNaturally(t,h.sources[1],second),{ok:true});
});

test('an old fetch resolving after a new playback never starts or cancels a source in the new session',async t=>{
  const pending=deferred();const h=harness(t,{fetcher:url=>url==='a.mp3'?pending.promise:response(2)});
  const first=h.player.play('a');await flush();const firstSignal=h.requests[0].signal;
  const second=h.player.play('b');await flush();assert.equal(firstSignal.aborted,true);assert.equal(h.sources.length,1);
  const activityCount=h.activities.length;pending.resolve(response(1));await flush();assert.equal((await first).reason,'cancelled');
  assert.equal(h.sources.length,1);assert.equal(h.sources[0].buffer.tag,2);assert.equal(h.activities.length,activityCount);assert.equal(h.activities.at(-1),true);
  assert.deepEqual(await endNaturally(t,h.sources[0],second),{ok:true});
});

test('a decode completing after navigation neither starts audio nor emits stale activity changes',async t=>{
  const pending=deferred();const h=harness(t,{decoder:data=>new Uint8Array(data)[0]===1?pending.promise:Promise.resolve({duration:.2,tag:2})});
  const first=h.player.play('a');await flush();h.player.stop();const second=h.player.play('b');await flush();
  const activityCount=h.activities.length;pending.resolve({duration:.2,tag:1});await flush();assert.equal((await first).reason,'cancelled');
  assert.equal(h.sources.length,1);assert.equal(h.activities.length,activityCount);assert.equal(h.activities.at(-1),true);
  assert.deepEqual(await endNaturally(t,h.sources[0],second),{ok:true});
});

test('stopping an in-flight fetch resolves cancellation and releases the audio activity state',async t=>{
  const h=harness(t,{fetcher:(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true}))});
  const playback=h.player.play('a');await flush();h.player.stop();await flush();
  assert.equal((await playback).reason,'cancelled');assert.equal(h.activities.at(-1),false);assert.equal(h.requests[0].signal.aborted,true);assert.equal(h.sources.length,0);assert.equal(h.player.controller,null);
});

test('fetch errors and invalid audio resolve a failure without falling back to another voice',async t=>{
  const h=harness(t,{fetcher:async()=>({ok:false})});
  assert.equal((await h.player.play('a')).reason,'audio-unavailable');assert.equal(h.activities.at(-1),false);assert.equal(h.sources.length,0);
  assert.deepEqual(h.requests.map(r=>r.url),['a.mp3']);assert.equal(h.player.controller,null);
  h.context.decodeAudioData=async()=>{throw new Error('corrupt audio');};globalThis.fetch=async()=>response();
  assert.equal((await h.player.play('b')).reason,'audio-unavailable');assert.equal(h.activities.at(-1),false);assert.equal(h.sources.length,0);
});

test('the fetch deadline aborts the request and leaves no playable or pending source',async t=>{
  const h=harness(t,{fetcher:(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('timeout')),{once:true}))});
  let settled=false;const playback=h.player.play('a').then(result=>{settled=true;return result;});await flush();
  t.mock.timers.tick(9999);await flush();assert.equal(settled,false);t.mock.timers.tick(1);await flush();
  assert.equal((await playback).reason,'audio-unavailable');assert.equal(h.requests[0].signal.aborted,true);assert.equal(h.activities.at(-1),false);assert.equal(h.player.source,null);assert.equal(h.player.pending,null);
});

test('the playback watchdog remains a failure even if source.stop synchronously emits ended',async t=>{
  const h=harness(t,{synchronousStop:true});const playback=h.player.play('a');await flush();
  t.mock.timers.tick(3200);await flush();assert.equal((await playback).reason,'timeout');assert.ok(h.sources[0].stops>=1);assert.ok(h.sources[0].disconnects>=1);assert.equal(h.activities.at(-1),false);assert.equal(h.player.pending,null);assert.equal(h.player.source,null);
});

test('a source that fails to start is disconnected and cannot leave a stale pending operation',async t=>{
  const h=harness(t,{startThrows:true});const result=await h.player.play('a');
  assert.equal(result.reason,'audio-unavailable');assert.equal(h.activities.at(-1),false);assert.ok(h.sources[0].disconnects>=1);assert.equal(h.player.source,null);assert.equal(h.player.pending,null);
});

test('missing entries and unavailable audio contexts never fetch or silently substitute pronunciation',async t=>{
  const h=harness(t);assert.equal((await h.player.play('missing')).reason,'missing-pronunciation');
  h.context.state='suspended';assert.equal((await h.player.play('a')).reason,'audio-unavailable');assert.equal(h.requests.length,0);assert.equal(h.sources.length,0);assert.equal(h.activities.at(-1),false);
});

test('replaying cached audio uses a fresh source while preserving rate and the end guard',async t=>{
  const h=harness(t);const first=h.player.play('a');await flush();await endNaturally(t,h.sources[0],first);
  const second=h.player.play('a');await flush();assert.equal(h.requests.length,1);assert.equal(h.sources.length,2);assert.notEqual(h.sources[0],h.sources[1]);assert.equal(h.sources[1].playbackRate.value,1);
  assert.deepEqual(await endNaturally(t,h.sources[1],second),{ok:true});
});

// Model AudioParam's set/target automation so a slow fade towards zero cannot
// accidentally satisfy a test intended to require silence at the first sample.
class GainTimeline {
  constructor(value){this.value=value;this.events=[];this.cancellations=[];}
  setTargetAtTime(value,time,constant){this.events.push({type:'target',value,time,constant});}
  setValueAtTime(value,time){this.events.push({type:'set',value,time});}
  cancelScheduledValues(time){this.cancellations.push(time);this.events=this.events.filter(event=>event.time<time);}
  at(time){
    let value=this.value,target=null;
    const current=t=>target?target.value+(target.startValue-target.value)*Math.exp(-(t-target.time)/target.constant):value;
    for(const event of [...this.events].sort((a,b)=>a.time-b.time)){
      if(event.time>time)break;
      value=current(event.time);target=event.type==='target'?{...event,startValue:value}:null;
      if(event.type==='set')value=event.value;
    }
    return current(time);
  }
}
function focusAudio(){const audio=new ArcadeAudio();audio.ctx={currentTime:1,state:'running'};audio.master={gain:new GainTimeline(audio.baseVolume)};return audio;}

test('pinyin focus cancels scheduled music gain and reaches exact silence at the first sample',()=>{
  const audio=focusAudio(),gain=audio.master.gain;
  gain.setTargetAtTime(.8,.9,.25);gain.setValueAtTime(.7,1.02);gain.setTargetAtTime(1,1.2,.1);
  assert.ok(gain.at(1)>0);setPinyinAudioFocus(audio,true);
  assert.equal(audio.duckFactor,0);assert.equal(audio.muted,false);
  assert.equal(gain.at(1),0);assert.equal(gain.at(1+1/48000),0);assert.equal(gain.at(10),0);
  assert.ok(gain.cancellations.includes(1));assert.equal(audio.baseVolume,.46);
});

test('pinyin focus release fades the music back without changing the saved mute state',()=>{
  const audio=focusAudio(),gain=audio.master.gain;setPinyinAudioFocus(audio,true);audio.ctx.currentTime=2;setPinyinAudioFocus(audio,false);
  assert.equal(audio.duckFactor,1);assert.equal(gain.at(2),0);
  assert.ok(gain.at(2.001)>0&&gain.at(2.001)<.46);assert.ok(gain.at(2.07)>.25&&gain.at(2.07)<.35);
  assert.ok(Math.abs(gain.at(3)-.46)<1e-6);assert.equal(audio.muted,false);
  audio.ctx.currentTime=3;setPinyinAudioFocus(audio,true);audio.setMuted(true);audio.ctx.currentTime=4;setPinyinAudioFocus(audio,false);
  assert.equal(audio.muted,true);assert.equal(gain.at(4),0);assert.equal(gain.at(10),0);
});

test('a new pronunciation interrupts an in-progress recovery fade and remains exactly silent',()=>{
  const audio=focusAudio(),gain=audio.master.gain;setPinyinAudioFocus(audio,true);audio.ctx.currentTime=2;setPinyinAudioFocus(audio,false);
  assert.ok(gain.at(2.035)>0);audio.ctx.currentTime=2.035;setPinyinAudioFocus(audio,true);
  assert.equal(gain.at(2.035),0);assert.equal(gain.at(2.035+1/48000),0);assert.equal(gain.at(20),0);
  setPinyinAudioFocus(audio,true);assert.equal(gain.at(20),0);
});

test('audio focus is safe before AudioContext activation and keeps the pending mute preference',()=>{
  const audio=new ArcadeAudio();audio.setMuted(true);
  assert.doesNotThrow(()=>setPinyinAudioFocus(audio,true));assert.equal(audio.duckFactor,0);assert.equal(audio.muted,true);
  assert.doesNotThrow(()=>setPinyinAudioFocus(audio,false));assert.equal(audio.duckFactor,1);assert.equal(audio.muted,true);
});

test('player activity holds exact BGM silence through playback and its full ending guard',async t=>{
  const audio=focusAudio(),gain=audio.master.gain;
  const h=harness(t,{onActivity:active=>setPinyinAudioFocus(audio,active)});
  const playback=h.player.play('a');await flush();assert.equal(h.sources[0].started,true);assert.equal(gain.at(1),0);
  audio.ctx.currentTime=1.2;h.sources[0].onended();await flush();assert.equal(gain.at(1.2),0);
  audio.ctx.currentTime=1.349;t.mock.timers.tick(149);await flush();assert.equal(gain.at(1.349),0);
  audio.ctx.currentTime=1.35;t.mock.timers.tick(1);await flush();assert.deepEqual(await playback,{ok:true});
  assert.equal(gain.at(1.35),0);assert.ok(gain.at(1.42)>0&&gain.at(1.42)<.46);
});
