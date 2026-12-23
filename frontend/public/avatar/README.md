# Your avatar model goes here

Put your realistic character at **`frontend/public/avatar/agriconnect-male.glb`** (or set `VITE_AVATAR_GLB_URL`).
If the file is not there, AgriConnect shows its built-in stylised 3D head, so nothing breaks.

## What the GLB needs
- One or more skinned meshes (head, teeth, tongue, eyes) with **morph targets / blend shapes**, using either
  - **Oculus visemes:** `viseme_sil, viseme_PP, viseme_FF, viseme_TH, viseme_DD, viseme_kk, viseme_CH, viseme_SS, viseme_nn, viseme_RR, viseme_aa, viseme_E, viseme_I, viseme_O, viseme_U`, and/or
  - **ARKit 52:** `jawOpen, mouthFunnel, mouthPucker, mouthSmileLeft/Right, mouthClose, eyeBlinkLeft/Right, browInnerUp, ...`
  Names are matched exactly. Targets that do not exist are skipped.
- Optional bones, found by name: `Head`, `Neck`, `Spine2` (or `Chest`), `LeftEye`, `RightEye`. Head turns, breathing and eye movement use them.
- Export as **.glb** (binary). Meshopt compression is supported; Draco is not. Keep it under about 5 MB, with textures at 2K or less, for fast loading on phones.
- You need the rights to use the model. If you export a MetaHuman, check Epic's current MetaHuman licence for use outside Unreal Engine.

## Optional: poster image
Render a 256x256 portrait of the same character, save as `poster.webp` here, and set `VITE_AVATAR_POSTER_URL=/avatar/poster.webp`. It becomes the face on the floating button.

## The photo used until a GLB exists
`assistant-photo.webp` (1480 x 1063, the female AgriConnect AI Assistant) fills the whole call screen (cover fit, face kept in view on phones and desktops). It is rigged by `src/features/voice/avatar/photoRig.js` (landmarks and geometry) and `mouthRender.js` (drawing). photoRig.js holds the pixel positions of the mouth (lip line, drawn as a curve because she is smiling), mouth width, lip heights, jaw reach, eyes, eyebrows, the head pivot, and a "shield" that keeps the headset microphone still. `realTeeth: true` means her own teeth are used and none are painted. If you replace the photo again, measure those on your image and update them (then run `npm test`). `poster.webp` is the 256x256 face crop used on the floating button. Keep the control bar of any screenshot out of the picture.

**A GLB takes priority over the photo.** If `public/avatar/agriconnect-male.glb` (or the file named by `VITE_AVATAR_GLB_URL`) exists, the 3D model is shown instead of this photo. Delete or replace it if the male character still appears.
