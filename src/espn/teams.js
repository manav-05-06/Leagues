// Teams: squads, last lineup, team page data and schedule.
// ESPN's public soccer API; src/api.js re-exports everything here.

import { espnFetch } from './http.js';

export async function fetchTeamSquad(slug, teamId) {
  if (!slug || !teamId) return [];
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams/${teamId}/roster`;
  const res = await espnFetch(url);
  if (!res.ok) {
    throw new Error(`ESPN API returned ${res.status}`);
  }
  const data = await res.json();

  let athletesArray = [];
  if (data.athletes && Array.isArray(data.athletes)) {
    if (data.athletes[0]?.items) {
      data.athletes.forEach((group) => {
        if (Array.isArray(group.items)) {
          athletesArray = athletesArray.concat(group.items);
        }
      });
    } else {
      athletesArray = data.athletes;
    }
  }

  return athletesArray.map((athlete) => {
    const fullName = athlete.displayName || athlete.fullName || athlete.name || '';
    const words = fullName.trim().split(/\s+/);
    const shortName = (words[words.length - 1] || fullName).slice(0, 12);

    let rawPos = (athlete.position?.abbreviation || '').toUpperCase();
    let pos = 'M';
    if (rawPos.startsWith('G')) pos = 'G';
    else if (rawPos.startsWith('D')) pos = 'D';
    else if (rawPos.startsWith('M')) pos = 'M';
    else if (rawPos.startsWith('F')) pos = 'F';

    return {
      id: String(athlete.id),
      name: fullName,
      shortName,
      jersey: athlete.jersey != null ? String(athlete.jersey) : '',
      pos,
      age: athlete.age != null ? String(athlete.age) : '',
      // Birth year and ESPN's headshot (rare for soccer): for the squad's photos.
      born: Number(String(athlete.dateOfBirth || '').slice(0, 4)) || null,
      photo: athlete.headshot?.href || '',
      nationality: athlete.citizenship || '',
      flag: athlete.flag?.href || '',
      injured: Array.isArray(athlete.injuries) && athlete.injuries.length > 0,
      stats: squadStats(athlete),
    };
  });
}

/** Season totals ESPN puts on each squad player (all competitions in the roster's league). */
function squadStats(athlete) {
  const v = {};
  (athlete?.statistics?.splits?.categories || []).forEach((c) => (c.stats || []).forEach((s) => {
    const n = Number(s.value);
    if (s.name && Number.isFinite(n)) v[s.name] = n;
  }));
  return {
    apps: v.appearances || 0,
    subIns: v.subIns || 0,
    goals: v.totalGoals || 0,
    assists: v.goalAssists || 0,
    yellow: v.yellowCards || 0,
    red: v.redCards || 0,
    saves: v.saves || 0,
    conceded: v.goalsConceded || 0,
  };
}

export async function fetchTeamLastLineup(slug, teamId) {
  if (!slug || !teamId) return null;
  const schedUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams/${teamId}/schedule`;
  const schedRes = await espnFetch(schedUrl);
  if (!schedRes.ok) return null;
  const schedData = await schedRes.json();

  const events = schedData.events || [];
  const completedEvents = events.filter((e) => {
    const comp = e.competitions?.[0];
    const statusType = comp?.status?.type || {};
    return Boolean(statusType.completed) || statusType.state === 'post';
  });

  if (completedEvents.length === 0) return null;

  // Sort newest first
  completedEvents.sort((a, b) => new Date(b.date) - new Date(a.date));
  const latestMatch = completedEvents[0];
  const comp = latestMatch.competitions?.[0] || {};
  const competitors = comp.competitors || [];

  const teamComp = competitors.find((c) => String(c.id) === String(teamId) || String(c.team?.id) === String(teamId));
  const oppComp = competitors.find((c) => String(c.id) !== String(teamId) && String(c.team?.id) !== String(teamId));

  const opponent = oppComp?.team?.displayName || oppComp?.team?.name || 'Opponent';
  const teamScore = teamComp?.score?.displayValue ?? teamComp?.score ?? '0';
  const oppScore = oppComp?.score?.displayValue ?? oppComp?.score ?? '0';
  const score = `${teamScore}-${oppScore}`;

  // Formatted date (e.g. "29 Oct")
  let dateStr = '';
  if (latestMatch.date) {
    const d = new Date(latestMatch.date);
    if (!isNaN(d.getTime())) {
      dateStr = d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
    }
  }

  // Fetch summary to extract roster and formation
  const summaryUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${latestMatch.id}`;
  const summaryRes = await espnFetch(summaryUrl);
  if (!summaryRes.ok) return null;
  const summaryData = await summaryRes.json();

  const rosters = summaryData.rosters || [];
  const teamRoster = rosters.find(
    (r) => String(r.team?.id) === String(teamId)
  );

  if (!teamRoster || !Array.isArray(teamRoster.roster)) return null;

  const starters = [];
  teamRoster.roster.forEach((p) => {
    const slot = Number(p.formationPlace);
    if (p.starter || (!isNaN(slot) && slot >= 1 && slot <= 11)) {
      starters.push({
        id: String(p.athlete?.id || p.id),
        name: p.athlete?.displayName || p.athlete?.fullName || p.athlete?.name || '',
        jersey: String(p.jersey || ''),
        slot: isNaN(slot) ? starters.length + 1 : slot,
      });
    }
  });

  if (starters.length === 0) return null;
  starters.sort((a, b) => a.slot - b.slot);

  return {
    eventId: String(latestMatch.id),
    date: dateStr,
    opponent,
    score,
    formation: teamRoster.formation || '4-3-3',
    starters,
  };
}

/**
 * Team page data. ESPN's `soccer/all/teams/{id}` sends no CORS header, so
 * browsers block it; the team's schedule endpoint is allowed and carries the
 * team itself plus every competition's events (the league slug comes from them).
 */
export async function fetchFullTeamDetails(teamId) {
  const sched = await fetchTeamScheduleRaw(teamId);
  if (!sched) return null;
  const { team: t, results, fixtures } = sched;
  const leagueSlug = teamLeagueSlug(results, fixtures);

  const squad = await fetchTeamSquad(leagueSlug, teamId).catch(() => []);
  const rawTeam = {
    ...t,
    logos: t.logo ? [{ href: t.logo }] : [],
    defaultLeague: { slug: leagueSlug },
  };
  return {
    team: rawTeam,
    leagueSlug,
    schedule: { events: [...results, ...fixtures] },
    squad,
  };
}

/**
 * A team's results and fixtures (every competition), without the squad.
 * @returns {{ team, results: event[], fixtures: event[] } | null} null for an unknown team
 */
export async function fetchTeamScheduleRaw(teamId) {
  if (!teamId) return null;
  const base = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${teamId}/schedule`;
  const getJson = async (url) => {
    const res = await espnFetch(url);
    if (res.status === 404 || res.status === 400) return null; // no such team: "Team not found"
    if (!res.ok) throw new Error(`ESPN API returned ${res.status}`);
    return res.json();
  };
  const [sched, fix] = await Promise.all([getJson(base), getJson(`${base}?fixture=true`).catch(() => ({ events: [] }))]);
  const t = sched?.team || fix?.team;
  if (!t?.id) return null;
  return { team: t, results: sched?.events || [], fixtures: fix?.events || [] };
}

/** The team's main competition: the most common league in its schedule, ignoring friendlies. */
export function teamLeagueSlug(events = [], fixtures = []) {
  const count = (list) => {
    const n = new Map();
    (list || []).forEach((e) => {
      const slug = e?.league?.slug;
      if (slug && !/friendly/.test(slug)) n.set(slug, (n.get(slug) || 0) + 1);
    });
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  return count(events) || count(fixtures) || 'eng.1';
}
