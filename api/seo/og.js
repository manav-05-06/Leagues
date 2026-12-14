import './_require-shim.js';
import React from 'react';
import { ImageResponse } from "@vercel/og";
import fs from "node:fs";
import path from "node:path";
import { matchFromSummary, playerFromEspn } from "../../src/seo/normalize.js";
import { scorerLines, winPercents, predictionHeadline, playerStatTiles, surestPicks } from "../../src/seo/ogData.js";
import { darkCrest } from "../../src/ui/crest.js";
import { LEAGUE_SEO_DATA, fromUrlName, COVERED_LEAGUES } from "../../src/seo/leagues.js";
import { isValidEspnId, resolveSiteUrl } from "../../src/seo/site.js";
import { espnGet } from "./_espn.js";
const config = {
  runtime: "nodejs"
};
const USER_AGENT = "LeaguesMatchAnalytics/1.0 (Educational open analytics platform)";
// The site's address as shown on share images, e.g. "leagues-fb.vercel.app".
// Same source as canonical links: SITE_URL, else Vercel's production domain.
function siteHost() {
  return resolveSiteUrl(process.env).replace(/^https?:\/\//, "");
}
function darkenColor(hex, factor = 0.4) {
  if (!hex) return "#0d1319";
  let c = hex.replace(/^#/, "");
  if (c.length === 3) c = c.split("").map((x) => x + x).join("");
  const num = parseInt(c, 16);
  if (isNaN(num)) return "#0d1319";
  const r = Math.round((num >> 16 & 255) * factor);
  const g = Math.round((num >> 8 & 255) * factor);
  const b = Math.round((num & 255) * factor);
  return `rgb(${r}, ${g}, ${b})`;
}
async function loadLogoDataUrl(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(2e3)
    });
    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const contentType = res.headers.get("content-type") || "image/png";
    return `data:${contentType};base64,${buffer.toString("base64")}`;
  } catch {
    return null;
  }
}
const h = React.createElement;

/** "⚽ Matchday Arena" in the corner of every card. */
function brandMark(size) {
  return h("div", { style: { display: "flex", alignItems: "center", gap: 10 } },
    h("span", { style: { fontSize: size } }, "\u26BD"),
    h("span", { style: { fontSize: size, fontWeight: 800, color: "#00ff87" } }, "Matchday Arena"));
}

/** "xG 3.8 – 0.8" for a covered match, or null if the analytics API is slow or down. */
async function loadXgText(matchId) {
  const analyticsUrl = process.env.ANALYTICS_API_URL;
  if (!analyticsUrl) return null;
  try {
    const xgRes = await fetch(`${analyticsUrl}/matches/${matchId}/analytics`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(1200)
    });
    if (!xgRes.ok) return null;
    const xg = (await xgRes.json())?.xg;
    return Number.isFinite(xg?.home) && Number.isFinite(xg?.away) ? `xG ${xg.home.toFixed(1)} \u2013 ${xg.away.toFixed(1)}` : null;
  } catch {
    return null;
  }
}

/**
 * The model's win chances for an upcoming match, as { home, draw, away } percentages,
 * or null. Asked through the site's own /api/analytics route, which the CDN caches.
 */
async function loadPrediction(parsed) {
  const params = new URLSearchParams({ league: parsed.league.espnSlug, home_id: parsed.home.id, away_id: parsed.away.id });
  try {
    const res = await fetch(`${resolveSiteUrl(process.env)}/api/analytics/predict/prematch?${params}`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(2500)
    });
    if (!res.ok) return null;
    return winPercents((await res.json())?.win_probability);
  } catch {
    return null;
  }
}

/** The three surest picks this week: [{ pct, label: "Real Madrid to win", match: "v Osasuna, Sun" }]. */
async function loadWeekPicks() {
  try {
    const res = await fetch(`${resolveSiteUrl(process.env)}/api/analytics/predict/week?days=7`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(4000)
    });
    if (!res.ok) return [];
    const { matches = [] } = await res.json();
    return surestPicks(matches, 3);
  } catch {
    return [];
  }
}

