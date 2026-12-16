import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kitBackground, featuredKits } from './kitColors.js';
import { parseHex, contrastRatio } from '../utils/teamColors.js';

const whiteContrast = (hex) => contrastRatio(parseHex(hex), [255, 255, 255]);

test('kitBackground keeps strong kit colours that already pass with white text', () => {
  assert.equal(kitBackground('#011f68'), '#011f68'); // PSG navy
  assert.equal(kitBackground('990000'), '#990000'); // Barcelona, no leading #
});

test('kitBackground darkens light kits until white text passes 4.5:1', () => {
  for (const hex of ['#ffff00', '#ffffff', '#ff5900', '#0081ff']) {
    assert.ok(whiteContrast(kitBackground(hex)) >= 4.5, hex);
  }
});

test('kitBackground gives near-black or missing kits a visible dark grey', () => {
  assert.equal(kitBackground('#000000'), '#3a3a3e');
  assert.equal(kitBackground(null), '#3a3a3e');
  assert.equal(kitBackground('nonsense'), '#3a3a3e');
});

test('featuredKits separates clashing kits using the alternate, then neutral', () => {
  const sabah = { color: '000000' };
  const barca = { color: '990000', altColor: 'ffff00' };
  assert.deepEqual(featuredKits(sabah, barca), { home: '#3a3a3e', away: '#990000' });
  const liv = { color: 'd11317' };
  const mun = { color: 'da020e', altColor: 'ffffff' };
  const kits = featuredKits(liv, mun);
  assert.notEqual(kits.away, kitBackground('da020e'));
  assert.ok(whiteContrast(kits.away) >= 4.5);
});

test('featuredKits: a white kit gives way to the team\'s other colour', () => {
  const red = { color: 'd11317' };
  const spurs = { color: 'ffffff', altColor: '0a1129' };
  assert.equal(featuredKits(red, spurs).away, kitBackground('0a1129'));
  assert.equal(featuredKits(spurs, red).home, kitBackground('0a1129'));
  // Nothing better to use: still the white one, darkened.
  assert.equal(featuredKits(red, { color: 'ffffff' }).away, kitBackground('ffffff'));
});
