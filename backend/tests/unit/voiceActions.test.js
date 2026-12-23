import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../../utils/ApiError.js';
import { parseCommand } from '../../services/voice/voiceCommands.js';
import { runCommand, runHandler } from '../../services/voice/voiceActions.js';
import { recommend } from '../../services/recommendService.js';
import { basicGuidance } from '../../services/basicGuidance.js';
import { matchState } from '../../services/mandiService.js';

// Real recommend / basicGuidance / matchState; only the network and database pieces are replaced.
const forecast = { source: 'Open-Meteo', current: { tempC: 24, humidity: 60, rainMm: 0, windKmh: 8 }, irrigation: { level: 'normal' },
  daily: [1, 2, 3, 4, 5].map((n) => ({ date: `2026-11-0${n}`, maxC: 30, minC: 15, rainChance: n * 10, rainMm: 0 })) };
const records = [
  { state: 'Uttar Pradesh', district: 'Agra', market: 'Agra', commodity: 'Wheat', variety: 'Dara', min: 2300, max: 2500, modal: 2400, date: '2026-11-01' },
  { state: 'Uttar Pradesh', district: 'Meerut', market: 'Meerut', commodity: 'Wheat', variety: 'Other', min: 2350, max: 2550, modal: 2450, date: '2026-11-01' },
  { state: 'Uttar Pradesh', district: 'Meerut', market: 'Meerut', commodity: 'Potato', variety: 'Desi', min: 900, max: 1100, modal: 1000, date: '2026-11-01' },
];
const calls = [];
const deps = (over = {}) => ({
  getForecast: async (lat, lon) => { calls.push(['forecast', lat, lon]); return forecast; },
  searchPlaces: async (q) => { calls.push(['places', q]); return [{ name: 'Meerut', state: 'Punjab', latitude: 1, longitude: 1 }, { name: 'Meerut', state: 'Uttar Pradesh', latitude: 29, longitude: 77.7 }]; },
  getPrices: async ({ state }) => { calls.push(['prices', state]); return { state, records, unit: 'Rs per quintal (100 kg)', latestDate: '2026-11-01', source: 'Agmarknet' }; },
  matchState, recommend, basicGuidance,
  listProducts: (req, res) => res.json({ success: true, data: { total: 1, products: [{ id: 'p1', name: 'Wheat seed', price: 50, unit: 'kg', category: 'seeds', district: 'Agra', stock: 4, sellerId: 'secret-seller', licenceNumber: 'L1' }] } }),
  listRentals: (req, res) => { calls.push(['rentals', req.query]); res.json({ success: true, data: req.query.district ? [] : [{ id: 'r1', name: 'Mahindra 575', type: 'tractor', hourly: 400, daily: 2500, deposit: 1000, district: 'Agra', state: 'Uttar Pradesh', address: 'SHOULD NOT LEAK' }] }); },
  firstFarm: async () => null,
  ...over,
});
const farmer = { _id: 'u1', district: 'Meerut', state: 'Uttar Pradesh', language: 'hi' };
const run = (text, user = farmer, d = deps()) => runCommand(parseCommand(text), user, d);

test('weather: uses the farm location when there is one, otherwise geocodes the profile district in the right state', async () => {
  calls.length = 0;
  const a = await run('mausam kaisa hai', farmer, deps({ firstFarm: async () => ({ name: 'North field', latitude: 28.1, longitude: 77.2 }) }));
  assert.deepEqual(calls[0], ['forecast', 28.1, 77.2]); assert.equal(a.card.place, 'North field');
  calls.length = 0;
  const b = await run('मौसम बताओ');
  assert.deepEqual(calls.at(-1), ['forecast', 29, 77.7]);       // Meerut in Uttar Pradesh, not the Punjab namesake
  assert.equal(b.card.type, 'weather'); assert.equal(b.card.days.length, 3); assert.equal(b.card.irrigation, 'normal');
});

test('weather: no location known -> asks for it instead of guessing', async () => {
  const r = await run('mausam', { _id: 'u2' });
  assert.equal(r.ok, false); assert.deepEqual(r.needs, ['location']); assert.match(r.message, /district|जिला/);
});

test('mandi: filters to the crop, shows the farmer\'s own district first, max 5 rows', async () => {
  const r = await run('गेहूं का भाव');
  assert.equal(r.card.type, 'mandi'); assert.equal(r.card.rows.length, 2);
  assert.equal(r.card.rows[0].district, 'Meerut'); assert.ok(r.card.rows.every((x) => x.commodity === 'Wheat'));
  assert.equal(r.card.unit, 'Rs per quintal (100 kg)');
  assert.equal((await run('wheat price in Punjab')).card.state, 'Punjab');           // spoken state wins over profile state
});

