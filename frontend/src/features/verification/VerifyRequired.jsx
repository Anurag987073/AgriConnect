import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';

// Shown instead of the "add product" form until an admin has verified the person's documents.
export default function VerifyRequired({ status, note, verifyPath }) {
  const { t } = useI18n();
  return (
    <div role="status" className="card mt-6 flex flex-col gap-3 border border-gold/40 bg-gold-light/50 sm:flex-row sm:items-center">
      <ShieldCheck className="h-8 w-8 shrink-0 text-forest" aria-hidden="true" />
      <div className="flex-1">
        <h2 className="text-lg font-semibold">{t(`kyc.gate_${status}_title`)}</h2>
        <p className="mt-1 text-sm text-ink/80">{t(`kyc.gate_${status}`)}{status === 'rejected' && note ? ` ${t('market.rejectedWhy')}: ${note}` : ''}</p>
      </div>
      <Link to={verifyPath} className="btn-primary text-center">{t(status === 'pending' ? 'kyc.viewStatus' : 'kyc.uploadNow')}</Link>
    </div>
  );
}
