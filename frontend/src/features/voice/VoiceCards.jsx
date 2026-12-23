import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';

const rupee = (n) => (Number.isFinite(n) ? `₹${Number(n).toLocaleString('en-IN')}` : '–');
const cropName = (t, id) => { const k = `recommend.crop_${String(id).replace(/-/g, '_')}`; const v = t(k); return v === k ? String(id).replace(/-/g, ' ') : v; };
const Shell = ({ title, children, link, t }) => (
  <div className="mt-2 rounded-xl border border-earth/15 bg-white p-3 text-sm shadow-sm">
    <p className="mb-1.5 font-semibold text-forest-dark">{title}</p>
    {children}
    {link && <Link to={link} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline">{t('voice.openPage')} <ArrowRight className="h-3 w-3" aria-hidden="true" /></Link>}
  </div>
);

function Body({ card, t }) {
  switch (card.type) {
    case 'weather': return (
      <Shell t={t} link={card.link} title={t('voice.weatherTitle', { place: card.place || '' })}>
        <p>{t('voice.nowTemp', { temp: Math.round(card.current?.tempC ?? 0), humidity: card.current?.humidity ?? '–' })}</p>
        <ul className="mt-1 space-y-0.5 text-ink/80">{card.days.map((d) => <li key={d.date}>{d.date}: {Math.round(d.minC)}–{Math.round(d.maxC)}°C, {t('voice.rainChance', { n: d.rainChance ?? 0 })}</li>)}</ul>
        {card.irrigation && ['hold', 'likely', 'normal'].includes(card.irrigation) && <p className="mt-1 text-xs text-forest">{t(`voice.irrigation_${card.irrigation}`)}</p>}
      </Shell>);
    case 'mandi': return (
      <Shell t={t} link={card.link} title={t('voice.mandiTitle', { crop: cropName(t, card.crop), state: card.state })}>
        {card.rows.length === 0 ? <p className="text-ink/70">{t('voice.noPrices', { state: card.state })}</p> : (
          <>
            <ul className="space-y-0.5">{card.rows.map((r, i) => <li key={`${r.market}${i}`}><b>{r.market}</b> ({r.district}): {rupee(r.modal)} <span className="text-ink/60">({rupee(r.min)}–{rupee(r.max)})</span></li>)}</ul>
            <p className="mt-1 text-xs text-ink/60">{t('voice.perQuintal')} · {card.latestDate} · {card.source}</p>
          </>)}
      </Shell>);
    case 'recommend': return (
      <Shell t={t} link={card.link} title={t('voice.recommendTitle')}>
        {card.crops.length === 0 ? <p className="text-ink/70">{t('voice.noCrops')}</p> : <ul className="space-y-0.5">{card.crops.map((c) => <li key={c.id}>{cropName(t, c.id)} <span className="text-ink/60">({t('voice.days', { a: c.days[0], b: c.days[1] })})</span></li>)}</ul>}
        {card.assumedWater && <p className="mt-1 text-xs text-ink/60">{t('voice.assumedWater')}</p>}
        <p className="mt-1 text-xs text-ink/60">{t('voice.generalGuide')}</p>
      </Shell>);
    case 'disease': return (
      <Shell t={t} link={card.link} title={t('voice.diseaseTitle')}>
        <p className="text-ink/85">{card.summary}</p>
        {card.causes.length > 0 && <p className="mt-1"><b>{t('voice.causes')}:</b> {card.causes.join(', ')}</p>}
        {card.steps.length > 0 && <ul className="mt-1 list-disc space-y-0.5 pl-4">{card.steps.map((s) => <li key={s}>{s}</li>)}</ul>}
        <p className="mt-1 text-xs text-ink/60">{t('voice.notConfirmed')}</p>
      </Shell>);
    case 'products': return (
      <Shell t={t} link={card.link} title={t('voice.productsTitle')}>
        {card.items.length === 0 ? <p className="text-ink/70">{t('voice.noItems')}</p> : <ul className="space-y-0.5">{card.items.map((p) => <li key={p.id}><Link to={`/marketplace/${p.id}`} className="font-medium text-forest hover:underline">{p.name}</Link> — {rupee(p.price)}/{p.unit}{p.district ? `, ${p.district}` : ''}</li>)}</ul>}
      </Shell>);
    case 'rentals': return (
      <Shell t={t} link={card.link} title={t('voice.rentalsTitle')}>
        {card.items.length === 0 ? <p className="text-ink/70">{t('voice.noItems')}</p> : <ul className="space-y-0.5">{card.items.map((r) => <li key={r.id}><b>{r.name}</b>, {r.district}: {r.hourly ? `${rupee(r.hourly)}${t('voice.perHour')}` : ''}{r.hourly && r.daily ? ' · ' : ''}{r.daily ? `${rupee(r.daily)}${t('voice.perDay')}` : ''}</li>)}</ul>}
        <p className="mt-1 text-xs text-ink/60">{t('voice.bookOnPage')}</p>
      </Shell>);
    case 'link': return <Shell t={t} link={card.link} title={card.kind === 'fertilizer' ? t('voice.fertilizerTitle') : t('voice.navigateTitle')}>{card.kind === 'fertilizer' && <p className="text-ink/80">{t('voice.fertilizerHint')}</p>}</Shell>;
    default: return null;
  }
}

export default function VoiceCard({ result }) {
  const { t } = useI18n();
  if (!result) return null;
  if (result.needs) return <p className="mt-2 rounded-lg bg-gold-light p-2 text-xs text-forest-dark">{result.message}{result.link && <> <Link to={result.link} className="font-semibold underline">{t('voice.openPage')}</Link></>}</p>;
  return result.card ? <Body card={result.card} t={t} /> : null;
}
