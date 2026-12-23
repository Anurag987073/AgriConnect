// Turns what the farmer said (Hindi in Devanagari, Hinglish typed in English letters, or English) into a command
// the app can run against its existing APIs. Pure and rule-based: no network, no cost, and it never changes data.
// It only decides WHAT was asked and pulls out crop / state / season / soil / water / equipment / product type.
// The spoken answer itself comes from the Omni Dimension agent; this layer is what lets the screen follow along with
// the same facts (weather, mandi prices, crop shortlist, products, rentals) and open the right page.
import { STATES } from '../mandiService.js';

export const MAX_TEXT = 300;

export const norm = (s) => String(s ?? '').normalize('NFC').toLowerCase()
  .replace(/[\u0951-\u0954\u200c\u200d]/g, '')              // stress marks and joiners
  .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const isHindi = (s) => /[\u0900-\u097F]/.test(s);

// A word matches as a whole token, a few spoken variants of it, or (when it has spaces) as a phrase.
function makeMatcher(text) {
  const tokens = text ? text.split(' ') : [];
  const set = new Set(tokens);
  for (const t of tokens) if (/^[a-z]{4,}s$/.test(t)) set.add(t.slice(0, -1));   // tractors -> tractor
  const padded = ` ${text} `;
  return (kw) => (kw.includes(' ') ? padded.includes(` ${kw} `) : set.has(kw));
}
const count = (has, words) => words.reduce((n, w) => n + (has(w) ? 1 : 0), 0);

const WORDS = {
  weather: ['mausam', 'मौसम', 'weather', 'barish', 'baarish', 'बारिश', 'बरसात', 'rain', 'rainfall', 'forecast', 'temperature', 'tapman', 'तापमान', 'garmi', 'गर्मी', 'sardi', 'सर्दी', 'aandhi', 'आंधी', 'toofan', 'तूफान', 'ओले', 'ole', 'paani barsega', 'पानी बरसेगा'],
  mandi: ['mandi', 'मंडी', 'bhav', 'bhaav', 'bhao', 'भाव', 'भाओ', 'rate', 'rates', 'रेट', 'रेट्स', 'price', 'prices', 'daam', 'दाम', 'kimat', 'qimat', 'कीमत', 'bazar', 'bazaar', 'बाजार', 'बाज़ार', 'msp', 'एमएसपी', 'market rate', 'mandi bhav'],
  recommend: ['konsi fasal', 'kaun si fasal', 'kaunsi fasal', 'कौन सी फसल', 'कौनसी फसल', 'kya ugau', 'kya ugaun', 'kya ugayen', 'क्या उगाऊं', 'क्या उगाएं', 'क्या उगाऊँ', 'kya boun', 'kya bou', 'क्या बोऊं', 'क्या बोएं', 'which crop', 'suggest crop', 'crop suggestion', 'crop recommendation', 'recommend crop', 'what to grow', 'what should i grow', 'fasal sujhao', 'fasal batao', 'फसल सुझाव', 'फसल बताओ', 'फसल सुझाएं', 'kya lagayen', 'kya lagaun', 'क्या लगाऊं', 'क्या लगाएं', 'recommend', 'recommendation', 'sujhao', 'सुझाव', 'sujhav'],
  fertilizer: ['khad', 'khaad', 'खाद', 'fertilizer', 'fertiliser', 'fertilizers', 'urea', 'यूरिया', 'dap', 'डीएपी', 'उर्वरक', 'npk', 'potash', 'पोटाश', 'nutrient', 'nutrients', 'micronutrient', 'zinc', 'जिंक'],
  disease: ['bimari', 'beemari', 'बीमारी', 'rog', 'रोग', 'disease', 'diseases', 'pest', 'pests', 'keeda', 'keede', 'kida', 'कीड़ा', 'कीड़े', 'कीट', 'keet', 'daag', 'दाग', 'dhabbe', 'धब्बे', 'spots', 'spot', 'peele', 'peela', 'पीले', 'पीला', 'yellow', 'yellowing', 'murjha', 'murjhana', 'मुरझा', 'मुरझाना', 'मुरझा रहे', 'wilting', 'wilt', 'fungus', 'फफूंद', 'fungal', 'blight', 'rust', 'sukh', 'सूख', 'सूखना', 'sookh', 'patte', 'पत्ते', 'पत्तों', 'पत्ती', 'sadan', 'सड़न', 'rot', 'insect', 'infection', 'dawai', 'dawa', 'दवा', 'दवाई', 'chhidkav', 'छिड़काव', 'spray', 'lakshan', 'लक्षण', 'symptoms', 'curl', 'सुंडी', 'sundi', 'aphid', 'whitefly'],
  product: ['kharid', 'khareed', 'kharidna', 'khareedna', 'खरीद', 'खरीदना', 'खरीदें', 'buy', 'purchase', 'shop', 'shopping', 'marketplace', 'seed', 'seeds', 'beej', 'बीज', 'product', 'products', 'saman', 'सामान', 'pesticide', 'pesticides', 'keetnashak', 'कीटनाशक', 'organic', 'jaivik', 'जैविक', 'biopesticide', 'order', 'ऑर्डर', 'cart', 'कार्ट'],
  rental: ['kiraye', 'kiraya', 'kirayepar', 'किराये', 'किराए', 'किराया', 'rent', 'rental', 'rentals', 'hire', 'tractor', 'ट्रैक्टर', 'ट्रेक्टर', 'rotavator', 'rotavater', 'रोटावेटर', 'harvester', 'हार्वेस्टर', 'combine', 'कंबाइन', 'कम्बाइन', 'sprayer', 'स्प्रेयर', 'pump', 'pumpset', 'पंप', 'equipment', 'upkaran', 'उपकरण', 'machine', 'mashin', 'मशीन', 'drill', 'ड्रिल', 'thresher', 'थ्रेशर'],
};
const BUY = ['kharid', 'khareed', 'kharidna', 'khareedna', 'खरीद', 'खरीदना', 'खरीदें', 'buy', 'purchase', 'shop', 'order', 'ऑर्डर', 'lena', 'लेना', 'chahiye', 'चाहिए', 'marketplace'];
const OPEN_VERBS = ['kholo', 'khol', 'खोलो', 'खोलें', 'open', 'jao', 'जाओ', 'chalo', 'चलो', 'go to', 'goto', 'le chalo', 'ले चलो', 'page', 'पेज', 'navigate', 'take me'];

