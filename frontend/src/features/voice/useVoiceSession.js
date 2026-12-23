import { useCallback, useEffect, useRef, useState } from 'react';
import api, { errorInfo } from '../../services/api.js';
import { applyTranscript, endReason, shouldSendCommand } from './transcript.js';

// Talks to our own backend for everything secret (POST /voice/session) and to Omni Dimension for the live call.
// Two documented ways to run the call, same events either way:
//   default            ./omniProtocolClient.js, the web call protocol. We play the agent's audio ourselves, so the
//                      avatar can lip-sync to the REAL voice (bus.analyser).
//   VITE_VOICE_TRANSPORT=sdk   the official @omnidim-ai/client WebSession. It plays audio internally, so the avatar
//                      follows the transcript text instead.
// Either is loaded only when a call starts, so neither adds anything to the rest of the site.
const useSdk = import.meta.env.VITE_VOICE_TRANSPORT === 'sdk';

export default function useVoiceSession({ onNavigate } = {}) {
  const [phase, setPhase] = useState('idle');          // idle | connecting | live | ended
  const [turns, setTurns] = useState([]);
  const [cards, setCards] = useState([]);              // [{ id, turnId, result }]
  const [muted, setMuted] = useState(false); const [speakerMuted, setSpeakerMuted] = useState(false);
  const [error, setError] = useState('');              // translation key or server text
  const [ended, setEnded] = useState('');
  const [lastEvent, setLastEvent] = useState({ role: null, final: true, at: 0 });
  const session = useRef(null); const turnsRef = useRef([]); const sent = useRef(new Set()); const queue = useRef(Promise.resolve());
  const alive = useRef(true); const navigateRef = useRef(onNavigate); const agentText = useRef('');
  // Read-only window into the live call for the avatar (it reads this every frame, so it is plain functions, not React state).
  const bus = useRef({ analyser: () => session.current?.analyser ?? null, isSpeaking: () => session.current?.isSpeaking?.() ?? false, micLevel: () => session.current?.micLevel ?? 0, agentText: () => agentText.current }).current;
  navigateRef.current = onNavigate;

  useEffect(() => { alive.current = true; return () => { alive.current = false; try { session.current?.stop(); } catch { /* already closed */ } }; }, []);

  // One farmer sentence -> the matching card from the site's own data. Run one at a time, in order.
  const runCommand = useCallback((text, turnId) => {
    queue.current = queue.current.then(async () => {
      try {
        const { data } = await api.post('/voice/command', { text, mode: 'navigate' });   // the screen shows no cards now, so only page-opening commands need an answer
        const result = data.data;
        if (!alive.current || !result || result.intent === 'none') return;
        setCards((c) => [...c, { id: `${turnId}-${c.length}`, turnId, result }]);
        if (result.navigate) navigateRef.current?.(result.navigate);
      } catch { /* the conversation carries on even if a card could not be built */ }
    });
  }, []);

  const handleTranscript = useCallback((event) => {
    if (event?.role === 'agent' && typeof event.text === 'string') agentText.current = event.text;
    const next = applyTranscript(turnsRef.current, event);
    if (next === turnsRef.current) return;
    turnsRef.current = next; setTurns(next);
    setLastEvent({ role: event.role, final: Boolean(event.final), at: Date.now() });
    const cmd = shouldSendCommand(next, sent.current);
    if (cmd) { sent.current.add(cmd.id); runCommand(cmd.text, cmd.id); }
  }, [runCommand]);

  const start = useCallback(async () => {
    if (phase === 'connecting' || phase === 'live') return;
    setError(''); setEnded(''); setMuted(false); setSpeakerMuted(false); setPhase('connecting');
    turnsRef.current = []; sent.current = new Set(); agentText.current = ''; setTurns([]); setCards([]);
    // Browsers (iOS Safari especially) only start audio inside the tap that began the call, so unlock it before any await.
    let ctx = null; const AC = window.AudioContext || window.webkitAudioContext;
    if (!useSdk && AC) { try { ctx = new AC(); ctx.resume?.(); } catch { ctx = null; } }
    try {
      const { data } = await api.post('/voice/session');
      let s;
      if (useSdk) { const { WebSession } = await import('@omnidim-ai/client'); s = new WebSession(); }
      else { const { OmniProtocolSession } = await import('./omniProtocolClient.js'); s = new OmniProtocolSession(); }
      session.current = s;
      s.on('status', (st) => {
        if (!alive.current) return;
        if (st === 'active') setPhase('live');
        else if (st === 'connecting') setPhase('connecting');
        else if (st && st.state === 'ended') { setPhase('ended'); setEnded(endReason(st)); session.current = null; }
      });
      s.on('transcript', (t) => { if (alive.current) handleTranscript(t); });
      s.on('error', (e) => { if (alive.current) setError(e?.name === 'NotAllowedError' || /permission|denied/i.test(e?.message || '') ? 'voice.errMic' : 'voice.errGeneric'); });
      await s.start({ wsUrl: data.data.wsUrl, audioContext: ctx });
    } catch (e) {
      try { ctx?.close(); } catch { /* ignore */ }
      if (!alive.current) return;
      session.current = null; setPhase('idle');
      if (e?.name === 'NotAllowedError' || e?.name === 'NotFoundError') setError('voice.errMic');
      else if (e?.response) setError(errorInfo(e).message);       // our server's own, already farmer-safe, message
      else setError('voice.errGeneric');
    }
  }, [phase, handleTranscript]);

  // Used when the farmer logs out: end any call and forget the conversation, so nothing personal stays on screen.
  const reset = useCallback(() => {
    try { session.current?.stop(); } catch { /* ignore */ }
    session.current = null; turnsRef.current = []; sent.current = new Set(); agentText.current = '';
    setTurns([]); setCards([]); setError(''); setEnded(''); setMuted(false); setPhase('idle');
  }, []);

  const stop = useCallback(() => { try { session.current?.stop(); } catch { /* ignore */ } session.current = null; setPhase('ended'); setEnded('stopped'); }, []);
  const toggleSpeaker = useCallback(() => { const next = !speakerMuted; try { session.current?.setSpeakerMuted?.(next); setSpeakerMuted(next); } catch { /* ignore */ } }, [speakerMuted]);
  const toggleMute = useCallback(() => { const next = !muted; try { session.current?.mute(next); setMuted(next); } catch { /* ignore */ } }, [muted]);

  // Typing is the fallback for noisy fields: it goes through the same command endpoint and shows the same cards.
  const sendText = useCallback((text) => {
    const clean = String(text || '').trim().slice(0, 300);
    if (!clean) return;
    const id = `typed${Date.now()}`;
    const next = [...turnsRef.current, { id, role: 'user', text: clean, final: true }];
    turnsRef.current = next; setTurns(next); sent.current.add(id); runCommand(clean, id);
  }, [runCommand]);

  return { speakerMuted, speakerAvailable: !useSdk, toggleSpeaker, phase, turns, cards, muted, error, ended, lastEvent, bus, start, stop, reset, toggleMute, sendText };
}
