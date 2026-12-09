// Dev goes through the Vite /api proxy (vite.config.js), which avoids CORS on localhost.
const BASE = import.meta.env.DEV ? '/api' : (import.meta.env.VITE_API_URL ?? '/api');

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
