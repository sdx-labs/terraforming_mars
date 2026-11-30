export type LobbySettings = {prelude: boolean; corporateEra: boolean; drafting: boolean; soloTR: boolean};
export type InviteDraft = {key: string; name: string; email: string; beginner?: boolean};
export type ProfileDraft = {name: string; beginner: boolean};
export const emailKey = (email: string) => email.trim().toLowerCase();

export function profileDraft(room: any): ProfileDraft | null {
  const own = room.seats.find((seat: any) => seat.yours && seat.joined);
  return own && !room.table && room.status !== 'archived' ? {name: own.name, beginner: own.beginner ?? false} : null;
}

export function profileErrors(room: any, draft: ProfileDraft, baseRevision: number): string[] {
  const errors = [];
  const own = room.seats.find((seat: any) => seat.yours && seat.joined);
  if (!profileDraft(room)) errors.push('Join your seat before editing it. Seat choices are locked after starting.');
  if (baseRevision !== room.revision) errors.push('The table changed while you were editing. Reload your latest seat before saving.');
  if (!draft.name.trim() || draft.name.length > 40 || /[\u0000-\u001f\u007f]/.test(draft.name)) errors.push('Your name must contain 1–40 readable characters.');
  if (own) {
    const beginners = room.seats.filter((seat: any) => seat.id === own.id ? draft.beginner : seat.beginner).length;
    errors.push(...settingsErrors(room.settings, room.playerCount, beginners));
  }
  return errors;
}

export function profilePayload(room: any, draft: ProfileDraft, baseRevision: number) {
  const errors = profileErrors(room, draft, baseRevision);
  if (errors.length) throw new Error(errors[0]);
  return {name: draft.name.trim(), beginner: draft.beginner, expectedRevision: baseRevision};
}

export function inviteDraft(room: any): InviteDraft[] {
  return room.seats.filter((seat: any) => !seat.yours).map((seat: any) => ({key: seat.id, name: seat.name, email: seat.email, beginner: seat.beginner ?? false}));
}

export function sameInvitations(a: InviteDraft[], b: InviteDraft[]) {
  const comparable = (rows: InviteDraft[]) => rows.map(row => ({name: row.name.trim(), email: emailKey(row.email), beginner: row.beginner ?? false}));
  return JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));
}

export function settingsErrors(settings: LobbySettings, count: number, beginnerCount = 0): string[] {
  const errors = [];
  if (count === 1 && !settings.corporateEra) errors.push('Solo play requires Corporate Era.');
  if (count === 1 && settings.drafting) errors.push('Turn off research drafting before switching to solo.');
  if (count === 1 && beginnerCount > 0) errors.push('Beginner corporations are available only in multiplayer games.');
  if (count > 1 && settings.soloTR) errors.push('Turn off the 63 TR solo objective before adding friends.');
  if (settings.prelude && beginnerCount > 0) errors.push('Beginner corporations require Prelude to be off.');
  const corporations = 10 + (settings.corporateEra ? 2 : 0) + (settings.prelude ? 5 : 0);
  if ((count - beginnerCount) * 2 > corporations) errors.push('Six experienced players need Corporate Era or Prelude to provide enough distinct corporations.');
  return errors;
}

export function inviteErrors(room: any, draft: InviteDraft[], baseRevision: number): string[] {
  const errors = [];
  if (room.revision !== baseRevision) errors.push('The table changed while you were editing. Reload the latest invitations before applying changes.');
  if (draft.length > 5) errors.push('A table can have up to six people, including the host.');
  const host = room.seats.find((seat: any) => seat.yours);
  const emails = [emailKey(host?.email ?? ''), ...draft.map(row => emailKey(row.email))];
  if (new Set(emails).size !== emails.length) errors.push('Each seat needs a different sign-in email.');
  for (const row of draft) {
    if (!row.name.trim() || row.name.length > 40) errors.push('Each invited player needs a name of 1–40 characters.');
    if (row.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailKey(row.email))) errors.push('Use a complete sign-in email for each invited player.');
  }
  for (const seat of room.seats.filter((s: any) => s.joined && !s.yours)) {
    if (!draft.some(row => emailKey(row.email) === emailKey(seat.email))) errors.push(`${seat.name} has joined and must keep their seat.`);
  }
  errors.push(...settingsErrors(room.settings, draft.length + 1, (host?.beginner ? 1 : 0) + draft.filter(row => row.beginner).length));
  return [...new Set(errors)];
}

export function invitationPayload(room: any, draft: InviteDraft[], baseRevision: number) {
  const errors = inviteErrors(room, draft, baseRevision);
  if (errors.length) throw new Error(errors[0]);
  return draft.map(row => {
    const occupied = room.seats.find((seat: any) => seat.joined && emailKey(seat.email ?? '') === emailKey(row.email));
    // Even a tampered local draft must not rename a claimed seat.
    return {name: occupied?.name ?? row.name.trim(), email: occupied?.email ?? emailKey(row.email), beginner: occupied?.beginner ?? row.beginner ?? false};
  });
}
