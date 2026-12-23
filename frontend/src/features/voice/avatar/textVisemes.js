// Text -> viseme sequence for Hindi (Devanagari), Hinglish (Hindi typed in English letters) and English.
// Used only when the real audio is not available (for example when the official SDK plays the sound itself).
// It is a timing approximation, not a phonetic transcription.
const MS_VOWEL = 95; const MS_CONS = 55; const MS_GAP = 70;

const DEV_CONS = {
  PP: 'पफबभम', FF: 'व', DD: 'तथदधटठडढळल', nn: 'नण', kk: 'कखगघङ', CH: 'चछजझञ', SS: 'सशषज़फ़', RR: 'रड़ढ़', I: 'य',
};
const DEV_VOWEL = { aa: 'अआा', I: 'इईिी', U: 'उऊुू', E: 'एऐेै', O: 'ओऔोौऑ' };
const DEV_NASAL = 'ंँ';
const lookup = (table) => { const m = new Map(); for (const [v, chars] of Object.entries(table)) for (const c of chars) m.set(c, v); return m; };
const DC = lookup(DEV_CONS); const DV = lookup(DEV_VOWEL);

const LAT_DIGRAPH = { sh: 'CH', ch: 'CH', th: 'TH', ph: 'FF', bh: 'PP', kh: 'kk', gh: 'kk', dh: 'DD', jh: 'CH', ng: 'kk', ck: 'kk', oo: 'U', ee: 'I', aa: 'aa', ai: 'E', au: 'O', ou: 'O', ea: 'I' };
const LAT_CHAR = { p: 'PP', b: 'PP', m: 'PP', f: 'FF', v: 'FF', t: 'DD', d: 'DD', n: 'nn', l: 'DD', k: 'kk', g: 'kk', q: 'kk', c: 'kk', j: 'CH', s: 'SS', z: 'SS', x: 'SS', r: 'RR', a: 'aa', e: 'E', i: 'I', o: 'O', u: 'U', w: 'U', y: 'I' };
const isVowel = (v) => ['aa', 'E', 'I', 'O', 'U'].includes(v);
const item = (v) => ({ v, d: v === 'sil' ? MS_GAP : isVowel(v) ? MS_VOWEL : MS_CONS });

export function textToVisemes(text) {
  const s = String(text ?? '').normalize('NFC').toLowerCase(); const out = [];
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (c === ' ' || c === '\n' || /[.,;:!?।\-–—]/.test(c)) { if (out.length && out[out.length - 1].v !== 'sil') out.push(item('sil')); continue; }
    if (DV.has(c)) { out.push(item(DV.get(c))); continue; }
    if (DC.has(c)) { out.push(item(DC.get(c))); if (DC.has(s[i + 1])) out.push(item('aa')); continue; }   // inherent "a" between two consonants (a virama in between means none)
    if (DEV_NASAL.includes(c)) { out.push(item('nn')); continue; }
    if (c === 'ह' || c === 'h') continue;                                       // breathy: no visible mouth shape of its own
    if (/[a-z]/.test(c)) {
      const two = s.slice(i, i + 2);
      if (LAT_DIGRAPH[two]) { out.push(item(LAT_DIGRAPH[two])); i += 1; continue; }
      if (LAT_CHAR[c]) out.push(item(LAT_CHAR[c]));
    }
  }
  return out;
}

// Plays a growing text as a timed queue. feed() takes the latest cumulative snapshot of the turn.
export class TextLipSync {
  constructor() { this.reset(); }
  reset() { this.prev = ''; this.queue = []; this.cur = null; this.curEnd = 0; this.lastFeed = 0; }
  feed(text, now) {
    const t = String(text ?? '');
    const delta = t.startsWith(this.prev) ? t.slice(this.prev.length) : t;      // a new turn replaces, a longer snapshot only adds
    if (!t.startsWith(this.prev)) this.queue = [];
    this.prev = t;
    if (delta.trim()) { this.queue.push(...textToVisemes(delta)); this.lastFeed = now; }
  }
  // { viseme, openness, active } at time `now` (ms)
  sample(now) {
    if (this.cur && now >= this.curEnd) this.cur = null;
    if (!this.cur && this.queue.length) {
      const backlog = this.queue.reduce((a, x) => a + x.d, 0);
      const speed = backlog > 1500 ? 1.6 : 1;                                   // catch up when the text runs ahead of the voice
      const next = this.queue.shift(); this.cur = next; this.curEnd = now + next.d / speed;
    }
    if (!this.cur) return { viseme: 'sil', openness: 0, active: now - this.lastFeed < 500 };
    return { viseme: this.cur.v, openness: this.cur.v === 'sil' ? 0 : isVowel(this.cur.v) ? 0.9 : 0.6, active: true };
  }
}
