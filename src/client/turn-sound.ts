export type TurnSoundSnapshot = {identity: string; enabled: boolean; active: boolean; ready: boolean};
export type SoundStatus = 'ready' | 'activate' | 'unavailable' | 'cancelled';

/** Only a newly required own choice after observed waiting, never initial load,
 * an immediate follow-up, a public revision, or restoring a paused/blocked view. */
export function turnSoundBecameReady(previous: TurnSoundSnapshot | undefined, next: TurnSoundSnapshot): boolean {
  return !!previous && previous.identity === next.identity && previous.enabled && next.enabled &&
    previous.active && next.active && !previous.ready && next.ready;
}

/** Lazy, local synthesized audio. Automatic cues never resume a suspended context
 * or queue an old notification. Only an explicit user gesture calls activate. */
export function createTurnSoundPlayer(createContext: () => AudioContext = () => new window.AudioContext()) {
  let context: AudioContext | undefined, generation = 0;
  const voices = new Set<{oscillator: OscillatorNode; gain?: GainNode}>();
  const release = (voice: {oscillator: OscillatorNode; gain?: GainNode}) => {
    voice.oscillator.onended = null;
    try { voice.oscillator.stop(); } catch {}
    try { voice.oscillator.disconnect(); voice.gain?.disconnect(); } catch {}
    voices.delete(voice);
  };
  const clearVoices = () => { for (const voice of voices) release(voice); };
  const stop = () => {
    generation++; clearVoices();
    const previous = context; context = undefined;
    try { if (previous && previous.state !== 'closed') void previous.close().catch(() => {}); } catch {}
  };
  const play = (): SoundStatus => {
    if (!context || context.state !== 'running') return 'activate';
    try {
      clearVoices();
      const voice: {oscillator: OscillatorNode; gain?: GainNode} = {oscillator: context.createOscillator()};
      voices.add(voice); voice.gain = context.createGain();
      const now = context.currentTime, gain = voice.gain.gain;
      voice.oscillator.type = 'sine';
      voice.oscillator.frequency.setValueAtTime(523.25, now);
      voice.oscillator.frequency.setValueAtTime(659.25, now + 0.15);
      gain.setValueAtTime(0, now);
      gain.linearRampToValueAtTime(0.06, now + 0.01);
      gain.linearRampToValueAtTime(0, now + 0.12);
      gain.setValueAtTime(0, now + 0.15);
      gain.linearRampToValueAtTime(0.06, now + 0.16);
      gain.linearRampToValueAtTime(0, now + 0.3);
      voice.oscillator.connect(voice.gain); voice.gain.connect(context.destination);
      voice.oscillator.onended = () => release(voice);
      voice.oscillator.start(now); voice.oscillator.stop(now + 0.3);
      return 'ready';
    } catch { stop(); return 'unavailable'; }
  };
  const activate = async (): Promise<SoundStatus> => {
    const request = ++generation;
    try {
      if (!context || context.state === 'closed') context = createContext();
      const current = context;
      if (current.state !== 'running') await current.resume();
      if (request !== generation || current !== context) return 'cancelled';
      return play();
    } catch {
      if (request !== generation) return 'cancelled';
      stop(); return 'unavailable';
    }
  };
  return {activate, play, stop};
}
