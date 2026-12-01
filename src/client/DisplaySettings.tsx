import React, {useId, useRef, useState} from 'react';
import {DEFAULT_DISPLAY, DISPLAY_KEY, parseDisplayPreferences, validDisplayPreferences, type DisplayPreferences} from './display-preferences';
import type {useTurnSound} from './use-turn-sound';

export function useTableDisplay() {
  const [state, setState] = useState(() => {
    try { return {preferences: parseDisplayPreferences(localStorage.getItem(DISPLAY_KEY)), storageError: false, notice: ''}; }
    catch { return {preferences: {...DEFAULT_DISPLAY}, storageError: true, notice: ''}; }
  });
  const update = (value: DisplayPreferences, reset = false) => {
    const preferences = validDisplayPreferences(value);
    let storageError = false;
    try {
      if (reset) localStorage.removeItem(DISPLAY_KEY);
      else localStorage.setItem(DISPLAY_KEY, JSON.stringify(preferences));
    } catch { storageError = true; }
    setState({preferences, storageError, notice: reset ? 'Default table display restored.' : ''});
  };
  return {...state, update, reset: () => update({...DEFAULT_DISPLAY}, true)};
}

export default function DisplaySettings({display, sound}: {display: ReturnType<typeof useTableDisplay>; sound: ReturnType<typeof useTurnSound>}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const soundHint = useId();
  const close = () => { if (menu.current) menu.current.open = false; menu.current?.querySelector('summary')?.focus(); };
  return <details ref={menu} className="display-controls" onKeyDown={event => {if (event.key === 'Escape') {event.stopPropagation(); close();}}}>
    <summary>Display</summary>
    <div>
      <label>Table spacing<select value={display.preferences.density} onChange={event => display.update({...display.preferences, density: event.target.value as DisplayPreferences['density']})}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
      <p>Compact reduces gaps and padding. Text and controls keep their size.</p>
      <label>Table motion<select value={display.preferences.motion} onChange={event => display.update({...display.preferences, motion: event.target.value as DisplayPreferences['motion']})}><option value="system">Follow device setting</option><option value="reduce">Reduce motion</option></select></label>
      <p>Reduced motion turns off table transitions and animations. Your device’s reduced-motion setting always applies.</p>
      <label className="check turn-sound"><input type="checkbox" checked={display.preferences.turnSound} aria-describedby={soundHint} onChange={event => {
        const enabled = event.target.checked;
        display.update({...display.preferences, turnSound: enabled});
        if (enabled) void sound.test(); else sound.stop();
      }}/>Turn sound</label>
      <p id={soundHint}>Play a brief sound when this table changes from waiting to your next choice. Enabling plays a sample. After reopening, use Test sound to enable audio in this tab.</p>
      {display.preferences.turnSound&&<div className="turn-sound-status"><button type="button" disabled={sound.status==='starting'} onClick={()=>void sound.test()}>Test sound</button><p role="status">{sound.status==='starting'?'Enabling sound…':sound.status==='ready'?'Sound is ready in this tab.':sound.status==='unavailable'?'This browser could not play sound. Try Test sound again.':'Test sound to enable it in this tab. Browser or device settings may silence it.'}</p></div>}
      <p className="display-storage" role="status">{display.storageError ? 'Display settings apply for this visit. Your browser could not remember them.' : display.notice || 'Display settings are remembered on this device.'}</p>
      <div className="display-buttons"><button type="button" onClick={()=>{sound.stop();display.reset();}}>Reset display</button><button type="button" onClick={close}>Done</button></div>
    </div>
  </details>;
}
