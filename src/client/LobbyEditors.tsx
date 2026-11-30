import React, {useEffect, useState} from 'react';
import {emailKey, invitationPayload, inviteDraft, inviteErrors, profileDraft, profileErrors, profilePayload, sameInvitations, settingsErrors, type InviteDraft, type LobbySettings, type ProfileDraft} from './lobby-logic';

type Props = {room: any; disabled: boolean; command: (type: string, extra: any) => void};

function SeatProfileForm({room, disabled, command}: Props) {
  const [draft, setDraft] = useState<ProfileDraft>(() => profileDraft(room)!);
  const [baseRevision, setBaseRevision] = useState(room.revision);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const latest = profileDraft(room)!;
    if (!dirty || draft.name.trim() === latest.name && draft.beginner === latest.beginner) {setDraft(latest); setBaseRevision(room.revision); setDirty(false);}
  }, [room.revision, dirty]);
  const stale = room.revision !== baseRevision;
  const errors = profileErrors(room, draft, baseRevision);
  const reset = () => {setDraft(profileDraft(room)!); setBaseRevision(room.revision); setDirty(false);};
  return <details className="lobby-editor"><summary>Edit your seat</summary><form onSubmit={event => {
    event.preventDefault(); if (!disabled && dirty && !errors.length) command('profile', profilePayload(room, draft, baseRevision));
  }}><fieldset disabled={disabled}><label>Your name<input name="name" required value={draft.name} maxLength={40} onChange={event => {setDraft({...draft, name: event.target.value}); setDirty(true);}} /></label>
    <div className="settings-grid"><label className="check"><input name="beginner" type="checkbox" checked={draft.beginner} disabled={room.settings.prelude || room.playerCount === 1} onChange={event => {setDraft({...draft, beginner: event.target.checked}); setDirty(true);}} />Beginner corporation</label></div>
    {room.settings.prelude && <p className="muted">Beginner corporations are available when Prelude is off.</p>}
    {room.playerCount === 1 && <p className="muted">Solo missions use experienced corporations.</p>}
    {dirty && !!errors.length && <ul className="validation" role={stale ? 'status' : undefined}>{errors.map(error => <li key={error}>{error}</li>)}</ul>}
    <div className="editor-actions"><button className="primary" disabled={disabled || !dirty || errors.length > 0}>Save seat</button><button type="button" disabled={disabled || !dirty && !stale} onClick={reset}>{stale ? 'Reload latest seat' : 'Discard changes'}</button></div>
  </fieldset></form></details>;
}

export function SeatProfileEditor(props: Props) {
  const own = props.room.seats.find((seat: any) => seat.yours && seat.joined);
  if (!own || !profileDraft(props.room)) return null;
  return <SeatProfileForm key={`${props.room.id}:${own.id}`} {...props} />;
}

export function LobbySettingsEditor({room, disabled, command}: Props) {
  const [draft, setDraft] = useState<LobbySettings>({...room.settings});
  const [baseRevision, setBaseRevision] = useState(room.revision);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {if (!dirty || JSON.stringify(draft) === JSON.stringify(room.settings)) {setDraft({...room.settings}); setBaseRevision(room.revision); setDirty(false);}}, [room.revision, dirty]);
  const stale = room.revision !== baseRevision;
  const errors = settingsErrors(draft, room.playerCount, room.seats.filter((s: any) => s.beginner).length);
  const change = (key: keyof LobbySettings, value: boolean) => {setDraft({...draft, [key]: value}); setDirty(true);};
  const reset = () => {setDraft({...room.settings}); setBaseRevision(room.revision); setDirty(false);};
  return <details className="lobby-editor"><summary>Edit game settings</summary><form onSubmit={event => {
    event.preventDefault(); if (!disabled && !stale && !errors.length && dirty) command('settings', {settings: draft, expectedRevision: baseRevision});
  }}><fieldset disabled={disabled}><p className="muted">Rules apply to everyone at this table. Changes are saved only when you select Apply settings.</p>
    <div className="settings-grid"><label className="check"><input type="checkbox" checked={draft.prelude} onChange={event => change('prelude', event.target.checked)} />Prelude</label>
      <label className="check"><input type="checkbox" checked={draft.corporateEra} onChange={event => change('corporateEra', event.target.checked)} />Corporate Era</label>
      {room.playerCount > 1 && <label className="check"><input type="checkbox" checked={draft.drafting} onChange={event => change('drafting', event.target.checked)} />Research drafting</label>}
      {room.playerCount === 1 && <label className="check"><input type="checkbox" checked={draft.soloTR} onChange={event => change('soloTR', event.target.checked)} />63 TR solo objective</label>}
    </div>
    {stale && <p className="notice" role="status">The table changed while you were editing. Reload its latest settings before applying changes.</p>}
    {!!errors.length && <ul className="validation">{errors.map(error => <li key={error}>{error}</li>)}</ul>}
    <div className="editor-actions"><button className="primary" disabled={disabled || stale || !dirty || errors.length > 0}>Apply settings</button><button type="button" disabled={disabled || !dirty && !stale} onClick={reset}>{stale ? 'Reload latest settings' : 'Discard changes'}</button></div>
  </fieldset></form></details>;
}

