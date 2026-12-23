import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createVoiceSession, farmerVariables } from '../services/voice/omnidimClient.js';
import { MAX_TEXT, parseCommand } from '../services/voice/voiceCommands.js';
import { runCommand } from '../services/voice/voiceActions.js';

export const voiceEnabled = () => Boolean(env.omnidimApiKey && env.omnidimAgentId);

// Tells the frontend whether to show the button at all. Reveals nothing about keys or balance.
export const status = (req, res) => res.json({ success: true, data: { enabled: voiceEnabled(), languages: ['hi', 'en', 'hinglish'] } });

// Starts one conversation. The secret key is used on the server; the browser gets only the short-lived ws_url.
export const startSession = asyncHandler(async (req, res) => {
  if (!voiceEnabled()) throw new ApiError(503, 'The voice assistant is not set up yet');
  const session = await createVoiceSession({
    apiKey: env.omnidimApiKey, agentId: env.omnidimAgentId, baseUrl: env.omnidimApiBase,
    customVariables: farmerVariables(req.user),
    // Stored by Omni Dimension for your own tracking only; it is not shared with the agent.
    metadata: { user_id: String(req.user._id), source: 'agriconnect-web' },
  });
  res.status(201).json({ success: true, data: session });
});

// One thing the farmer said -> the matching card from the app's own data. Nothing is stored or logged.
export const command = asyncHandler(async (req, res) => {
  const text = req.body?.text;
  if (typeof text !== 'string' || !text.trim()) throw new ApiError(422, 'Say or type what you need');
  if (text.length > MAX_TEXT) throw new ApiError(422, `Keep it under ${MAX_TEXT} characters`);
  const mode = req.body?.mode;
  if (mode !== undefined && mode !== 'navigate' && mode !== 'full') throw new ApiError(422, 'Unknown mode');
  const result = await runCommand(parseCommand(text), req.user, undefined, { navigateOnly: mode === 'navigate' });
  res.json({ success: true, data: result });
});
