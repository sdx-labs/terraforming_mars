import React from 'react';

export default function WaitingDecision({table}: {table: any}) {
  const waiting = table.players.filter((player: any) => player.hasRequiredDecision && player.color !== table.color);
  const names = waiting.map((player: any) => player.name).join(', ');
  // Older/sparse action models may lack readiness, but simultaneous phases
  // must never infer outstanding choices from the turn-order marker.
  const legacyActive = table.game.phase === 'action' && table.players.some((player: any) => typeof player.hasRequiredDecision !== 'boolean')
    ? table.players.find((player: any) => player.color === table.game.activeColor && player.color !== table.color)?.name : undefined;
  return <aside className="panel decision waiting" role="status">
    <span className="orbit-icon" aria-hidden="true">◌</span>
    <h2>{table.draftPickSaved ? 'Draft pick saved' : table.game.phase === 'research' ? 'Your selection is saved' : 'Your turn is saved'}</h2>
    {table.draftPickSaved ? <p>Waiting for the other players to pick. Your next choice will appear when the round advances.</p>
      : <p>{names || legacyActive ? `Waiting for ${names || legacyActive}.` : 'Waiting for the table to advance.'}</p>}
    {table.draftPickSaved && names && <p>Still choosing: {names}.</p>}
    <p className="muted">You can leave and return to this table whenever you’re ready.</p>
  </aside>;
}
