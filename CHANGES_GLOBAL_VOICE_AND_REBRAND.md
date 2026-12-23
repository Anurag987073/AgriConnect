# Global voice assistant + rename to AgriConnect

## 1. Global voice assistant
- `frontend/src/App.jsx`: `<VoiceAssistant />` mounted once, outside `<Routes>` (the only instance in the project).
- `frontend/src/features/farmer/FarmerShell.jsx`: voice import and element removed.
- `frontend/src/features/voice/VoiceAssistant.jsx`: now login-aware (logged-out visitors see Log in / Create account; no API calls are made for them); logging out ends the call and clears the conversation.
- `frontend/src/features/voice/useVoiceSession.js`: added `reset()`.
- `backend/routes/voiceRoutes.js`: voice routes now allow any signed-in role (farmer, vendor/seller, customer, admin) instead of farmer only. Login is still required, so voice minutes cannot be used anonymously.
- `frontend/src/i18n/en.js`, `hi.js`: `voice.loginRequired`, `voice.login`, `voice.register`.
- `backend/tests/integration/voice.integration.test.js`: updated (401 without or with a bad token, customer allowed).

## 2. AgriConnect rename (changed files)
Frontend UI: `index.html` (title, meta), `components/layout/Navbar.jsx`, `Footer.jsx`, `App.jsx` (About title), `i18n/en.js`, `i18n/hi.js` (login title, admin panel intro, community, voice), `features/disease/diseaseView.js`, `ResultPanel.jsx`, `features/calculators/SeedCalculatorPage.jsx`, `features/market/razorpay.js` (payment window name), `features/voice/VoiceAssistant.jsx`.
Backend: `config/env.js` (default mail sender), `services/mailService.js` (OTP email), `smsService.js` (OTP SMS), `diseaseService.js` (AI prompts), `mandiService.js` (User-Agent), `controllers/voiceController.js` (call metadata source), `scripts/doctor.js`, `.env.example`.
Docs/config: `README.md`, `VOICE_INTEGRATION.md`, root, frontend and backend `package.json` ("name" only), test comments and a test fixture hostname.

## 3. Old name still present (on purpose)
| Where | Text | Why kept |
|---|---|---|
| `services/api.js`, `SellerSettings.jsx` | `krishimitra_token` | browser storage key; renaming logs everyone out |
| `I18nProvider.jsx` | `krishimitra_lang` | saved language preference |
| `CartContext.jsx` | `krishimitra_cart_*` | saved carts |
| `DiseasePage.jsx` | `krishimitra_reply_lang`, `_disease_draft`, `_disease_pending` | saved drafts |
| `SeedCalculatorPage.jsx`, `MandiPage.jsx`, `HomeWeather.jsx` | `krishimitra.customSeedCrops`, `krishimitra.mandiState`, `krishimitra_home_place` | saved user data |
| `backend/.env.example` | `.../krishimitra` database name (2 lines) | renaming the database would point the app at an empty one |
| `en.js` (3), `diseaseService.js` (2), `data/cropSuitability.js` (1) | "Krishi Vigyan Kendra" | government institution, not our brand |
| `VOICE_INTEGRATION.md` | `krishimitra-ai-v38.ORIGINAL.zip`, "KrishiMitra AI" agent name | your backup file name; the agent's name inside Omni Dimension |
Not changed: API routes, env variable names, DB collections, Git tag `pre-omni-integration`.