// Where "open ..." may take the farmer. Only these routes are ever returned.
export const PAGES = [
  { to: '/weather', words: ['weather', 'mausam', 'मौसम'] },
  { to: '/mandi', words: ['mandi', 'मंडी', 'mandi bhav', 'मंडी भाव', 'prices', 'price'] },
  { to: '/rentals', words: ['rentals', 'rental', 'equipment', 'kiraye', 'किराए', 'किराये', 'upkaran', 'उपकरण', 'tractor', 'ट्रैक्टर'] },
  { to: '/marketplace', words: ['marketplace', 'shop', 'bazar', 'बाजार', 'बाज़ार', 'dukan', 'दुकान'] },
  { to: '/disease', words: ['crop doctor', 'disease', 'bimari', 'बीमारी', 'rog', 'रोग', 'doctor', 'डॉक्टर'] },
  { to: '/calculators/fertilizer-calculator', words: ['fertilizer calculator', 'khad calculator', 'खाद कैलकुलेटर', 'fertilizer', 'khad', 'खाद'] },
  { to: '/calculators', words: ['calculator', 'calculators', 'कैलकुलेटर'] },
  { to: '/recommend', words: ['recommend', 'crop recommendation', 'fasal sujhav', 'फसल सुझाव', 'sujhav', 'सुझाव'] },
  { to: '/irrigation', words: ['irrigation', 'sinchai', 'सिंचाई'] },
  { to: '/my-tasks', words: ['tasks', 'task', 'kaam', 'काम'] },
  { to: '/my-expenses', words: ['expenses', 'kharcha', 'खर्च', 'खर्चा'] },
  { to: '/my-profit-loss', words: ['profit', 'loss', 'munafa', 'मुनाफा', 'nafa', 'नफा'] },
  { to: '/my-orders', words: ['orders', 'order', 'ऑर्डर'] },
  { to: '/my-bookings', words: ['bookings', 'booking', 'बुकिंग'] },
  { to: '/my-farm', words: ['my farm', 'farm', 'khet', 'खेत', 'mera khet', 'मेरा खेत'] },
  { to: '/my-crops', words: ['my crops', 'crops', 'meri fasal', 'मेरी फसल', 'fasal', 'फसल'] },
  { to: '/my-overview', words: ['overview', 'dashboard', 'home', 'डैशबोर्ड'] },
  { to: '/profile', words: ['profile', 'प्रोफाइल'] },
  { to: '/notifications', words: ['notifications', 'notification', 'सूचना', 'सूचनाएं'] },
];

