import {useEffect, useRef, useState} from 'react';
import {createTurnSoundPlayer, turnSoundBecameReady, type SoundStatus, type TurnSoundSnapshot} from './turn-sound';

export function useTurnSound(snapshot: TurnSoundSnapshot) {
  const [player] = useState(() => createTurnSoundPlayer());
  const previous = useRef<TurnSoundSnapshot | undefined>(undefined);
  const [status, setStatus] = useState<SoundStatus | 'starting'>('activate');
  useEffect(() => {
    player.stop(); setStatus('activate');
    return () => player.stop();
  }, [snapshot.identity, player]);
  useEffect(() => { if (!snapshot.enabled) {player.stop(); setStatus('activate');} }, [snapshot.enabled, player]);
  useEffect(() => {
    const notify = turnSoundBecameReady(previous.current, snapshot);
    previous.current = snapshot;
    if (notify) setStatus(player.play());
  }, [snapshot.identity, snapshot.enabled, snapshot.active, snapshot.ready, player]);
  return {
    status,
    test: async () => {setStatus('starting'); const next = await player.activate(); if (next !== 'cancelled') setStatus(next);},
    stop: () => {player.stop(); setStatus('activate');},
  };
}