// Home, draw and away in the prediction bar (checked for colour-blind contrast on dark).
const PRED_COLORS = { home: "#338ced", draw: "#64748b", away: "#e76624" };

/** "Model prediction: Real Madrid favourites" with a three-part bar and the percentages. */
function predictionBlock(pct, parsed) {
  const parts = [["home", parsed.home.name], ["draw", "Draw"], ["away", parsed.away.name]];
  return h("div", { style: { display: "flex", flexDirection: "column", gap: 10 } },
    h("div", { style: { display: "flex", alignItems: "baseline", gap: 12 } },
      h("span", { style: { fontSize: 22, letterSpacing: "2px", textTransform: "uppercase", color: "#94a3b8", fontWeight: 700 } }, "Model prediction"),
      h("span", { style: { fontSize: 28, fontWeight: 800, color: "#ffffff" } }, predictionHeadline(pct, parsed.home.name, parsed.away.name))),
    h("div", { style: { display: "flex", width: "100%", height: 18, gap: 4 } },
      ...parts.filter(([key]) => pct[key] > 0).map(([key]) => h("div", { style: { display: "flex", width: `${pct[key]}%`, height: 18, borderRadius: 4, background: PRED_COLORS[key] } }))),
    h("div", { style: { display: "flex", justifyContent: "space-between" } },
      ...parts.map(([key, label]) => h("div", { style: { display: "flex", alignItems: "center", gap: 8 } },
        h("div", { style: { display: "flex", width: 14, height: 14, borderRadius: 7, background: PRED_COLORS[key] } }),
        h("span", { style: { fontSize: 24, color: "#e2e8f0", fontWeight: 700 } }, `${label} ${pct[key]}%`)))));
}