// id (matches backend/data/cropSuitability.js) | spoken names | words to look for in the Agmarknet commodity name
const CROPS = [
  ['wheat', ['wheat', 'gehun', 'gehu', 'गेहूं', 'गेहूँ', 'गेहू'], ['wheat']],
  ['rice', ['rice', 'paddy', 'dhan', 'chawal', 'धान', 'चावल'], ['paddy', 'rice']],
  ['maize', ['maize', 'corn', 'makka', 'makki', 'मक्का', 'मकई'], ['maize']],
  ['mustard', ['mustard', 'sarson', 'sarso', 'सरसों', 'सरसो'], ['mustard', 'rapeseed']],
  ['chickpea', ['chickpea', 'chana', 'gram', 'चना'], ['bengal gram', 'gram']],
  ['lentil', ['lentil', 'masoor', 'masur', 'मसूर'], ['lentil', 'masur']],
  ['potato', ['potato', 'aloo', 'alu', 'aalu', 'आलू'], ['potato']],
  ['soybean', ['soybean', 'soyabean', 'soya', 'सोयाबीन'], ['soyabean', 'soybean']],
  ['groundnut', ['groundnut', 'peanut', 'moongfali', 'mungfali', 'मूंगफली'], ['groundnut']],
  ['cotton', ['cotton', 'kapas', 'कपास'], ['cotton', 'kapas']],
  ['sugarcane', ['sugarcane', 'ganna', 'गन्ना'], ['sugarcane']],
  ['moong', ['moong', 'mung', 'मूंग', 'मूँग'], ['green gram', 'moong']],
  ['urad', ['urad', 'udad', 'उड़द'], ['black gram', 'urd']],
  ['pigeon-pea', ['arhar', 'tur', 'toor', 'अरहर', 'तुअर', 'तूर'], ['arhar', 'tur']],
  ['bajra', ['bajra', 'बाजरा'], ['bajra']],
  ['jowar', ['jowar', 'sorghum', 'ज्वार'], ['jowar']],
  ['ragi', ['ragi', 'mandua', 'रागी', 'मंडुआ'], ['ragi']],
  ['sesame', ['sesame', 'til', 'तिल'], ['sesamum', 'sesame']],
  ['okra', ['okra', 'bhindi', 'भिंडी'], ['bhindi', 'okra']],
  ['pea', ['pea', 'peas', 'matar', 'मटर'], ['peas', 'pea']],
  ['barley', ['barley', 'jau', 'जौ'], ['barley']],
  ['onion', ['onion', 'pyaz', 'pyaaj', 'pyaj', 'प्याज', 'प्याज़'], ['onion']],
  ['tomato', ['tomato', 'tamatar', 'टमाटर'], ['tomato']],
  ['cauliflower', ['cauliflower', 'phoolgobhi', 'फूलगोभी', 'फूल गोभी'], ['cauliflower']],
  ['cabbage', ['cabbage', 'patta gobhi', 'pattagobhi', 'पत्तागोभी', 'पत्ता गोभी', 'बंदगोभी'], ['cabbage']],
  ['spinach', ['spinach', 'palak', 'पालक'], ['spinach', 'palak']],
  ['carrot', ['carrot', 'gajar', 'गाजर'], ['carrot']],
  ['watermelon', ['watermelon', 'tarbooz', 'तरबूज'], ['water melon', 'watermelon']],
  ['bottle-gourd', ['lauki', 'ghiya', 'लौकी', 'घिया'], ['bottle gourd']],
  ['banana', ['banana', 'kela', 'केला'], ['banana']],
  ['papaya', ['papaya', 'papita', 'पपीता'], ['papaya']],
  ['mango', ['mango', 'aam', 'आम'], ['mango']],
  ['guava', ['guava', 'amrud', 'अमरूद'], ['guava']],
  ['brinjal', ['brinjal', 'baingan', 'eggplant', 'बैंगन'], ['brinjal']],
  ['chilli', ['chilli', 'chili', 'mirch', 'mirchi', 'मिर्च'], ['chilli', 'chili']],
];

