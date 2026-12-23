import { useState } from 'react';
import api, { errorMessage } from '../../services/api.js';
import { inr } from '../market/format.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useApi } from './useApi.js';

export default function AdminRefunds() {
  const { t } = useI18n();
  const [tab, setTab] = useState('requested'); const [version, setVersion] = useState(0); const [error, setError] = useState('');
  const { data, error: loadError } = useApi(`/admin/refunds?tab=${tab}`, version);
  const act = async (fn) => { setError(''); try { await fn(); setVersion((v) => v + 1); } catch (e) { setError(errorMessage(e)); } };
  const decide = (o, decision) => {
    let note;
    if (decision === 'reject') { note = window.prompt(t('refund.rejectPrompt')); if (!note) return; }
    act(() => api.patch(`/admin/orders/${o.id}/refund`, { decision, note }));
  };
  const sent = (o) => { const reference = window.prompt(t('refund.adminSentPrompt')); if (reference) act(() => api.post(`/admin/orders/${o.id}/refunded`, { reference })); };
  return (
    <div>
      <h1 className="mb-3 text-xl font-semibold">{t('refund.adminTitle')}</h1>
      <p className="mb-3 rounded-lg bg-gold-light/60 p-3 text-xs text-ink/80">{t('refund.adminHelp')}</p>
      <div className="mb-4 flex flex-wrap gap-2">
        {['requested', 'due', 'done'].map((k) => <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === k ? 'bg-forest text-white' : 'bg-white text-ink/70 ring-1 ring-earth/20'}`}>{t(`refund.tab_${k}`)}</button>)}
      </div>
      {(error || loadError) && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error || loadError}</p>}
      {data && data.length === 0 && <p className="text-ink/70">{t('refund.empty')}</p>}
      <ul className="space-y-3">
        {(data || []).map((o) => (
          <li key={o.id} className="card space-y-1 p-4 text-sm">
            <p className="font-semibold">#{String(o.id).slice(-6).toUpperCase()} <span className="font-normal text-ink/60">| {inr(o.total)} | {o.paymentMethod === 'cod' ? t('market.payCod') : t('market.payOnline')} | {t('market.seller')}: {o.seller}</span></p>
            <p className="text-ink/70">{t('refund.buyer')}: {o.buyer.name}{o.buyer.phone ? `, ${o.buyer.phone}` : ''}{o.razorpayPaymentId ? ` | Razorpay: ${o.razorpayPaymentId}` : ''}</p>
            {o.refund.reason && <p>{t('refund.reasonWas')}: {t(`refund.reason_${o.refund.reason}`)}{o.refund.details ? `. ${o.refund.details}` : ''}</p>}
            {o.refund.status !== 'none' && <p className="text-ink/70">{t(`refund.st_${o.refund.status}`)}{o.refund.note ? `: ${o.refund.note}` : ''}</p>}
            <div className="flex flex-wrap gap-2 pt-1">
              {tab === 'requested' && <button type="button" className="btn-primary px-3 py-1.5" onClick={() => decide(o, 'approve')}>{t('refund.adminApprove')}</button>}
              {tab === 'requested' && o.refund.status === 'requested' && <button type="button" className="btn-outline px-3 py-1.5" onClick={() => decide(o, 'reject')}>{t('refund.adminReject')}</button>}
              {tab === 'due' && <button type="button" className="btn-primary px-3 py-1.5" onClick={() => sent(o)}>{t('refund.adminSent')}</button>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
