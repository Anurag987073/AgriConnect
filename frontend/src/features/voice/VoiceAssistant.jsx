import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import api from '../../services/api.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import useVoiceSession from './useVoiceSession.js';
import AvatarButton from './avatar/AvatarButton.jsx';
import AvatarScene from './avatar/AvatarScene.jsx';
import VoiceWave from './avatar/VoiceWave.jsx';
import VoiceControls from './VoiceControls.jsx';
import { avatarState } from './avatar/animation.js';
import { orbState } from './transcript.js';

// AgriConnect voice assistant. Mounted ONCE in App.jsx, so it is on every page and a call keeps going while the user
// moves between pages. The panel is the assistant: a large person filling the screen, a waveform that moves only while
// the AI is talking, three quiet controls and a one-word status. No chat, no transcript. Calls need a login.
const LABEL = { idle: 'ready', listening: 'listening', speaking: 'speaking' };

export default function VoiceAssistant() {
  const { t } = useI18n(); const navigate = useNavigate(); const { user, loading } = useAuth();
  const signedIn = Boolean(user); const userId = user?._id || user?.id || null;
  const [open, setOpen] = useState(false); const [enabled, setEnabled] = useState(null); const [now, setNow] = useState(Date.now());
  const v = useVoiceSession({ onNavigate: (to) => navigate(to) });

  useEffect(() => { if (!signedIn) { setEnabled(null); return undefined; } let live = true; api.get('/voice/status').then((r) => { if (live) setEnabled(Boolean(r.data.data.enabled)); }).catch(() => { if (live) setEnabled(false); }); return () => { live = false; }; }, [signedIn, userId]);
  const { reset } = v;
  useEffect(() => { if (!loading && !signedIn) reset(); }, [loading, signedIn, userId, reset]);          // logging out ends the call
  useEffect(() => { if (!open) return undefined; const onKey = (e) => { if (e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey); }, [open]);
  useEffect(() => { if (v.phase !== 'live') return undefined; const id = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(id); }, [v.phase]);

  const orb = orbState({ phase: v.phase, muted: v.muted, lastRole: v.lastEvent.role, lastFinal: v.lastEvent.final, idleMs: now - v.lastEvent.at });
  const live = v.phase === 'live'; const connecting = v.phase === 'connecting';
  const uiState = avatarState({ phase: v.phase, muted: v.muted, speaking: live && Boolean(v.bus.isSpeaking?.()), orb });
  const statusRef = useRef({}); statusRef.current = { phase: v.phase, muted: v.muted, orb, speakerMuted: v.speakerMuted };
  const getStatus = useCallback(() => statusRef.current, []);
  const errText = !v.error ? '' : v.error.startsWith('voice.') ? t(v.error) : v.error;
  const labels = { speakerMute: t('voice.speakerMute'), speakerUnmute: t('voice.speakerUnmute'), callStart: t('voice.callStart'), callStop: t('voice.callStop'), micMute: t('voice.micMute'), micUnmute: t('voice.micUnmute') };

  if (!open) return <AvatarButton onClick={() => setOpen(true)} label={t('voice.open')} uiState={uiState} live={live || connecting} />;
  return (
    <section role="dialog" aria-label={t('voice.title')} data-voice-state={uiState}
      className="fixed inset-0 z-40 overflow-hidden bg-[#0d1a12] text-white shadow-2xl sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(88vh,640px)] sm:w-[min(94vw,840px)] sm:rounded-3xl sm:border sm:border-white/10">
      <AvatarScene bus={v.bus} getStatus={getStatus} uiState={uiState} />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/45 to-transparent" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[46%] bg-gradient-to-t from-black/70 via-black/25 to-transparent" aria-hidden="true" />

      <div className="absolute inset-x-0 top-0 flex items-start justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4">
        <p role="status" aria-live="polite" className="flex items-center gap-2 rounded-full bg-black/40 px-3 py-1.5 text-sm font-semibold backdrop-blur">
          <span className={`h-2.5 w-2.5 rounded-full ${uiState === 'speaking' ? 'animate-pulse bg-amber-300' : uiState === 'listening' ? 'animate-pulse bg-emerald-400' : 'bg-white/60'}`} aria-hidden="true" />{t(`voice.s_${LABEL[uiState]}`)}
        </p>
        <button type="button" onClick={() => setOpen(false)} aria-label={t('voice.close')} className="rounded-full bg-black/40 p-2 backdrop-blur hover:bg-black/60"><X className="h-5 w-5" aria-hidden="true" /></button>
      </div>

      {errText && <p role="alert" className="absolute inset-x-4 top-16 mx-auto max-w-md rounded-xl bg-red-950/85 px-3 py-2 text-center text-sm text-red-100 backdrop-blur">{errText}</p>}

      {signedIn ? (
        <div className="absolute inset-x-0 bottom-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-5">
          <VoiceWave bus={v.bus} getStatus={getStatus} className="mx-auto mb-3 h-14 w-full max-w-[34rem] sm:h-16" />
          <VoiceControls bus={v.bus} live={live} connecting={connecting} muted={v.muted} speakerMuted={v.speakerMuted} speakerAvailable={v.speakerAvailable && (live || connecting)}
            disabled={!live && !connecting && enabled !== true} onCall={live || connecting ? v.stop : v.start} onMic={v.toggleMute} onSpeaker={v.toggleSpeaker} labels={labels} />
          {!live && !connecting && <p className="mt-2 text-center text-[11px] leading-tight text-white/70">{enabled === false ? t('voice.errUnavailable') : t('voice.privacy')}</p>}
        </div>
      ) : (
        <div className="absolute inset-x-4 bottom-6 mx-auto max-w-sm rounded-2xl border border-white/15 bg-black/60 p-4 text-center backdrop-blur-md">
          <p className="text-sm">{t('voice.loginRequired')}</p>
          <div className="mt-3 flex justify-center gap-3">
            <Link to="/login" className="btn-primary" onClick={() => setOpen(false)}>{t('voice.login')}</Link>
            <Link to="/register" className="btn-outline !border-white/40 !text-white" onClick={() => setOpen(false)}>{t('voice.register')}</Link>
          </div>
        </div>
      )}
    </section>
  );
}
