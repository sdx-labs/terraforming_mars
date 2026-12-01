import test from 'node:test';
import assert from 'node:assert/strict';
import {createTurnSoundPlayer,turnSoundBecameReady} from '../src/client/turn-sound.ts';
import {audioFixture} from './audio-fixture.mjs';

test('turn sound requires an enabled same-seat waiting-to-choice transition with both views active',()=>{
 const waiting={identity:'table:seat',enabled:true,active:true,ready:false},ready={...waiting,ready:true};
 assert.equal(turnSoundBecameReady(waiting,ready),true);
 for(const [previous,next] of [[undefined,ready],[ready,ready],[waiting,waiting],[{...waiting,enabled:false},ready],[waiting,{...ready,enabled:false}],[{...waiting,active:false},ready],[waiting,{...ready,active:false}],[waiting,{...ready,identity:'table:other-seat'}],[waiting,{...ready,identity:'other-table:seat'}]])assert.equal(turnSoundBecameReady(previous,next),false);
});

test('turn audio is lazy, bounded, non-overlapping and never automatically resumes a suspended context',async()=>{
 const f=audioFixture(),player=createTurnSoundPlayer(()=>new f.AudioContext());
 assert.equal(player.play(),'activate');assert.equal(f.contexts.length,0);
 assert.equal(await player.activate(),'ready');assert.equal(f.contexts.length,1);assert.equal(f.contexts[0].resumes,1);assert.equal(f.voices.length,1);
 const first=f.voices[0];assert.equal(first.starts.length,1);assert.ok(first.stops[0]-first.starts[0]>0&&first.stops[0]-first.starts[0]<=0.5);assert.ok(first.gainNode.gain.values.every(x=>x.value>=0&&x.value<=0.1));
 assert.equal(player.play(),'ready');assert.equal(f.voices.length,2);assert.equal(first.disconnected,true);assert.equal(first.gainNode.disconnected,true);assert.equal(f.contexts[0].resumes,1);
 const second=f.voices[1];second.onended();assert.equal(second.disconnected,true);assert.equal(second.gainNode.disconnected,true);
 f.contexts[0].state='suspended';assert.equal(player.play(),'activate');assert.equal(f.voices.length,2);assert.equal(f.contexts[0].resumes,1);
 assert.equal(await player.activate(),'ready');assert.equal(f.contexts[0].resumes,2);assert.equal(f.voices.length,3);
 player.stop();assert.equal(f.voices[2].disconnected,true);assert.equal(f.contexts[0].closes,1);assert.equal(player.play(),'activate');assert.equal(f.contexts.length,1);
});

test('disabling or replacing pending audio activation cancels stale samples and releases its context',async()=>{
 const f=audioFixture({deferResume:true}),player=createTurnSoundPlayer(()=>new f.AudioContext());
 const cancelled=player.activate();assert.equal(f.pending.length,1);player.stop();f.pending[0].resolve();assert.equal(await cancelled,'cancelled');assert.equal(f.voices.length,0);assert.equal(f.contexts[0].state,'closed');
 const older=player.activate(),latest=player.activate();f.pending[1].resolve();assert.equal(await older,'cancelled');f.pending[2].resolve();assert.equal(await latest,'ready');assert.equal(f.voices.length,1);player.stop();assert.equal(f.contexts[1].closes,1);
});

test('unsupported, rejected and failed audio stays nonfatal and can recover after another explicit test',async()=>{
 const f=audioFixture({creationFails:true}),player=createTurnSoundPlayer(()=>new f.AudioContext());
 assert.equal(await player.activate(),'unavailable');assert.equal(player.play(),'activate');
 f.options.creationFails=false;f.options.resumeFails=true;assert.equal(await player.activate(),'unavailable');assert.equal(f.contexts[0].state,'closed');
 f.options.resumeFails=false;f.options.playFails=true;assert.equal(await player.activate(),'unavailable');assert.equal(f.contexts[1].state,'closed');
 f.options.playFails=false;assert.equal(await player.activate(),'ready');assert.equal(f.voices.length,1);player.stop();
});