const HI_STATES = { 'उत्तर प्रदेश': 'Uttar Pradesh', 'यूपी': 'Uttar Pradesh', 'up': 'Uttar Pradesh', 'पंजाब': 'Punjab', 'हरियाणा': 'Haryana', 'मध्य प्रदेश': 'Madhya Pradesh', 'एमपी': 'Madhya Pradesh', 'राजस्थान': 'Rajasthan', 'बिहार': 'Bihar', 'महाराष्ट्र': 'Maharashtra', 'गुजरात': 'Gujarat',
  'उत्तराखंड': 'Uttarakhand', 'हिमाचल प्रदेश': 'Himachal Pradesh', 'झारखंड': 'Jharkhand', 'छत्तीसगढ़': 'Chhattisgarh', 'पश्चिम बंगाल': 'West Bengal', 'ओडिशा': 'Odisha', 'उड़ीसा': 'Odisha', 'कर्नाटक': 'Karnataka', 'केरल': 'Kerala', 'तमिलनाडु': 'Tamil Nadu', 'तेलंगाना': 'Telangana', 'आंध्र प्रदेश': 'Andhra Pradesh', 'असम': 'Assam', 'दिल्ली': 'NCT of Delhi', 'जम्मू कश्मीर': 'Jammu and Kashmir' };

const SEASON = { kharif: ['kharif', 'kharip', 'खरीफ', 'खरीफ़'], rabi: ['rabi', 'rabbi', 'रबी', 'रबि'], zaid: ['zaid', 'zayad', 'jayad', 'जायद', 'जाएद'] };
const MONTHS = { 1: ['january', 'jan', 'जनवरी'], 2: ['february', 'feb', 'फरवरी'], 3: ['march', 'मार्च'], 4: ['april', 'अप्रैल'], 5: ['may', 'मई'], 6: ['june', 'जून'], 7: ['july', 'जुलाई'], 8: ['august', 'अगस्त'], 9: ['september', 'सितंबर', 'सितम्बर'], 10: ['october', 'अक्टूबर'], 11: ['november', 'नवंबर', 'नवम्बर'], 12: ['december', 'दिसंबर', 'दिसम्बर'] };
const SOIL = { loamy: ['loamy', 'loam', 'domat', 'doomat', 'दोमट'], sandy: ['sandy', 'balui', 'baluee', 'बलुई', 'रेतीली', 'retili'], clay: ['clay', 'chikni', 'चिकनी', 'चिकनी मिट्टी'], black: ['black soil', 'kali mitti', 'काली मिट्टी', 'काली'], red: ['red soil', 'lal mitti', 'लाल मिट्टी'], alluvial: ['alluvial', 'jalodh', 'जलोढ़', 'kachhari', 'कछारी'], laterite: ['laterite', 'लैटेराइट'] };
const WATER = {
  low: ['kam paani', 'paani kam', 'कम पानी', 'पानी कम', 'low water', 'less water', 'little water', 'rainfed', 'baarani', 'बारानी', 'sookha', 'सूखा', 'sukha', 'dry'],
  high: ['bahut paani', 'zyada paani', 'jyada paani', 'paani zyada', 'ज्यादा पानी', 'पानी ज्यादा', 'बहुत पानी', 'high water', 'lots of water', 'canal', 'nahar', 'नहर', 'tubewell', 'ट्यूबवेल', 'bhrpur', 'भरपूर'],
  medium: ['medium water', 'madhyam', 'मध्यम', 'thoda paani', 'थोड़ा पानी', 'normal water', 'average water'],
};
const EQUIPMENT = { tractor: ['tractor', 'ट्रैक्टर', 'ट्रेक्टर'], rotavator: ['rotavator', 'rotavater', 'रोटावेटर'], 'seed-drill': ['seed drill', 'seeddrill', 'drill', 'ड्रिल', 'सीड ड्रिल'], harvester: ['harvester', 'combine', 'हार्वेस्टर', 'कंबाइन', 'कम्बाइन'], sprayer: ['sprayer', 'स्प्रेयर'], 'water-pump': ['pump', 'pumpset', 'पंप', 'water pump', 'motor', 'मोटर'] };
const CATEGORY = { seeds: ['seed', 'seeds', 'beej', 'बीज'], fertilizers: ['khad', 'khaad', 'खाद', 'fertilizer', 'fertiliser', 'fertilizers', 'urea', 'यूरिया', 'dap', 'डीएपी'], 'bio-pesticides': ['pesticide', 'pesticides', 'keetnashak', 'कीटनाशक', 'biopesticide', 'bio pesticide'], organic: ['organic', 'jaivik', 'जैविक'] };

