import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nProvider.jsx';

// Item counts per section; the wording lives in i18n (refund.sN_t, refund.sN_M) in English and Hindi.
const SECTIONS = [[1, 2], [2, 3], [3, 3], [4, 2], [5, 3], [6, 1], [7, 2], [8, 1]];

export default function RefundPolicyPage() {
  const { t } = useI18n();
  return (
    <div className="page-container py-10">
      <h1 className="text-3xl font-bold">{t('refund.pageTitle')}</h1>
      <p className="mt-2 max-w-3xl text-ink/70">{t('refund.intro')}</p>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {SECTIONS.map(([n, count]) => (
          <section key={n} className="card">
            <h2 className="text-lg font-semibold">{t(`refund.s${n}_t`)}</h2>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-ink/80">
              {Array.from({ length: count }, (_, i) => <li key={i}>{t(`refund.s${n}_${i + 1}`)}</li>)}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-6 text-sm"><Link to="/my-orders" className="font-semibold text-forest underline">{t('market.myOrders')}</Link></p>
    </div>
  );
}
