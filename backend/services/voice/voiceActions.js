// Runs a parsed voice command against the app's EXISTING services and controllers. Nothing here is new business logic:
// weather = services/weatherService, mandi = services/mandiService, crop shortlist = services/recommendService,
// disease = services/basicGuidance (free, no AI call), products = controllers/productController.listProducts,
// rentals = controllers/rentalController.listPublic. Every action only READS. Booking, buying and paying always
// happen on the normal pages, where the farmer taps to confirm.
import { ApiError } from '../../utils/ApiError.js';

// Calls an Express handler directly and returns the JSON it would have sent, so the voice layer reuses the same
// filters and privacy rules (blocked sellers hidden, street addresses never shown) as the website.
export function runHandler(handler, { query = {}, user } = {}) {
  return new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, set() { return this; }, json(body) { resolve({ status: this.statusCode, body }); return this; } };
    try { handler({ query, body: {}, params: {}, headers: {}, user }, res, reject); } catch (e) { reject(e); }
  });
}

export async function defaultDeps() {
  const [weather, mandi, recommend, guidance, products, rentals, farm] = await Promise.all([
    import('../weatherService.js'), import('../mandiService.js'), import('../recommendService.js'), import('../basicGuidance.js'),
    import('../../controllers/productController.js'), import('../../controllers/rentalController.js'), import('../../models/Farm.js'),
  ]);
  return {
    getForecast: weather.getForecast, searchPlaces: weather.searchPlaces,
    getPrices: mandi.getPrices, matchState: mandi.matchState,
    recommend: recommend.recommend,
    basicGuidance: guidance.basicGuidance,
    listProducts: products.listProducts, listRentals: rentals.listPublic,
    firstFarm: (userId) => farm.Farm.findOne({ owner: userId }).sort({ createdAt: 1 }).select('name latitude longitude soilType irrigationMethod').lean(),
  };
}

const istMonth = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600 * 1000).getUTCMonth() + 1;
const IRRIGATION_TO_WATER = { rainfed: 'low', sprinkler: 'medium', drip: 'medium', canal: 'high', tubewell: 'high' };
const say = (hi, en, language) => (language === 'hi' ? hi : en);

async function weatherAction(p, user, d) {
  const { language } = p;
  let lat; let lon; let place;
  const farm = await d.firstFarm?.(user._id);
  if (farm && Number.isFinite(farm.latitude) && Number.isFinite(farm.longitude)) { lat = farm.latitude; lon = farm.longitude; place = farm.name; }
  else if (user.district) {
    const found = await d.searchPlaces(user.district);
    const hit = found.find((x) => !user.state || String(x.state || '').toLowerCase() === String(user.state).toLowerCase()) || found[0];
    if (hit) { lat = hit.latitude; lon = hit.longitude; place = [hit.name, hit.state].filter(Boolean).join(', '); }
  }
  if (lat === undefined) return { needs: ['location'], message: say('मौसम बताने के लिए अपना जिला प्रोफ़ाइल में या खेत की लोकेशन "मेरा खेत" में जोड़िए।', 'To show the weather, add your district in Profile or your farm location in My Farm.', language), link: '/profile' };
  const f = await d.getForecast(lat, lon);
  return { card: { type: 'weather', place, current: f.current, days: f.daily.slice(0, 3), irrigation: f.irrigation?.level, source: f.source, link: '/weather' } };
}

async function mandiAction(p, user, d) {
  const { language, entities: e } = p;
  const state = e.state || d.matchState(user.state);
  if (!state) return { needs: ['state'], message: say('किस राज्य की मंडी का भाव चाहिए? प्रोफ़ाइल में अपना राज्य जोड़ें या राज्य का नाम बोलिए।', 'Which state\'s mandi prices do you want? Add your state in Profile or say the state name.', language), link: '/mandi' };
  if (!e.crop) return { needs: ['crop'], message: say('किस फसल का भाव चाहिए? जैसे गेहूं, धान, आलू।', 'Which crop price do you want? For example wheat, rice or potato.', language), link: '/mandi' };
  const data = await d.getPrices({ state });
  const wanted = e.crop.market;
  const matches = data.records.filter((r) => wanted.some((w) => String(r.commodity || '').toLowerCase().includes(w)));
  const mine = String(user.district || '').toLowerCase();
  const rows = [...matches].sort((a, b) => Number(String(b.district || '').toLowerCase() === mine) - Number(String(a.district || '').toLowerCase() === mine)).slice(0, 5)
    .map((r) => ({ market: r.market, district: r.district, commodity: r.commodity, variety: r.variety, min: r.min, max: r.max, modal: r.modal, date: r.date }));
  return { card: { type: 'mandi', crop: e.crop.id, state: data.state, unit: data.unit, latestDate: data.latestDate, source: data.source, rows, link: '/mandi' } };
}

