import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileCheck2, FileText } from 'lucide-react';
import api, { errorMessage } from '../../services/api.js';
import { useToast } from '../../components/common/Toast.jsx';
import { Badge, ErrorBox, Loading, PageTitle, fmtDate } from '../../components/common/ui.jsx';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const MAX = 3 * 1024 * 1024;
const OK_TYPES = /^(image\/(jpeg|png|webp)|application\/pdf)$/;

// Opens a private document. The request needs the login token, so the file is fetched first and shown from a temporary local address.
export async function openDocument(id) {
  const win = window.open('', '_blank');   // opened first so the browser does not treat it as a blocked pop-up
  try {
    const r = await api.get(`/kyc/documents/${id}`, { responseType: 'blob' });
    const url = URL.createObjectURL(r.data);
    if (win) { win.opener = null; win.location.href = url; } else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  } catch (e) { win?.close(); throw e; }
}

const slotFor = (role) => (role === 'vendor' ? ['identity', 'shopProof', 'licence'] : ['identity', 'farmProof', 'licence']);

// Opened right after signup for farmers and vendors (and from the sidebar later): upload the documents, then wait for the admin.
export default function VerificationPage() {
  const { t, lang } = useI18n(); const { notify } = useToast(); const { user, setUser } = useAuth();
  const [info, setInfo] = useState(null); const [files, setFiles] = useState({}); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get('/kyc').then((r) => setInfo(r.data.data)).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);

  const choose = (type, file) => {
    setError('');
    if (file && !OK_TYPES.test(file.type)) return setError(t('kyc.errType'));
    if (file && file.size > MAX) return setError(t('kyc.errSize'));
    setFiles((f) => ({ ...f, [type]: file || undefined }));
  };
  if (!info) return error ? <div className="page-container py-10"><ErrorBox>{error}</ErrorBox></div> : <div className="page-container py-10"><Loading /></div>;

  const have = (type) => info.documents.find((d) => d.type === type);
  const missing = info.required.filter((type) => !files[type] && !have(type));
  const chosen = Object.keys(files).filter((k) => files[k]);
  const submit = async (e) => {
    e.preventDefault(); setError('');
    const body = new FormData(); chosen.forEach((k) => body.append(k, files[k]));
    setBusy(true);
    try {
      const r = await api.post('/kyc/documents', body);
      setInfo(r.data.data); setFiles({}); if (r.data.user) setUser(r.data.user);
      notify(t('kyc.submitted'));
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  const view = (d) => openDocument(d.id).catch((err) => setError(errorMessage(err)));
  const addPath = user?.role === 'vendor' ? '/seller/products/new' : '/sell-produce';

  return (
    <div className="page-container max-w-3xl py-10">
      <PageTitle>{t('kyc.title')}</PageTitle>
      <p className="text-ink/70">{t('kyc.intro')}</p>

      <div role="status" className="card mt-5 space-y-2">
        <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{t('kyc.statusLabel')}:</span><Badge kind={info.status === 'not_submitted' ? 'pending' : info.status} label={t(`kyc.s_${info.status}`)} /></div>
        <p className="text-sm text-ink/80">{t(`kyc.banner_${info.status}`)}{info.status === 'rejected' && info.note ? ` ${t('market.rejectedWhy')}: ${info.note}` : ''}</p>
        {info.status === 'verified' && <Link to={addPath} className="btn-primary inline-block">{t('kyc.addProducts')}</Link>}
      </div>

      <form onSubmit={submit} noValidate className="card mt-5 space-y-5">
        <h2 className="text-lg font-semibold">{t('kyc.docsTitle')}</h2>
        <p className="rounded-lg bg-leaf-light p-3 text-xs text-ink/80">{t('kyc.privacy')}</p>
        {slotFor(user?.role).filter((type) => info.allowed.includes(type)).map((type) => {
          const d = have(type); const required = info.required.includes(type);
          return (
            <div key={type} className="rounded-xl border border-earth/20 p-4">
              <label htmlFor={`doc-${type}`} className="font-semibold">{t(`kyc.doc_${type}`)} <span className="text-xs font-normal text-ink/60">({t(required ? 'kyc.required' : 'kyc.optional')})</span></label>
              <p className="mt-0.5 text-xs text-ink/60">{t(`kyc.doc_${type}_help`)}</p>
              {d && (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <FileCheck2 className="h-4 w-4 text-forest" aria-hidden="true" /> {t('kyc.onFile', { date: fmtDate(d.uploadedAt, lang) })}
                  <button type="button" className="font-semibold text-forest underline" onClick={() => view(d)}>{t('kyc.view')}</button>
                </p>
              )}
              <input id={`doc-${type}`} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="mt-2 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-leaf-light file:px-3 file:py-2 file:font-medium file:text-forest"
                onChange={(e) => choose(type, e.target.files[0])} />
              {files[type] && <p className="mt-1 flex items-center gap-1 text-xs text-ink/70"><FileText className="h-3.5 w-3.5" aria-hidden="true" /> {files[type].name} {d ? `(${t('kyc.willReplace')})` : ''}</p>}
            </div>
          );
        })}
        <p className="text-xs text-ink/60">{t('kyc.fileHelp')}</p>
        {info.status === 'verified' && <p className="rounded-lg bg-gold-light/60 p-3 text-xs text-ink/80">{t('kyc.reuploadWarn')}</p>}
        <ErrorBox>{error}</ErrorBox>
        <button className="btn-primary" disabled={busy || chosen.length === 0 || missing.length > 0}>{busy ? t('market.saving') : t(info.status === 'not_submitted' ? 'kyc.submit' : 'kyc.resubmit')}</button>
        {missing.length > 0 && <p className="text-xs text-red-700">{t('kyc.missing', { list: missing.map((m) => t(`kyc.doc_${m}`)).join(', ') })}</p>}
      </form>
    </div>
  );
}
