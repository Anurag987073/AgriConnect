// Pure helpers for the live transcript, kept apart from React so they can be tested on their own.
// The Omni Dimension web SDK sends { role: 'user' | 'agent', text, final } where text is a CUMULATIVE snapshot of the
// current turn: render the latest snapshot, never append. final:false is interim, final:true is settled.

let counter = 0;
const nextId = () => { counter += 1; return `t${counter}`; };

export function applyTranscript(turns, event) {
  const role = event?.role === 'user' ? 'user' : event?.role === 'agent' ? 'agent' : null;
  const text = typeof event?.text === 'string' ? event.text.trim() : '';
  if (!role || !text) return turns;
  const last = turns[turns.length - 1];
  // Same speaker, turn still open: this snapshot replaces the previous one.
  if (last && last.role === role && !last.final) return [...turns.slice(0, -1), { ...last, text, final: Boolean(event.final) }];
  // A repeated "final" for a turn that is already settled is ignored.
  if (last && last.role === role && last.final && last.text === text) return turns;
  return [...turns, { id: nextId(), role, text, final: Boolean(event.final) }];
}

// True the first time a user turn becomes final and long enough to be a command. `sent` is a Set of turn ids.
export function shouldSendCommand(turns, sent, minLength = 3) {
  const last = turns[turns.length - 1];
  if (!last || last.role !== 'user' || !last.final || sent.has(last.id)) return null;
  return last.text.length >= minLength ? last : null;
}

// Short human reason for an ended call, as a translation key suffix.
export function endReason(status) {
  const r = typeof status === 'object' && status ? status.reason : '';
  return ['hangup', 'stopped', 'insufficient_balance', 'connection_lost'].includes(r) ? r : 'other';
}

// What the orb should show. The SDK exposes no audio levels, so "speaking" and "hearing" come from interim transcripts.
export function orbState({ phase, muted, lastRole, lastFinal, idleMs }) {
  if (phase === 'connecting') return 'connecting';
  if (phase !== 'live') return 'idle';
  if (muted) return 'muted';
  if (lastRole && !lastFinal && idleMs < 1500) return lastRole === 'agent' ? 'speaking' : 'hearing';
  return 'listening';
}
