import test from 'node:test';
import assert from 'node:assert/strict';
import { irrigationAdvice, shapeForecast, buildForecastUrl, getForecast, clearWeatherCache } from '../../services/weatherService.js';

const day = (o) => ({ rainMm: 0, rainChance: 0, et0Mm: 3, ...o });

test('hold irrigation when rain is likely in the next 2 days', () => {
  assert.equal(irrigationAdvice([day({ rainChance: 70 }), day({}), day({})]).level, 'hold');
  assert.equal(irrigationAdvice([day({ rainMm: 3 }), day({ rainMm: 3 }), day({})]).level, 'hold');
});
test('irrigation likely when dry and high evapotranspiration', () => {
  assert.equal(irrigationAdvice([day({ et0Mm: 6 }), day({ et0Mm: 6 }), day({ et0Mm: 5 })]).level, 'likely');
});
test('normal otherwise; unknown with no data; rain on day 3 alone does not trigger hold', () => {
  assert.equal(irrigationAdvice([day({}), day({}), day({ rainMm: 20, rainChance: 90 })]).level, 'normal');
  assert.equal(irrigationAdvice([]).level, 'unknown');
});
test('forecast is reshaped from Open-Meteo arrays', () => {
  const raw = { timezone: 'Asia/Kolkata', current: { temperature_2m: 30, weather_code: 1 },
    daily: { time: ['2026-10-14'], weather_code: [61], temperature_2m_max: [33], temperature_2m_min: [22], precipitation_sum: [4], precipitation_probability_max: [55], et0_fao_evapotranspiration: [4.2] } };
  const f = shapeForecast(raw, 27.18, 78.02);
  assert.equal(f.daily[0].maxC, 33); assert.equal(f.daily[0].rainChance, 55); assert.equal(f.current.tempC, 30);
});
test('url carries coordinates; second identical request is served from cache', async () => {
  assert.match(buildForecastUrl(27.18, 78.02), /latitude=27\.18&longitude=78\.02/);
  clearWeatherCache();
  let calls = 0; const real = globalThis.fetch;
  globalThis.fetch = async () => { calls++; return { ok: true, json: async () => ({ timezone: 'x', current: {}, daily: { time: [] } }) }; };
  try { await getForecast(27.1801, 78.0199); await getForecast(27.18, 78.02); } finally { globalThis.fetch = real; }
  assert.equal(calls, 1);
});
test('network failure becomes a 502', async () => {
  clearWeatherCache(); const real = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('offline'); };
  try { await assert.rejects(getForecast(10, 10), (e) => e.status === 502); } finally { globalThis.fetch = real; }
});

import { placeFromNominatim, placeFromBigData, placeLabel, reversePlace } from '../../services/weatherService.js';

test('place label: city and district with the same name are shown once, with the state', () => {
  assert.equal(placeLabel({ name: 'Ghaziabad', district: 'Ghaziabad', state: 'Uttar Pradesh' }), 'Ghaziabad, Uttar Pradesh');
  assert.equal(placeLabel({ name: 'Modinagar', district: 'Ghaziabad District', state: 'Uttar Pradesh' }), 'Modinagar, Ghaziabad, Uttar Pradesh');
  assert.equal(placeLabel({ name: '', district: null, state: 'Punjab' }), 'Punjab');
});
test('Nominatim address becomes name, district, state (city, town or village)', () => {
  const city = placeFromNominatim({ city: 'Ghaziabad', state_district: 'Ghaziabad', state: 'Uttar Pradesh', country: 'India' });
  assert.equal(city.label, 'Ghaziabad, Uttar Pradesh'); assert.equal(city.district, 'Ghaziabad'); assert.equal(city.state, 'Uttar Pradesh');
  const village = placeFromNominatim({ village: 'Sikri', state_district: 'Meerut', state: 'Uttar Pradesh', country: 'India' });
  assert.equal(village.label, 'Sikri, Meerut, Uttar Pradesh');
  const abroad = placeFromNominatim({ town: 'Ely', county: 'Cambridgeshire', state: 'England', country: 'United Kingdom' });
  assert.equal(abroad.label, 'Ely, Cambridgeshire, England');
  assert.equal(placeFromNominatim({}), null);
});
test('BigDataCloud backup response is understood', () => {
  const p = placeFromBigData({ city: 'Ghaziabad', principalSubdivision: 'Uttar Pradesh', countryName: 'India', localityInfo: { administrative: [{ name: 'India', adminLevel: 2 }, { name: 'Uttar Pradesh', adminLevel: 4 }, { name: 'Ghaziabad District', description: 'district in Uttar Pradesh', adminLevel: 5 }] } });
  assert.equal(p.label, 'Ghaziabad, Uttar Pradesh'); assert.equal(p.district, 'Ghaziabad');
});
test('reverse geocoding: uses the live answer, caches by position, falls back to the backup, and fails clearly', async () => {
  clearWeatherCache(); const real = globalThis.fetch; const urls = [];
  globalThis.fetch = async (u) => { urls.push(String(u)); return { ok: true, json: async () => ({ address: { city: 'Ghaziabad', state_district: 'Ghaziabad', state: 'Uttar Pradesh' } }) }; };
  try {
    const a = await reversePlace(28.6692, 77.4538); await reversePlace(28.6692, 77.4538);
    assert.equal(a.label, 'Ghaziabad, Uttar Pradesh'); assert.equal(urls.length, 1); assert.match(urls[0], /lat=28\.669&lon=77\.454/);
    clearWeatherCache(); let n = 0;
    globalThis.fetch = async (u) => { n++; if (String(u).includes('nominatim')) throw new Error('blocked'); return { ok: true, json: async () => ({ city: 'Noida', principalSubdivision: 'Uttar Pradesh', localityInfo: { administrative: [] } }) }; };
    assert.equal((await reversePlace(28.5355, 77.391)).label, 'Noida, Uttar Pradesh'); assert.equal(n, 2);
    clearWeatherCache(); globalThis.fetch = async () => { throw new Error('offline'); };
    await assert.rejects(reversePlace(10, 10), (e) => e.status === 502);
  } finally { globalThis.fetch = real; }
});
