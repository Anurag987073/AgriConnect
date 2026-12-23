import { useState } from 'react';
import api, { errorMessage } from '../../services/api.js';
import { badgeClass } from '../market/format.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useApi } from './useApi.js';
import { openDocument } from '../verification/VerificationPage.jsx';

// The one place where farmers and vendors are verified. After approval the person's products go live without further review.
export default function AdminVerifications() {
  const { t } = useI18n();
  const [status, setStatus] = useState('pending'); const [version, setVersion] = useState(0); const [error, setError] = useState('');
  const { data, error: loadError } = useApi(`/admin/kyc?status=${status}`, version);
  const decide = async (u, decision) => {
    setError('');
    let note;
    if (decision === 'reject') { note = window.prompt(t('kyc.rejectPrompt')); if (!note) return; }
    try { await api.patch(`/admin/kyc/${u.id}/review`, { decision, note, submittedAt: u.submittedAt }); setVersion((v) => v + 1); } catch (e) { setError(errorMessage(e)); }
  };
  const view = (d) => openDocument(d.id).catch((e) => setError(errorMessage(e)));
  return (
    <div>
      <p className="mb-3 rounded-lg bg-leaf-light p-3 text-xs text-ink/80">{t('kyc.adminHelp')}</p>
      <div className="mb-4 flex flex-wrap gap-2">
        {['pending', 'verified', 'rejected'].map((s) => <button key={s} type="button" onClick={() => setStatus(s)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${status === s ? 'bg-forest text-white' : 'bg-leaf-light text-forest'}`}>{t(`kyc.s_${s}`)}</button>)}
      </div>
      {(error || loadError) && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error || loadError}</p>}
      {data && data.length === 0 && <p className="text-ink/70">{t('kyc.adminNone')}</p>}
      <ul className="space-y-3">
        {(data || []).map((u) => (
          <li key={u.id} className="card space-y-1 p-4 text-sm">
            <p className="font-semibold">{u.shopName || u.name} <span className="font-normal text-ink/60">| {u.name} | {t(u.role === 'vendor' ? 'auth.roleVendor' : 'auth.roleFarmer')} | {u.email}{u.phone ? ` | ${u.phone}` : ''}</span></p>
            <p className="text-ink/70">{[u.address, u.village, u.district, u.state].filter(Boolean).join(', ') || '-'}</p>
            {u.licenceNumber && <p><strong>{t('market.licence')}:</strong> {u.licenceNumber}</p>}
            <div className="flex flex-wrap gap-2 py-1">
              {u.documents.map((d) => <button key={d.id} type="button" className={`rounded-full px-3 py-1 text-xs font-medium ${badgeClass('info')}`} onClick={() => view(d)}>{t(`kyc.doc_${d.type}`)} ({d.mime === 'application/pdf' ? 'PDF' : 'image'})</button>)}
              {u.documents.length === 0 && <span className="text-xs text-ink/60">{t('kyc.noDocs')}</span>}
            </div>
            {u.note && <p className="text-red-700">{t('market.rejectedWhy')}: {u.note}</p>}
            <div className="flex gap-2 pt-1">
              {status !== 'verified' && <button type="button" className="btn-primary px-3 py-1.5" onClick={() => decide(u, 'approve')}>{t('kyc.approve')}</button>}
              {status !== 'rejected' && <button type="button" className="btn-outline px-3 py-1.5" onClick={() => decide(u, 'reject')}>{t(status === 'verified' ? 'kyc.revoke' : 'market.reject')}</button>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
