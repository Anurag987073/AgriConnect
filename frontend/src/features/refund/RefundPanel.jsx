import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../../services/api.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../components/common/Toast.jsx';
import { badgeClass } from '../market/format.js';

const REASONS = ['damaged', 'wrong_item', 'not_as_described', 'quality', 'other'];
const tone = { requested: 'warn', approved: 'ok', rejected: 'bad', refunded: 'ok' };

// Everything about one order's refund. Buyer: ask for it and follow it. Seller: approve/reject, and for cash orders record the payback.
export default function RefundPanel({ o, seller = false, onChange }) {
  const { t, lang } = useI18n(); const { notify } = useToast();
  const [open, setOpen] = useState(false); const [reason, setReason] = useState(''); const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const r = o.refund;
  const run = async (fn, done) => { setErr(''); setBusy(true); try { await fn(); if (done) notify(done); setOpen(false); onChange?.(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); } };

  const send = (e) => { e.preventDefault(); if (!reason) return setErr(t('refund.reasonLabel')); run(() => api.post(`/orders/${o.id}/refund`, { reason, details }), t('refund.requested')); };
  const decide = (decision) => {
    let note;
    if (decision === 'reject') { note = window.prompt(t('refund.rejectPrompt')); if (!note) return; }
    run(() => api.patch(`/orders/${o.id}/refund`, { decision, note }));
  };
  const sent = () => { const reference = window.prompt(t('refund.sentPrompt')); if (reference) run(() => api.post(`/orders/${o.id}/refund/sent`, { reference })); };

  const canAsk = !seller && o.refundUntil && !r;
  if (!r && !canAsk) return null;
  const msg = r && (r.status === 'requested' ? t(seller ? 'refund.msg_requested_seller' : 'refund.msg_requested_buyer')
    : r.status === 'approved' ? t(o.paymentMethod === 'cod' && seller ? 'refund.msg_approved_cod' : o.paymentMethod === 'cod' ? 'refund.msg_approved_cod' : 'refund.msg_approved_online')
    : r.status === 'rejected' ? t('refund.msg_rejected') : t('refund.msg_refunded'));
  const until = o.refundUntil && new Date(o.refundUntil).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' });

  return (
    <div className="w-full space-y-2 rounded-lg border border-earth/15 bg-white/70 p-3 text-xs">
      {r && (
        <>
          <p className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-0.5 font-medium ${badgeClass(tone[r.status])}`}>{t(`refund.st_${r.status}`)}</span> <span className="text-ink/70">{msg}</span></p>
          {r.reason && <p className="text-ink/70">{t('refund.reasonWas')}: {t(`refund.reason_${r.reason}`)}{r.details ? `. ${r.details}` : ''}</p>}
          {r.note && <p className="text-ink/70">{r.note}</p>}
          {r.reference && <p className="text-ink/70">{t('refund.reference')}: {r.reference}</p>}
        </>
      )}
      {canAsk && !open && (
        <p className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-outline px-3 py-1.5" onClick={() => setOpen(true)}>{t('refund.request')}</button>
          <span className="text-ink/60">{t('refund.until', { date: until })} · <Link to="/refund-policy" className="underline">{t('refund.policyLink')}</Link></span>
        </p>
      )}
      {canAsk && open && (
        <form onSubmit={send} className="space-y-2">
          <label className="block font-medium" htmlFor={`rr-${o.id}`}>{t('refund.reasonLabel')}
            <select id={`rr-${o.id}`} className="input mt-1" value={reason} onChange={(e) => setReason(e.target.value)}><option value="">-</option>{REASONS.map((k) => <option key={k} value={k}>{t(`refund.reason_${k}`)}</option>)}</select>
          </label>
          <label className="block font-medium" htmlFor={`rd-${o.id}`}>{t('refund.detailsLabel')}
            <textarea id={`rd-${o.id}`} rows="2" maxLength={500} className="input mt-1" value={details} onChange={(e) => setDetails(e.target.value)} />
          </label>
          <div className="flex gap-2"><button className="btn-primary px-3 py-1.5" disabled={busy}>{busy ? t('refund.sending') : t('refund.submit')}</button><button type="button" className="btn-outline px-3 py-1.5" onClick={() => setOpen(false)}>{t('market.cancelEdit')}</button></div>
          <p className="text-ink/60"><Link to="/refund-policy" className="underline">{t('refund.policyLink')}</Link></p>
        </form>
      )}
      {seller && r?.status === 'requested' && (
        <p className="flex gap-2"><button type="button" className="btn-primary px-3 py-1.5" disabled={busy} onClick={() => decide('approve')}>{t('refund.approve')}</button><button type="button" className="btn-outline px-3 py-1.5" disabled={busy} onClick={() => decide('reject')}>{t('refund.reject')}</button></p>
      )}
      {seller && o.paymentStatus === 'refund_due' && o.paymentMethod === 'cod' && <p><button type="button" className="btn-primary px-3 py-1.5" disabled={busy} onClick={sent}>{t('refund.markSent')}</button></p>}
      {err && <p role="alert" className="text-red-700">{err}</p>}
    </div>
  );
}