async function recommendAction(p, user, d) {
  const { language, entities: e } = p;
  const farm = await d.firstFarm?.(user._id);
  let water = e.water; let assumed = false;
  if (!water && farm?.irrigationMethod && IRRIGATION_TO_WATER[farm.irrigationMethod]) { water = IRRIGATION_TO_WATER[farm.irrigationMethod]; assumed = true; }
  if (!water) return { needs: ['water'], message: say('सिंचाई के लिए पानी कितना है: कम, मध्यम या ज्यादा?', 'How much water do you have for irrigation: low, medium or high?', language), link: '/recommend' };
  const soil = e.soil || (farm?.soilType && farm.soilType !== 'other' ? farm.soilType : 'unknown');
  const when = e.season ? { season: e.season } : { month: e.month || istMonth() };
  const crops = d.recommend({ ...when, soil, water }).slice(0, 5).map((c) => ({ id: c.id, days: c.days, soilFit: c.soilFit, waterFit: c.waterFit, category: c.category }));
  return { card: { type: 'recommend', ...when, soil, water, assumedWater: assumed, crops, link: '/recommend' } };
}

function diseaseAction(p, user, d) {
  const g = d.basicGuidance({ crop: p.entities.crop?.id || '', symptoms: p.text, language: 'auto' });
  return { card: { type: 'disease', summary: g.summary, plant: g.plant, causes: (g.possibleCauses || []).map((c) => c.name), steps: (g.nextSteps || []).slice(0, 4), unclear: g.assessment === 'unclear', link: '/disease' } };
}

async function productAction(p, user, d) {
  const q = p.entities.crop ? p.entities.crop.id.replace('-', ' ') : undefined;
  const { body } = await runHandler(d.listProducts, { query: { category: p.entities.category || undefined, q }, user });
  const items = (body?.data?.products || []).slice(0, 5).map((x) => ({ id: x.id, name: x.name, price: x.price, unit: x.unit, category: x.category, district: x.district, stock: x.stock }));
  const qs = new URLSearchParams({ ...(p.entities.category && { category: p.entities.category }), ...(q && { q }) }).toString();
  return { card: { type: 'products', items, total: body?.data?.total ?? items.length, link: `/marketplace${qs ? `?${qs}` : ''}` } };
}

async function rentalAction(p, user, d) {
  const query = { type: p.entities.equipment || undefined, state: user.state || undefined, district: user.district || undefined };
  let { body } = await runHandler(d.listRentals, { query, user });
  // Nothing in the farmer's own district: widen to everything of that type so the list is not empty by accident.
  if (!(body?.data || []).length && (query.district || query.state)) ({ body } = await runHandler(d.listRentals, { query: { type: query.type }, user }));
  const items = (body?.data || []).slice(0, 5).map((r) => ({ id: r.id, name: r.name, type: r.type, hourly: r.hourly, daily: r.daily, deposit: r.deposit, district: r.district, state: r.state, near: r.near }));
  return { card: { type: 'rentals', items, link: '/rentals' } };
}

const fertilizerAction = (p) => ({ card: { type: 'link', kind: 'fertilizer', crop: p.entities.crop?.id || null, link: '/calculators/fertilizer-calculator' } });
const navigateAction = (p) => ({ navigate: p.entities.page, card: { type: 'link', kind: 'navigate', link: p.entities.page } });

const HANDLERS = { weather: weatherAction, mandi: mandiAction, recommend: recommendAction, disease: diseaseAction, product: productAction, rental: rentalAction, fertilizer: fertilizerAction, navigate: navigateAction };

/** Returns { intent, ok, card?, needs?, message?, navigate? } (with navigateOnly: only navigate commands do anything). Service errors keep their own status and message. */
export async function runCommand(parsed, user, deps, { navigateOnly = false } = {}) {
  const handler = HANDLERS[parsed.intent];
  if (!handler) return { intent: 'none', ok: true };
  // The screen no longer shows result cards, so the browser asks only for page-opening commands; no data is fetched for the rest.
  if (navigateOnly && parsed.intent !== 'navigate') return { intent: parsed.intent, ok: true };
  const d = deps || await defaultDeps();
  try {
    const out = await handler(parsed, user, d);
    return { intent: parsed.intent, ok: !out.needs, ...out };
  } catch (e) {
    if (e instanceof ApiError || e?.status) throw e;
    throw new ApiError(502, 'Could not fetch that right now. Try again in a moment');
  }
}
