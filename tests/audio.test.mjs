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
