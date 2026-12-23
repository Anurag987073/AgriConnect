# AgriConnect voice assistant (Omni Dimension) – setup and test report

Agent id **277963**. Inside your Omni Dimension account the agent is still named and greets callers as "KrishiMitra AI" (its name and welcome message live there, not in this project), id **277963** (existing agent, nothing was created or changed on your Omni Dimension account).

## How it works
1. Any visitor on any page (Home, Marketplace, Weather, Farmer, Seller, Customer, Admin) sees the floating microphone button (`App.jsx` mounts the one `VoiceAssistant`, outside `<Routes>`, so a call continues while moving between pages). Logged-out visitors get a log in / register prompt; calls need an account.
2. Browser calls **`POST /api/voice/session`** (login + any role + per-account rate limit). The server calls Omni Dimension's documented
   `POST {base}/sessions/create` with your secret key and returns only the short-lived `wsUrl`.
3. Browser opens the call with the official `@omnidim-ai/client` `WebSession` (microphone, audio, barge-in, transcripts).
4. Every settled sentence the farmer speaks is sent to **`POST /api/voice/command`**. The server works out the request (Hindi / Hinglish / English)
   and answers with a card built from your **existing** code: `weatherService`, `mandiService`, `recommendService`, `basicGuidance`,
   `productController.listProducts`, `rentalController.listPublic`, and navigation to existing pages. Read-only; nothing is stored.
5. The panel shows live transcript, an animated orb (idle / connecting / listening / hearing / speaking / muted), result cards, a typed fallback box, mute and end buttons.

## Files
New backend: `services/voice/{omnidimClient,voiceCommands,voiceActions}.js`, `controllers/voiceController.js`, `routes/voiceRoutes.js`,
tests `tests/unit/{voiceCommands,omnidimClient,voiceActions}.test.js`, `tests/integration/voice.integration.test.js`.
New frontend: `src/features/voice/{VoiceAssistant,VoiceOrb,VoiceCards}.jsx`, `useVoiceSession.js`, `transcript.js`, `tests/voice.transcript.test.mjs`.
Edited (small): `backend/app.js` (+2 lines), `backend/config/env.js` (+5), `backend/.env.example` (+11), `frontend/src/App.jsx` (global mount),
`frontend/src/i18n/en.js` and `hi.js` (new `voice` group), `frontend/package.json` (one dependency, one test file in the script).

## Setup
```bash
# 1. In backend/.env add (copy from .env.example):
OMNIDIM_API_KEY=<secret key from the Omni Dimension dashboard>
OMNIDIM_AGENT_ID=277963
VOICE_SESSIONS_PER_HOUR=6          # each call uses your Omni Dimension balance

# 2. Install the browser SDK (this also pins its version in package.json)
npm --prefix frontend install @omnidim-ai/client

# 3. Run
npm run dev:backend
npm run dev:frontend               # tap the mic button (bottom right) on any page; log in first to start a call
```
The microphone works only on **https://** or **http://localhost**. If `OMNIDIM_API_KEY` is empty the button still shows, but Start is disabled
and typing still works. Add your site's domain to `CLIENT_ORIGINS` in production as before.

## Security
- API key only in `backend/.env`; never sent to the browser or logged. Browser gets a single-use `wsUrl`, validated to be `wss://*.omnidim.io`.
- `protect` + `authorize('farmer','vendor','customer','admin')` on every voice route: login is required, role is read from the database, as elsewhere. Logging out ends the call and clears the conversation.
- Limits: sessions per farmer per hour (cost control), 40 commands per minute, text max 300 characters, JSON body limit as before.
- Only first name, village, district, state, app language and date are sent to the agent. No email, phone, address or payment data.
- Omni Dimension errors (key, balance, agent) are logged for you and shown to farmers only as "temporarily unavailable".
- Navigation targets come from a fixed whitelist. Rental street addresses and seller ids are never included in cards.

## Testing report
Run in a sandbox **without internet**, so `npm install`, a Vite build, MongoDB and Omni Dimension were not available.

| Check | Result |
|---|---|
| New backend unit tests (parser, Omni client with fake fetch, actions with real recommend/guidance engines) | **24 / 24 pass** |
| New frontend unit tests (transcript, command dedupe, orb states) | **5 / 5 pass** |
| All existing frontend tests incl. English-Hindi key parity | **27 / 27 pass** |
| Existing backend unit tests | **Same 3 failures before and after my change** (`disease`, `market`, `social`): they need `dotenv` / `jsonwebtoken`, which are not installed in the sandbox. Everything else passes (118 / 121 now, 94 / 97 before). |
| Syntax check of every changed/new JS and JSX file | Pass |
| i18n: every `voice.*` key exists in English and Hindi | Pass |
| Route-level test (401 / 403 / key never leaks / rate limit / validation) | **Written, not run** – needs MongoDB: `TEST_MONGODB_URI=... npm --prefix backend test` |
| Vite build, rendering in a browser, real microphone, real Omni Dimension call | **Not run** |

No paid call was made. A live test costs Omni Dimension minutes: tell me when you want to try one, or just tap the button yourself.

## Known limits (please read)
- **Voice actions are read-only plus navigation.** "Open weather page", "tractor on rent", "wheat price", "which crop" show cards and open pages.
  Booking, buying and payment are deliberately left to the normal pages where the farmer taps to confirm.
- **Two sources of answers.** The agent speaks from its own prompt and web search; the cards come from your database and APIs. They can differ
  slightly (for example mandi prices). To make the agent itself use your APIs, add Custom API integrations in the Omni Dimension dashboard (needs a public HTTPS URL).
- **Command detection is keyword-based** (Hindi, Hinglish, English). It is free and predictable, but unusual phrasing may show no card; the agent still answers.
  Weather needs a district in Profile or a farm location; mandi needs a crop and a state.
- **"Speaking" animation** follows interim transcripts, because the SDK gives no audio levels.
- **Endpoint base URL:** the Web SDK page lists `omnidim.io/api/v1` and the API reference lists `backend.omnidim.io/api/v1`. The code uses the API reference
  and you can override it with `OMNIDIM_API_BASE`.
- `@omnidim-ai/client` is listed as `latest` in `package.json` because I could not look up an exact version offline; installing as above pins it.
- Government schemes remain agent-only (the project has no schemes feature to reuse).

## Roll back
`git checkout pre-omni-integration` (tag made before any change), or use `krishimitra-ai-v38.ORIGINAL.zip`.
