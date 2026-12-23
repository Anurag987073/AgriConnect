import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, extract, norm, PAGES, MAX_TEXT } from '../../services/voice/voiceCommands.js';

const intent = (s) => parseCommand(s).intent;

test('Hindi (Devanagari), Hinglish and English map to the same intents', () => {
  const cases = [
    ['weather', ['आज मौसम कैसा है', 'kal barish hogi kya', "what's the weather today", 'mausam batao']],
    ['mandi', ['गेहूं का भाव क्या है', 'gehun ka bhav batao', 'wheat price in mandi', 'आलू का रेट बताओ']],
    ['recommend', ['कौन सी फसल लगाऊं', 'konsi fasal lagayen', 'which crop should I grow', 'रबी में क्या उगाऊं']],
    ['disease', ['मेरे गेहूं के पत्ते पीले हो रहे हैं', 'tamatar ke patte peele ho rahe hain', 'my wheat has yellow spots', 'फसल में कीड़े लग गए']],
    ['rental', ['ट्रैक्टर किराये पर चाहिए', 'tractor kiraye pe chahiye', 'I need to rent a harvester', 'रोटावेटर किराए पर']],
    ['fertilizer', ['यूरिया कितना डालूं', 'khad kab dalni hai', 'how much urea for wheat']],
    ['product', ['बीज खरीदना है', 'beej kharidna hai', 'I want to buy seeds', 'khad kharidna hai']],
  ];
  for (const [want, lines] of cases) for (const l of lines) assert.equal(intent(l), want, l);
});

test('"open ... page" navigates only to a known farmer page', () => {
  assert.deepEqual([parseCommand('मौसम पेज खोलो').intent, parseCommand('मौसम पेज खोलो').entities.page], ['navigate', '/weather']);
  assert.equal(parseCommand('open the marketplace').entities.page, '/marketplace');
  assert.equal(parseCommand('crop doctor kholo').entities.page, '/disease');
  for (const p of PAGES) assert.match(p.to, /^\/[a-z-]+(\/[a-z-]+)?$/);   // no external or odd targets
  assert.notEqual(intent('open https://evil.example'), 'navigate');
});

test('"show" questions return data, not just a page change', () => {
  assert.equal(intent('mausam dikhao'), 'weather');
  assert.equal(intent('mandi bhav dikhao'), 'mandi');
});

test('shopping for fertilizer or seed is a product search, reading about fertilizer is not', () => {
  const p = parseCommand('khad kharidna hai');
  assert.equal(p.intent, 'product'); assert.equal(p.entities.category, 'fertilizers');
  assert.equal(parseCommand('buy organic seeds').entities.category === 'seeds' || parseCommand('buy organic seeds').entities.category === 'organic', true);
  assert.equal(intent('urea kitna dalna chahiye'), 'fertilizer');
});

test('entities: crop, state, season, soil, water, equipment, month', () => {
  const e = extract('उत्तर प्रदेश में गेहूं का भाव');
  assert.equal(e.crop.id, 'wheat'); assert.equal(e.state, 'Uttar Pradesh');
  assert.equal(extract('paddy rate in Punjab').crop.id, 'rice'); assert.equal(extract('paddy rate in Punjab').state, 'Punjab');
  assert.equal(extract('rabi me kya ugaun, domat mitti, paani kam').season, 'rabi');
  assert.equal(extract('rabi me kya ugaun, domat mitti, paani kam').soil, 'loamy');
  assert.equal(extract('rabi me kya ugaun, domat mitti, paani kam').water, 'low');
  assert.equal(extract('खरीफ में नहर का पानी है').water, 'high');
  assert.equal(extract('tractor kiraye').equipment, 'tractor');
  assert.equal(extract('हार्वेस्टर चाहिए').equipment, 'harvester');
  assert.equal(extract('october me kya lagayen').month, 10);
  assert.equal(extract('no crop here').crop, null);
});

test('crop ids are real ids from the crop data', async () => {
  const { CROPS } = await import('../../data/cropSuitability.js');
  const ids = new Set(CROPS.map((c) => c.id));
  for (const word of ['wheat', 'rice', 'maize', 'mustard', 'chickpea', 'lentil', 'potato', 'soybean', 'groundnut', 'cotton', 'sugarcane', 'moong', 'urad', 'arhar', 'bajra', 'jowar', 'ragi', 'til', 'bhindi', 'matar', 'jau', 'onion', 'tomato', 'cauliflower', 'cabbage', 'palak', 'gajar', 'tarbooz', 'lauki', 'banana', 'papaya', 'mango', 'amrud', 'baingan', 'chilli']) {
    const c = extract(word).crop; assert.ok(c, word); assert.ok(ids.has(c.id), `${word} -> ${c.id}`);
  }
});

test('language is detected from the script', () => {
  assert.equal(parseCommand('मौसम').language, 'hi'); assert.equal(parseCommand('mausam').language, 'en');
});

test('unrelated, empty, huge or odd input is safe', () => {
  assert.equal(intent('hello how are you'), 'none');
  assert.equal(intent(''), 'none'); assert.equal(intent(null), 'none'); assert.equal(intent(undefined), 'none'); assert.equal(intent('a'), 'none');
  assert.equal(parseCommand('x'.repeat(5000)).text.length, MAX_TEXT);
  assert.equal(intent('<script>alert(1)</script>'), 'none');
  assert.equal(norm('Gehun, ka bhav?!'), 'gehun ka bhav');
});
