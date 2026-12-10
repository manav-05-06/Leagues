import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { darkCrest, lightCrest, sizedLogo, withSizedLogos } from './crest.js';

const SPURS = 'https://a.espncdn.com/i/teamlogos/soccer/500/367.png';
afterEach(() => { delete globalThis.window; });

test('on the server: full-size dark crests (share images, search data)', () => {
  assert.equal(darkCrest(SPURS), 'https://a.espncdn.com/i/teamlogos/soccer/500-dark/367.png');
  assert.equal(sizedLogo(SPURS), SPURS);
});

test('in the browser: resized through ESPN’s image resizer', () => {
  globalThis.window = {};
  assert.equal(darkCrest(SPURS), 'https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500-dark/367.png&w=128&h=128');
  assert.equal(darkCrest(SPURS, 192), 'https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500-dark/367.png&w=192&h=192');
  assert.equal(sizedLogo('https://a.espncdn.com/i/leaguelogos/soccer/500-dark/23.png', 64),
    'https://a.espncdn.com/combiner/i?img=/i/leaguelogos/soccer/500-dark/23.png&w=64&h=64');
  assert.equal(sizedLogo('https://a.espncdn.com/i/teamlogos/countries/500/per.png'),
    'https://a.espncdn.com/combiner/i?img=/i/teamlogos/countries/500/per.png&w=128&h=128', 'national teams');
  // Already resized, other hosts, empty values: unchanged.
  const resized = darkCrest(SPURS);
  assert.equal(sizedLogo(resized), resized);
  assert.equal(sizedLogo('https://example.com/i/teamlogos/soccer/500/1.png'), 'https://example.com/i/teamlogos/soccer/500/1.png');
  assert.equal(darkCrest(''), '');
  assert.equal(darkCrest(null), null);
  // The broken-image fallback (main.jsx) still finds the normal crest.
  assert.equal(lightCrest(resized), 'https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/367.png&w=128&h=128');
});

test('withSizedLogos: server-built matches get small logos in the browser', () => {
  const dark = 'https://a.espncdn.com/i/teamlogos/soccer/500-dark/367.png';
  const m = { id: '1', leagueLogo: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/23.png',
    homeTeam: { name: 'Spurs', logo: dark, logoUrl: dark }, awayTeam: { name: 'X', logo: null } };
  assert.equal(withSizedLogos(m), m, 'unchanged on the server');
  globalThis.window = {};
  const out = withSizedLogos(m);
  assert.match(out.homeTeam.logo, /combiner\/i\?img=\/i\/teamlogos\/soccer\/500-dark\/367\.png&w=128/);
  assert.equal(out.homeTeam.logoUrl, out.homeTeam.logo);
  assert.equal(out.awayTeam.logo, null);
  assert.match(out.leagueLogo, /leaguelogos.*&w=64&h=64$/);
  assert.equal(out.homeTeam.name, 'Spurs');
});
