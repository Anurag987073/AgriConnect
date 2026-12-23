// Creates a voice session with Omni Dimension using the documented REST endpoint:
//   POST {base}/sessions/create   Authorization: Bearer <API key>
//   body { agent_id, type: 'voice', custom_variables, metadata }  ->  { session_id, token, expires_at, ws_url }
// (https://docs.omnidim.io/docs/api-reference/sessions/createSession)
// The API key is used here only. The browser receives ws_url, which is single-conversation and short-lived.
// Calling this starts a billable conversation once the browser connects, so it is only called when a farmer presses the button.
import { ApiError } from '../../utils/ApiError.js';

const WS_HOST = /(^|\.)omnidim\.io$/i;

// Keep only short plain text so nothing odd reaches the agent's prompt.
export const cleanVar = (v, max = 80) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function farmerVariables(user, now = new Date()) {
  const first = cleanVar(user?.name).split(' ')[0] || '';
  const vars = {
    farmer_name: first,
    village: cleanVar(user?.village),
    district: cleanVar(user?.district),
    state: cleanVar(user?.state),
    app_language: user?.language === 'hi' ? 'Hindi' : 'English',
    today: now.toISOString().slice(0, 10),
  };
  // Empty values are left out so the agent does not read an empty placeholder aloud.
  return Object.fromEntries(Object.entries(vars).filter(([, v]) => v));
}

// Accepts only the wss address Omni Dimension returned for this session; anything else is treated as a bad response.
export function safeWsUrl(url) {
  try {
    const u = new URL(String(url));
    return u.protocol === 'wss:' && WS_HOST.test(u.hostname) ? u.toString() : null;
  } catch { return null; }
}

export async function createVoiceSession({ apiKey, agentId, baseUrl, customVariables = {}, metadata = {}, fetchImpl = globalThis.fetch, timeoutMs = 15000 }) {
  if (!apiKey || !agentId) throw new ApiError(503, 'The voice assistant is not set up yet');
  let res;
  try {
    res = await fetchImpl(`${baseUrl}/sessions/create`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent_id: agentId, type: 'voice', custom_variables: customVariables, metadata }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ApiError(502, 'The voice service is not reachable right now. Try again in a moment');
  }
  // Status meanings come from the documented responses: 400 bad request, 401 key, 402 balance, 404 agent, 429 concurrency.
  // Details about the account (key, balance) are logged for the owner, never sent to the farmer.
  if (res.status === 401 || res.status === 403) { console.error('[voice] Omni Dimension rejected the API key (check OMNIDIM_API_KEY)'); throw new ApiError(503, 'The voice assistant is temporarily unavailable'); }
  if (res.status === 402) { console.error('[voice] Omni Dimension balance is too low to start a session'); throw new ApiError(503, 'The voice assistant is temporarily unavailable'); }
  if (res.status === 404) { console.error('[voice] Omni Dimension agent not found (check OMNIDIM_AGENT_ID)'); throw new ApiError(503, 'The voice assistant is temporarily unavailable'); }
  if (res.status === 429) throw new ApiError(429, 'The voice assistant is busy. Please try again in a minute');
  if (res.status === 400) { console.error('[voice] Omni Dimension rejected the session request'); throw new ApiError(502, 'The voice assistant could not start. Try again later'); }
  if (!res.ok) throw new ApiError(502, 'The voice service returned an error. Try again later');
  let body;
  try { body = await res.json(); } catch { throw new ApiError(502, 'The voice service sent an unreadable answer. Try again later'); }
  const wsUrl = safeWsUrl(body?.ws_url);
  if (!wsUrl) throw new ApiError(502, 'The voice service sent an unexpected answer. Try again later');
  return { sessionId: body.session_id ?? null, wsUrl, expiresAt: body.expires_at ?? null };
}