export function InvitationsEditor({room, disabled, command}: Props) {
  const [draft, setDraft] = useState<InviteDraft[]>(() => inviteDraft(room));
  const [baseRevision, setBaseRevision] = useState(room.revision);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {if (!dirty || sameInvitations(draft, inviteDraft(room))) {setDraft(inviteDraft(room)); setBaseRevision(room.revision); setDirty(false);}}, [room.revision, dirty]);
  const errors = inviteErrors(room, draft, baseRevision);
  const stale = room.revision !== baseRevision;
  const change = (key: string, changes: Partial<InviteDraft>) => {setDraft(draft.map(row => row.key === key ? {...row, ...changes} : row)); setDirty(true);};
  const reset = () => {setDraft(inviteDraft(room)); setBaseRevision(room.revision); setDirty(false);};
  return <details className="lobby-editor"><summary>Edit invitations · {room.playerCount} seats</summary><form onSubmit={event => {
    event.preventDefault(); if (!disabled && !errors.length && dirty) command('invites', {invites: invitationPayload(room, draft, baseRevision), expectedRevision: baseRevision});
  }}><fieldset disabled={disabled}><p className="muted">Add or remove people who have not joined. Joined players keep their names, accounts, colors, and seats.</p>
    <div className="invite-edit-list">{draft.map((row, index) => {
      const occupied = room.seats.find((seat: any) => seat.joined && !seat.yours && emailKey(seat.email) === emailKey(row.email));
      return <div className="invite-edit-row" key={row.key}><div className="invite-row-title"><h3>{occupied ? `${occupied.name} · Joined` : `Invitation ${index + 1}`}</h3>{!occupied && <button type="button" disabled={disabled} onClick={() => {setDraft(draft.filter(item => item.key !== row.key)); setDirty(true);}}>Remove invitation {index + 1}</button>}</div>
        <div className="form-row"><label>Player {index + 2} name<input required value={occupied?.name ?? row.name} readOnly={!!occupied} maxLength={40} onChange={event => change(row.key, {name: event.target.value})} /></label>
          <label>Player {index + 2} email<input type="email" required value={occupied?.email ?? row.email} readOnly={!!occupied} maxLength={254} autoComplete="off" onChange={event => change(row.key, {email: event.target.value})} /></label></div>
        {occupied && <p className="muted occupied-note">This player has claimed their seat and cannot be reassigned.</p>}
        <label className="check"><input type="checkbox" checked={occupied?.beginner ?? row.beginner ?? false} disabled={!!occupied || room.settings.prelude} onChange={event => change(row.key, {beginner: event.target.checked})} />Beginner corporation{room.settings.prelude ? ' · turn off Prelude first' : ''}</label>
      </div>;
    })}</div>
    {!draft.length && <p className="notice">With no invitations, this becomes a solo mission. Solo play requires Corporate Era and no research drafting.</p>}
    <button type="button" disabled={disabled || draft.length >= 5} onClick={() => {setDraft([...draft, {key: crypto.randomUUID(), name: '', email: '', beginner: false}]); setDirty(true);}}>Add a player</button>
    {stale && <p className="notice" role="status">Reloading the latest invitations discards your unsaved edits and keeps any newly joined players.</p>}
    {!!errors.length && dirty && <ul className="validation">{errors.map(error => <li key={error}>{error}</li>)}</ul>}
    <div className="editor-actions"><button className="primary" disabled={disabled || !dirty || errors.length > 0}>Apply invitations</button><button type="button" disabled={disabled || !dirty && !stale} onClick={reset}>{stale ? 'Reload latest invitations' : 'Discard changes'}</button></div>
  </fieldset></form></details>;
}

export default function LobbyEditors(props: Props) {
  if (!props.room.isHost || props.room.table || props.room.status === 'archived') return null;
  return <section className="host-editors" aria-label="Host controls"><h3>Host controls</h3><LobbySettingsEditor {...props} /><InvitationsEditor {...props} /></section>;
}
