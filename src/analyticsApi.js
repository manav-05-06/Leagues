// The analytics API, always on the site's own address. In production a Vercel
// rewrite (vercel.json) forwards /api/analytics/* to the API on Render, and
// Vercel's CDN shares each answer among all visitors (the API says for how
// long: analytics-api/app/cache_headers.py). In dev the Vite proxy forwards it
// (vite.config.js). Either way there's no CORS to set up.
const BASE = '/api/analytics';

export async function fetchMatchAnalytics(eventId) {
  if (!eventId) throw new Error('Match event ID is required');
  const res = await fetch(`${BASE}/matches/${eventId}/analytics`);
  if (!res.ok) {
    if (res.status === 404) {
      return null;
    }
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || `Failed to fetch match analytics (${res.status})`);
  }
  return res.json();
}

export async function fetchPrematchPrediction({ league, home, away, homeId, awayId }) {
  const params = new URLSearchParams();
  if (league) params.append('league', league);
  if (homeId) params.append('home_id', String(homeId));
  else if (home) params.append('home', home);
  if (awayId) params.append('away_id', String(awayId));
  else if (away) params.append('away', away);

  const res = await fetch(`${BASE}/predict/prematch?${params.toString()}`);
  if (!res.ok) {
    if (res.status === 404) {
      return null;
    }
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || `Failed to fetch prematch prediction (${res.status})`);
  }
  return res.json();
}

export async function fetchModelAccuracy(league = 'all') {
  const res = await fetch(`${BASE}/models/accuracy?league=${encodeURIComponent(league)}`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || `Failed to fetch model accuracy (${res.status})`);
  }
  return res.json();
}

/** Every covered match in the next `days` days, with win chances and the model's reasons. */
export async function fetchWeekPredictions(days = 7) {
  const res = await fetch(`${BASE}/predict/week?days=${days}`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || `Failed to fetch this week's predictions (${res.status})`);
  }
  return res.json();
}

/** Real predictions saved before kick-off, scored once the results are in. Null if the API has no record yet. */
export async function fetchTrackRecord() {
  const res = await fetch(`${BASE}/models/track-record`);
  if (res.status === 404) return null;
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || `Failed to fetch track record (${res.status})`);
  }
  return res.json();
}

export async function checkApiHealth() {
  const res = await fetch(`${BASE}/health`);
  return res.ok;
}

export async function fetchReplayMatches() {
  const res = await fetch(`${BASE}/replay/matches`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || `Failed to fetch replay matches (${res.status})`);
  }
  return res.json();
}

export async function fetchReplayMeta(matchId) {
  const res = await fetch(`${BASE}/replay/${matchId}/meta`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || `Failed to fetch replay meta (${res.status})`);
  }
  return res.json();
}

export async function fetchReplayFrames(matchId, chunk) {
  const res = await fetch(`${BASE}/replay/${matchId}/frames?chunk=${chunk}`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || `Failed to fetch replay chunk ${chunk} (${res.status})`);
  }
  return res.json();
}
