import { useEffect, useRef } from 'react';
import { Loader2, Mic, MicOff, Volume2, VolumeX } from 'lucide-react';

// Three controls on a glass bar: speaker mute, the big microphone (start / stop the call), and the microphone status
// (live level ring; tap to mute the mic). They are deliberately quiet: the assistant is the main thing on screen.
const side = 'relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur transition hover:bg-black/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-40 sm:h-14 sm:w-14';

export default function VoiceControls({ bus, live, connecting, muted, speakerMuted, speakerAvailable, disabled, onCall, onMic, onSpeaker, labels }) {
  const ring = useRef(null);
  useEffect(() => {                                            // mic level -> ring size, without re-rendering React each frame
    if (!live || muted) { ring.current?.style.setProperty('--lvl', '0'); return undefined; }
    let raf; const loop = () => { raf = requestAnimationFrame(loop); const v = Math.min(1, (bus.micLevel?.() || 0) * 9); ring.current?.style.setProperty('--lvl', v.toFixed(2)); };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [bus, live, muted]);
  const micOn = live && !muted;
  return (
    <div className="mx-auto flex w-full max-w-[34rem] items-center justify-center gap-5 rounded-full border border-emerald-400/60 bg-black/40 px-5 py-2.5 shadow-[0_0_22px_rgba(52,216,106,0.35)] backdrop-blur-md sm:gap-9 sm:px-8">
      <button type="button" className={side} onClick={onSpeaker} disabled={!speakerAvailable} aria-pressed={speakerMuted} aria-label={speakerMuted ? labels.speakerUnmute : labels.speakerMute} title={speakerMuted ? labels.speakerUnmute : labels.speakerMute}>
        {speakerMuted ? <VolumeX className="h-5 w-5" aria-hidden="true" /> : <Volume2 className="h-5 w-5" aria-hidden="true" />}
      </button>
      <button type="button" onClick={onCall} disabled={disabled} aria-pressed={live || connecting} aria-label={live || connecting ? labels.callStop : labels.callStart} title={live || connecting ? labels.callStop : labels.callStart}
        className={`relative flex h-[4.5rem] w-[4.5rem] shrink-0 items-center justify-center rounded-full border-[3px] bg-black/55 text-white shadow-[0_0_26px_rgba(52,216,106,0.65)] backdrop-blur transition focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300/60 disabled:opacity-40 sm:h-20 sm:w-20 ${live ? 'border-emerald-300' : 'border-emerald-400'}`}>
        {live && <span className="absolute inset-0 animate-ping rounded-full border-2 border-emerald-300/50" aria-hidden="true" />}
        {connecting ? <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" /> : <Mic className="h-9 w-9 text-white" aria-hidden="true" />}
        {live && <span className="absolute -bottom-1 right-0 h-5 w-5 rounded-md bg-red-500 ring-2 ring-black/60" aria-hidden="true" />}
      </button>
      <button type="button" className={side} onClick={onMic} disabled={!live} aria-pressed={muted} aria-label={muted ? labels.micUnmute : labels.micMute} title={muted ? labels.micUnmute : labels.micMute}>
        <span ref={ring} aria-hidden="true" className={`absolute inset-0 rounded-full border-2 ${micOn ? 'border-emerald-300' : 'border-transparent'}`} style={{ transform: 'scale(calc(1 + var(--lvl, 0) * 0.35))', opacity: 'calc(0.4 + var(--lvl, 0) * 0.6)' }} />
        {micOn ? <Mic className="relative h-5 w-5 text-emerald-300" aria-hidden="true" /> : <MicOff className="relative h-5 w-5 text-white/80" aria-hidden="true" />}
      </button>
    </div>
  );
}