let fontBuffer = null;
function getFont() {
  if (!fontBuffer) {
    const fontPath = path.join(process.cwd(), "api", "seo", "fonts", "BarlowSemiCondensed-Bold.ttf");
    if (fs.existsSync(fontPath)) {
      fontBuffer = fs.readFileSync(fontPath);
    }
  }
  return fontBuffer;
}
async function handler(req, res) {
  const font = getFont();
  const fontOptions = font ? [
    {
      name: "Barlow Semi Condensed",
      data: font,
      weight: 700,
      style: "normal"
    }
  ] : [];
  const { kind: requestedKind = "site", file = "default" } = req.query;
  const cleanId = String(file).replace(/\.png$/, "");
  const kind = ["match", "team", "player"].includes(requestedKind) && !isValidEspnId(cleanId) ? "site" : requestedKind;
  let cacheHeader = "public, s-maxage=86400, stale-while-revalidate=86400";
  let jsxElement;
  try {
    if (kind === "match") {
      const summaryUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${cleanId}`;
      const summaryRes = await espnGet(summaryUrl, { req });
      if (!summaryRes.ok) {
        throw new Error("Match not found");
      }
      const parsed = matchFromSummary(summaryRes.data);
      if (!parsed) throw new Error("Could not parse match");
      const isLive = parsed.status === "live";
      const isFinished = parsed.status === "finished";
      const covered = COVERED_LEAGUES.includes(parsed.league.espnSlug);
      if (isFinished) {
        cacheHeader = "public, s-maxage=604800, immutable";
      } else if (isLive) {
        cacheHeader = "public, s-maxage=60";
      } else {
        cacheHeader = "public, s-maxage=3600";
      }
      const homeColor = darkenColor(parsed.home.color || "1e293b");
      const awayColor = darkenColor(parsed.away.color || "0f172a");
      const [homeLogoData, awayLogoData, xgText, prediction] = await Promise.all([
        loadLogoDataUrl(parsed.home.logo),
        loadLogoDataUrl(parsed.away.logo),
        covered && (isFinished || isLive) ? loadXgText(cleanId) : null,
        covered && !isFinished && !isLive ? loadPrediction(parsed) : null,
      ]);
      // Upcoming match whose prediction didn't load (the analytics API may be waking
      // up): keep this image only briefly, so the next request can add it.
      if (covered && !isFinished && !isLive && !prediction) cacheHeader = "public, s-maxage=300";

      let statusLine = "UPCOMING";
      let kickoffTime = "";
      if (isLive) {
        statusLine = `LIVE \xB7 ${parsed.minute || "In Progress"}`;
      } else if (isFinished) {
        statusLine = "FULL TIME";
      } else if (parsed.kickoff) {
        const d = new Date(parsed.kickoff);
        const timeZone = parsed.league.timeZone || "UTC";
        statusLine = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone });
        kickoffTime = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone, timeZoneName: "short" });
      }
      const played = isFinished || isLive;
      const homeScorers = played ? scorerLines(parsed.goals, "home", 5) : [];
      const awayScorers = played ? scorerLines(parsed.goals, "away", 5) : [];
      const anyScorers = homeScorers.length + awayScorers.length > 0;
      const logoSize = anyScorers || prediction ? 150 : 200;

      const teamColumn = (team, logoData, scorers) => h(
        "div",
        { style: { display: "flex", flexDirection: "column", alignItems: "center", width: 360 } },
        logoData
          ? h("img", { src: logoData, alt: team.name, width: logoSize, height: logoSize, style: { objectFit: "contain" } })
          : h("div", { style: { width: logoSize - 20, height: logoSize - 20, borderRadius: logoSize, background: "#1e293b", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 40, fontWeight: 700 } }, team.short || "FC"),
        h("span", { style: { fontSize: 34, fontWeight: 700, marginTop: 14, textAlign: "center", maxWidth: 350, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } }, team.name),
        scorers.length > 0 && h(
          "div",
          { style: { display: "flex", flexDirection: "column", alignItems: "center", marginTop: 8 } },
          ...scorers.map((line) => h("span", { style: { fontSize: 22, color: "#cbd5e1", lineHeight: 1.35, maxWidth: 350, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } }, line))
        )
      );

      const centre = played
        ? h(
          "div",
          { style: { display: "flex", flexDirection: "column", alignItems: "center", padding: "0 12px" } },
          h("div", { style: { display: "flex", alignItems: "center", fontSize: 120, fontWeight: 800, color: "#ffffff", lineHeight: 1 } },
            h("span", null, String(parsed.home.score)),
            h("span", { style: { margin: "0 22px", opacity: 0.5 } }, "-"),
            h("span", null, String(parsed.away.score))),
          xgText && h("div", { style: { display: "flex", fontSize: 26, color: "#00f2fe", background: "rgba(0, 242, 254, 0.1)", padding: "6px 20px", borderRadius: 20, marginTop: 14, fontWeight: 700 } }, xgText)
        )
        : h(
          "div",
          { style: { display: "flex", flexDirection: "column", alignItems: "center", padding: "0 12px" } },
          h("span", { style: { fontSize: 72, fontWeight: 800, color: "rgba(255, 255, 255, 0.4)", lineHeight: 1 } }, "VS"),
          kickoffTime && h("span", { style: { fontSize: 30, fontWeight: 700, color: "#e2e8f0", marginTop: 14 } }, kickoffTime)
        );

      jsxElement = h(
        "div",
        {
          style: {
            height: "100%",
            width: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "44px 64px",
            background: `linear-gradient(135deg, ${homeColor} 0%, #06090e 50%, ${awayColor} 100%)`,
            fontFamily: font ? "Barlow Semi Condensed" : "sans-serif",
            color: "#f8fafc"
          }
        },
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
          h("span", { style: { fontSize: 26, letterSpacing: "1px", textTransform: "uppercase", color: "#94a3b8", fontWeight: 700 } }, parsed.league.name),
          h("span", { style: { fontSize: 24, letterSpacing: "2px", textTransform: "uppercase", color: isLive ? "#ff3366" : "#00ff87", fontWeight: 700 } }, statusLine)),
        h("div", { style: { display: "flex", alignItems: "flex-start", justifyContent: "space-between" } },
          teamColumn(parsed.home, homeLogoData, homeScorers),
          h("div", { style: { display: "flex", alignSelf: "stretch", alignItems: "center", paddingBottom: anyScorers ? 40 : 0 } }, centre),
          teamColumn(parsed.away, awayLogoData, awayScorers)),
        prediction ? predictionBlock(prediction, parsed) : h("div", { style: { display: "flex" } }),
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid rgba(255, 255, 255, 0.12)", paddingTop: 14 } },
          h("span", { style: { fontSize: 20, color: "#94a3b8" } }, parsed.venue?.name || ""),
          brandMark(24))
      );
    } else if (kind === "player") {
      const playerRes = await espnGet(`https://site.api.espn.com/apis/common/v3/sports/soccer/all/athletes/${cleanId}`, { req });
      const player = playerRes.ok ? playerFromEspn(playerRes.data) : null;
      if (!player?.name) throw new Error("Player not found");
      cacheHeader = "public, s-maxage=86400, stale-while-revalidate=86400";
      const [photoData, crestData] = await Promise.all([
        loadLogoDataUrl(player.photo),
        loadLogoDataUrl(player.team?.logo ? darkCrest(player.team.logo) : "")
      ]);
      const tiles = playerStatTiles(player);
      const initials = player.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
      const facts = [player.position, player.nationality, player.age != null ? `Age ${player.age}` : ""].filter(Boolean).join(" \xB7 ");
      jsxElement = h(
        "div",
        {
          style: {
            height: "100%",
            width: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "48px 64px",
            background: "linear-gradient(135deg, #12303a 0%, #06090e 60%, #0b1a12 100%)",
            fontFamily: font ? "Barlow Semi Condensed" : "sans-serif",
            color: "#f8fafc"
          }
        },
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
          h("span", { style: { fontSize: 24, letterSpacing: "1px", textTransform: "uppercase", color: "#94a3b8", fontWeight: 700 } }, player.statsLabel ? `${player.statsLabel} season` : "Player profile"),
          brandMark(24)),
        h("div", { style: { display: "flex", alignItems: "center", gap: 48 } },
          photoData
            ? h("div", { style: { display: "flex", width: 300, height: 300, borderRadius: 150, background: "rgba(255, 255, 255, 0.08)", overflow: "hidden", alignItems: "flex-end", justifyContent: "center", flexShrink: 0 } },
              h("img", { src: photoData, alt: player.name, width: 300, height: 218, style: { objectFit: "cover" } }))
            // ESPN has no photo for most footballers: the club crest, else initials.
            : h("div", { style: { display: "flex", width: 280, height: 280, borderRadius: 140, background: "rgba(255, 255, 255, 0.06)", border: "2px solid rgba(255, 255, 255, 0.1)", alignItems: "center", justifyContent: "center", fontSize: 88, fontWeight: 800, color: "#94a3b8", flexShrink: 0 } },
              crestData ? h("img", { src: crestData, alt: "", width: 190, height: 190, style: { objectFit: "contain" } }) : initials),
          h("div", { style: { display: "flex", flexDirection: "column", flex: 1 } },
            h("span", { style: { fontSize: player.name.length > 20 ? 58 : 70, fontWeight: 800, lineHeight: 1.05 } }, player.name),
            player.team?.name && h("div", { style: { display: "flex", alignItems: "center", gap: 12, marginTop: 14 } },
              crestData && photoData && h("img", { src: crestData, alt: "", width: 40, height: 40, style: { objectFit: "contain" } }),
              h("span", { style: { fontSize: 30, fontWeight: 700, color: "#e2e8f0" } }, player.team.name)),
            facts && h("span", { style: { fontSize: 24, color: "#94a3b8", marginTop: 8 } }, facts),
            tiles.length > 0 && h("div", { style: { display: "flex", gap: 16, marginTop: 28 } },
              ...tiles.map((t) => h("div", { style: { display: "flex", flexDirection: "column", alignItems: "center", minWidth: 130, padding: "12px 20px", borderRadius: 16, background: "rgba(255, 255, 255, 0.07)" } },
                h("span", { style: { fontSize: 54, fontWeight: 800, lineHeight: 1, color: "#ffffff" } }, t.value),
                h("span", { style: { fontSize: 20, letterSpacing: "1px", textTransform: "uppercase", color: "#94a3b8", marginTop: 6 } }, t.label)))))),
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid rgba(255, 255, 255, 0.12)", paddingTop: 14 } },
          h("span", { style: { fontSize: 20, color: "#94a3b8" } }, "Season stats, compare with any player"),
          h("span", { style: { fontSize: 22, color: "#00ff87", fontWeight: 700 } }, siteHost()))
      );
    } else if (kind === "team") {
      const teamUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${cleanId}`;
      const teamRes = await espnGet(teamUrl, { req });
      const teamData = teamRes.ok ? teamRes.data : null;
      const team = teamData?.team || teamData || {};
      const teamColor = darkenColor(team.color || "101720");
      const logoData = await loadLogoDataUrl(team.logos?.[0]?.href);
      jsxElement = /* @__PURE__ */ React.createElement(
        "div",
        {
          style: {
            height: "100%",
            width: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "56px 64px",
            background: `linear-gradient(135deg, ${teamColor} 0%, #06090e 100%)`,
            fontFamily: font ? "Barlow Semi Condensed" : "sans-serif",
            color: "#f8fafc"
          }
        },
        /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "flex-end" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 8 } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: 24 } }, "\u26BD"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: 24, fontWeight: 800, color: "#00ff87" } }, "Matchday Arena"))),
        /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 48 } }, logoData ? /* @__PURE__ */ React.createElement("img", { src: logoData, alt: team.displayName, width: 260, height: 260, style: { objectFit: "contain" } }) : /* @__PURE__ */ React.createElement("div", { style: { width: 220, height: 220, borderRadius: 110, background: "#1e293b", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 64, fontWeight: 700 } }, team.abbreviation || "FC"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: 64, fontWeight: 800, lineHeight: 1.1, marginBottom: 16 } }, team.displayName || "Football Club"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: 28, color: "#94a3b8" } }, team.standingSummary || "Squad, fixtures & results"))),
        /* @__PURE__ */ React.createElement("div", { style: { fontSize: 20, color: "#64748b" } }, "Full fixtures, results, standings and squad breakdown.")
      );
    } else if (kind === "league") {
      const espnSlug = fromUrlName(cleanId) || cleanId;
      const leagueInfo = LEAGUE_SEO_DATA[espnSlug] || { name: "Competition" };
      jsxElement = /* @__PURE__ */ React.createElement(
        "div",
        {
          style: {
            height: "100%",
            width: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "56px 64px",
            background: "linear-gradient(135deg, #0a1c13 0%, #050b07 100%)",
            fontFamily: font ? "Barlow Semi Condensed" : "sans-serif",
            color: "#f8fafc"
          }
        },
        /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "flex-end" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 8 } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: 24 } }, "\u26BD"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: 24, fontWeight: 800, color: "#00ff87" } }, "Matchday Arena"))),
        /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: 32, letterSpacing: "2px", textTransform: "uppercase", color: "#00ff87", fontWeight: 700, marginBottom: 12 } }, "League hub"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: 72, fontWeight: 900, lineHeight: 1.1, marginBottom: 20 } }, leagueInfo.name), /* @__PURE__ */ React.createElement("span", { style: { fontSize: 28, color: "#94a3b8" } }, "Live scores, fixtures, expected goals (xG) & standings")),
        /* @__PURE__ */ React.createElement("div", { style: { fontSize: 20, color: "#64748b" } }, "Covering 19 global football competitions with open match analytics.")
      );
    } else if (kind === "site" && cleanId === "predictions") {
      // This week's predictions: the surest picks, if the analytics API answers in time.
      const picks = await loadWeekPicks();
      cacheHeader = picks.length ? "public, s-maxage=3600, stale-while-revalidate=86400" : "public, s-maxage=300";
      jsxElement = h(
        "div",
        {
          style: {
            height: "100%",
            width: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "48px 64px",
            background: "linear-gradient(135deg, #0b2a3f 0%, #06090e 55%, #3a1a08 100%)",
            fontFamily: font ? "Barlow Semi Condensed" : "sans-serif",
            color: "#f8fafc"
          }
        },
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
          h("span", { style: { fontSize: 26, letterSpacing: "2px", textTransform: "uppercase", color: "#94a3b8", fontWeight: 700 } }, "Model predictions \xB7 next 7 days"),
          brandMark(24)),
        h("div", { style: { display: "flex", flexDirection: "column" } },
          h("span", { style: { fontSize: 76, fontWeight: 900, lineHeight: 1.05 } }, "This week\u2019s predictions"),
          picks.length
            ? h("div", { style: { display: "flex", flexDirection: "column", gap: 10, marginTop: 24 } },
              ...picks.map((p) => h("div", { style: { display: "flex", alignItems: "center", gap: 16 } },
                h("span", { style: { display: "flex", minWidth: 92, justifyContent: "center", padding: "4px 12px", borderRadius: 8, background: "#338ced", fontSize: 28, fontWeight: 800 } }, `${p.pct}%`),
                h("span", { style: { fontSize: 32, fontWeight: 700 } }, p.label),
                h("span", { style: { fontSize: 26, color: "#94a3b8" } }, p.match))))
            : h("span", { style: { fontSize: 32, color: "#cbd5e1", marginTop: 20 } }, "Premier League, La Liga, Serie A, Bundesliga, Ligue 1 & Champions League")),
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid rgba(255, 255, 255, 0.12)", paddingTop: 14 } },
          h("span", { style: { fontSize: 22, color: "#94a3b8" } }, "Win chances, the reasons why, and our accuracy"),
          h("span", { style: { fontSize: 22, color: "#00ff87", fontWeight: 700 } }, siteHost()))
      );
    } else {
      jsxElement = /* @__PURE__ */ React.createElement(
        "div",
        {
          style: {
            height: "100%",
            width: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "64px",
            background: "linear-gradient(135deg, #04140b 0%, #020704 100%)",
            fontFamily: font ? "Barlow Semi Condensed" : "sans-serif",
            color: "#f8fafc"
          }
        },
        /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 14 } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: 38 } }, "\u26BD"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: 38, fontWeight: 900, color: "#00ff87" } }, "Matchday Arena")),
        /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: 68, fontWeight: 900, lineHeight: 1.1, color: "#ffffff", marginBottom: 20 } }, "Live Football Scores, xG & Match Analytics"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: 30, color: "#94a3b8" } }, "Live scores \xB7 Expected Goals (xG) \xB7 Tactics board \xB7 2D Replays")),
        /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid rgba(255, 255, 255, 0.1)", paddingTop: 20 } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: 22, color: "#64748b" } }, "Premier League, La Liga, Serie A, Bundesliga, Ligue 1 & Champions League"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: 22, color: "#00ff87", fontWeight: 700 } }, siteHost()))
      );
    }
    const imageResponse = new ImageResponse(jsxElement, {
      width: 1200,
      height: 675,
      fonts: fontOptions
    });
    const imageBuffer = await imageResponse.arrayBuffer();
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", cacheHeader);
    res.status(200).send(Buffer.from(imageBuffer));
  } catch (err) {
    res.status(500).send(`Image generation failed: ${err.message}`);
  }
}
export {
  config,
  handler as default
};
