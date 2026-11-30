import React from 'react';

export default function WaitingDecision({table}: {table: any}) {
  return <aside className="panel decision waiting" role="status">
    <span className="orbit-icon" aria-hidden="true">◌</span>
    <h2>{table.draftPickSaved ? 'Draft pick saved' : 'Your turn is saved'}</h2>
    {table.draftPickSaved ? <p>Waiting for the other players to pick. Your next choice will appear when the round advances.</p>
      : <p>Waiting for {table.players.find((player: any) => player.color === table.game.activeColor)?.name ?? 'the other players'}.</p>}
    <p className="muted">You can leave and return to this table whenever you’re ready.</p>
  </aside>;
}