const firstKey = (has, table) => Object.keys(table).find((k) => table[k].some((w) => has(w))) ?? null;

export function extract(text) {
  const t = norm(text); const has = makeMatcher(t);
  const cropRow = CROPS.find((c) => c[1].some((w) => has(w)));
  let state = null;
  for (const [hi, en] of Object.entries(HI_STATES)) if (has(hi)) { state = en; break; }
  if (!state) { const row = STATES.find((s) => s.some((n) => has(norm(n)))); state = row ? row[0] : null; }
  const month = Number(Object.keys(MONTHS).find((m) => MONTHS[m].some((w) => has(w)))) || null;
  const page = PAGES.find((p) => p.words.some((w) => has(w)))?.to ?? null;
  return {
    crop: cropRow ? { id: cropRow[0], market: cropRow[2] } : null,
    state, month, page,
    season: firstKey(has, SEASON), soil: firstKey(has, SOIL), water: firstKey(has, WATER),
    equipment: firstKey(has, EQUIPMENT), category: firstKey(has, CATEGORY),
  };
}

const ORDER = ['rental', 'disease', 'recommend', 'mandi', 'fertilizer', 'weather', 'product'];

export function parseCommand(input) {
  const text = String(input ?? '').slice(0, MAX_TEXT);
  const t = norm(text);
  const language = isHindi(text) ? 'hi' : 'en';
  if (t.length < 2) return { intent: 'none', language, entities: extract(''), text };
  const has = makeMatcher(t);
  const entities = extract(text);

  // "open the weather page" style commands: an open verb plus a known page.
  if (count(has, OPEN_VERBS) > 0 && entities.page) return { intent: 'navigate', language, entities, text, score: 5 };

  const scores = Object.fromEntries(ORDER.map((k) => [k, count(has, WORDS[k]) * (k === 'recommend' ? 3 : 1)]));
  // "khad kharidna" / "buy seeds": the farmer wants to shop, not read about fertilizer.
  if (scores.product > 0 && count(has, BUY) > 0 && entities.category) scores.product += 3;
  // A crop name next to a price word is a mandi price question ("gehun ka bhav").
  if (entities.crop && scores.mandi > 0) scores.mandi += 1;

  let best = 'none'; let top = 0;
  for (const k of ORDER) if (scores[k] > top) { best = k; top = scores[k]; }
  return { intent: best, language, entities, text, score: top };
}