test('mandi: missing crop or state is asked, never guessed; service errors keep their message', async () => {
  assert.deepEqual((await run('mandi bhav batao')).needs, ['crop']);
  assert.deepEqual((await run('wheat price', { _id: 'u3' })).needs, ['state']);
  const down = deps({ getPrices: async () => { throw new ApiError(503, 'Live mandi prices are not set up yet'); } });
  const e = await run('gehun ka bhav', farmer, down).catch((x) => x);
  assert.equal(e.status, 503); assert.match(e.message, /not set up/);
});

test('recommend: uses what was said, then the farm record, and asks for water when it has neither', async () => {
  const spoken = await run('rabi me kya ugaun domat mitti paani kam hai');
  assert.equal(spoken.card.season, 'rabi'); assert.equal(spoken.card.soil, 'loamy'); assert.equal(spoken.card.water, 'low');
  const want = recommend({ season: 'rabi', soil: 'loamy', water: 'low' }).slice(0, 5).map((c) => c.id);
  assert.deepEqual(spoken.card.crops.map((c) => c.id), want);                         // identical to the Recommend page's engine
  const fromFarm = await run('kaun si fasal lagayen', farmer, deps({ firstFarm: async () => ({ irrigationMethod: 'tubewell', soilType: 'alluvial' }) }));
  assert.equal(fromFarm.card.water, 'high'); assert.equal(fromFarm.card.assumedWater, true); assert.equal(fromFarm.card.soil, 'alluvial');
  const ask = await run('kaun si fasal lagayen');
  assert.equal(ask.ok, false); assert.deepEqual(ask.needs, ['water']);
});

test('disease: free built-in guidance, never an AI call, with a link to Crop Doctor for photos', async () => {
  const r = await run('mere gehun ke patte peele ho rahe hain');
  assert.equal(r.card.type, 'disease'); assert.ok(r.card.causes.length >= 1); assert.ok(r.card.steps.length >= 1); assert.equal(r.card.link, '/disease');
  const hi = await run('टमाटर के पत्तों पर धब्बे हैं');
  assert.ok(hi.card.causes.length >= 1);
});

test('products and rentals: reuse the site\'s own handlers and expose only public fields', async () => {
  const p = await run('beej kharidna hai');
  assert.equal(p.card.type, 'products'); assert.equal(p.card.items[0].name, 'Wheat seed');
  assert.ok(!JSON.stringify(p).includes('secret-seller') && !JSON.stringify(p).includes('L1'));
  assert.match(p.card.link, /^\/marketplace\?category=seeds/);
  calls.length = 0;
  const r = await run('tractor kiraye pe chahiye');
  assert.equal(r.card.type, 'rentals'); assert.equal(r.card.items[0].name, 'Mahindra 575');
  assert.ok(!JSON.stringify(r).includes('SHOULD NOT LEAK'));
  assert.equal(calls.filter((c) => c[0] === 'rentals').length, 2);                    // own district empty -> widened once
  assert.equal(calls[0][1].type, 'tractor'); assert.equal(calls[0][1].district, 'Meerut');
});

test('navigate and fertilizer return a page link; unknown intent does nothing', async () => {
  assert.equal((await run('weather page kholo')).navigate, '/weather');
  assert.equal((await run('urea kitna dalun')).card.link, '/calculators/fertilizer-calculator');
  assert.deepEqual(await run('hello there'), { intent: 'none', ok: true });
});

test('runHandler passes asyncHandler errors back and never touches the network', async () => {
  const boom = (req, res, next) => next(new ApiError(404, 'nope'));
  assert.equal((await runHandler(boom).catch((e) => e)).status, 404);
  assert.deepEqual((await runHandler((req, res) => res.status(200).json({ a: 1 }))).body, { a: 1 });
});

test('unexpected failures become a generic 502 and do not leak internals', async () => {
  const bad = deps({ getForecast: async () => { throw new Error('ECONNRESET 10.0.0.5'); } });
  const e = await run('mausam', farmer, bad).catch((x) => x);
  assert.equal(e.status, 502); assert.ok(!/10\.0\.0\.5|ECONNRESET/.test(e.message));
});

test('navigateOnly: data commands are skipped without touching any service, page commands still work', async () => {
  const boom = new Proxy({}, { get() { throw new Error('a service was touched'); } });
  for (const text of ['गेहूं का भाव', 'mausam kaisa hai', 'beej kharidna hai', 'tractor kiraye pe chahiye']) {
    const r = await runCommand(parseCommand(text), farmer, boom, { navigateOnly: true });
    assert.equal(r.ok, true); assert.equal(r.card, undefined); assert.equal(r.navigate, undefined);
  }
  assert.equal((await runCommand(parseCommand('weather page kholo'), farmer, deps(), { navigateOnly: true })).navigate, '/weather');
  assert.equal((await runCommand(parseCommand('hello'), farmer, boom, { navigateOnly: true })).intent, 'none');
});
