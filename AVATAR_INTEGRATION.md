# AgriConnect voice assistant: full-screen assistant redesign

## What it looks like now
Opening the assistant fills a large panel (840x640 on desktop, the whole screen on phones) with the assistant sitting in front of the farmer, as in your reference: young man, white shirt, dark green AgriConnect jacket, farm behind him. There is no chat, no transcript, no text box and no cards. Only:
- one status word at the top left: **Ready**, **Listening** or **Speaking** (and a close button),
- a green **waveform** that moves only while the AI's audio is playing (flat line otherwise),
- three controls on a glass bar: **speaker mute/unmute**, the large **microphone (start / stop the call)**, and the **microphone status** (live level ring; tap it to mute the mic).
The floating button is now the assistant's face (a crop of the photo).

## IMPORTANT: what is real 3D and what is not
- **Proper rigged 3D model: supported, but not included.** I cannot create a realistic rigged human. Drop a GLB with face blendshapes at `frontend/public/avatar/agriconnect-male.glb` and the panel uses it automatically: full lip-sync from the real Omni Dimension audio, blinking, eye movement, head movement, breathing and arm/hand gestures, in front of a farm backdrop (or your own via `VITE_AVATAR_BACKGROUND_URL`). Requirements: `frontend/public/avatar/README.md`. To get one that looks like your reference (white shirt, green jacket, beard), have it made from the picture with a photo-to-avatar or character tool (for example Avaturn, MetaHuman or Character Creator) and export as GLB with ARKit/Oculus visemes. Check the tool's licence and that you have rights to the likeness.
- **Until then (what you see today): your reference photo, rigged on a canvas.** It is NOT a still picture: the jaw, lips, teeth and tongue open from the real audio lip-sync, the eyelids blink, the head and breathing move slightly. Limits: it is 2D, so no hand gestures (the hand pose is the one in the photo) and no turning the head; large mouth shapes look best for open vowels and are approximate for others. The photo's own background sways very slightly with the head.
- The old cartoon avatar is gone from the panel.

## Lip-sync and audio
Unchanged from before: the call uses the documented web call protocol so the agent's audio goes through our audio graph and drives the mouth and the waveform. `VITE_VOICE_TRANSPORT=sdk` returns to the official SDK (mouth and wave then follow the text timing, and the speaker button is disabled because the SDK offers no speaker control).
Speaker mute silences the sound but the avatar keeps lip-syncing.

## Unchanged
Omni Dimension session creation, login, roles, rate limits, Hindi/English/Hinglish, the single global mount in `App.jsx`. Spoken commands that open pages (for example "open weather") still work. The screen no longer shows result cards, so the browser now asks the backend for page-opening commands only (`POST /api/voice/command` with `mode: "navigate"`); other requests skip data fetching. `mode` is optional and `full` keeps the old behaviour.

## Changed files
New: `avatar/{PhotoPuppet.jsx, photoRig.js, VoiceWave.jsx, waveLevels.js, FarmBackdrop.jsx, AvatarScene.jsx, gestures.js}`, `VoiceControls.jsx`, `public/avatar/{assistant-photo.webp, poster.webp}`, tests `photoRig`, gestures and speaker tests.
Rewritten: `VoiceAssistant.jsx`. Edited: `useVoiceSession.js`, `omniProtocolClient.js` (speaker mute, analyser before the volume control), `avatar/{rig,animation,GlbAvatar,AvatarCanvas,AvatarButton,webgl}.js(x)`, i18n (en, hi), `backend/controllers/voiceController.js`, `backend/services/voice/voiceActions.js`.
Removed: `AvatarStage.jsx`, `ProceduralHead.jsx` (the cartoon head). `VoiceCards.jsx` and `VoiceOrb.jsx` are no longer shown (kept in the project).

## Testing report
| Check | Result |
|---|---|
| Frontend unit tests (55: lip-sync, animation, gestures, photo-rig geometry, protocol client incl. speaker mute) | **55 / 55 pass** |
| Backend voice unit tests (incl. navigate-only mode) | **11 / 11 pass**; the 3 old sandbox-only failures are unchanged |
| **Real Chromium, whole new assistant** with the project's real Tailwind CSS, fake microphone and scripted server, desktop 1280x800 and phone 390x844 | Panel 840x640 on desktop and full-screen on phone; floating button shows the face; Ready -> Listening -> Speaking labels; waveform is a flat 3 px line when silent and 20-60 px tall while audio plays; no transcript text or input anywhere in the page; speaker, mic-mute and stop controls work; logged-out visitors see only the login prompt |
| Visual check of mouth shapes (closed, narrow "ee", wide open "aa") and of both screen sizes | Reviewed by eye; two real defects found and fixed (stretched lip row, jaw smearing the background) |
| **Not run:** the 3D (GLB) path and the arm gestures (three.js unavailable offline, no model), a Vite build, a live Omni Dimension call, real phones | **Not tested.** Gesture bone axes are best-effort defaults for Mixamo/Ready-Player-Me-style skeletons; if an arm bends the wrong way, flip a sign in `avatar/gestures.js`; `VITE_AVATAR_GESTURES=off` disables them |

## Notes
- The reference picture contains a baked-in control bar; the shipped photo is cropped above it. If you swap the photo, measure the new landmarks (mouth line, eyes) and update `avatar/photoRig.js`.
- The agent inside Omni Dimension still introduces itself as "KrishiMitra"; its name and greeting live in your Omni Dimension account, not in this project.
