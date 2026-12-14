import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifySource, SOURCES, SOURCE_LABELS } from './trafficSource.js';

const own = 'leagues-fb.vercel.app';
const from = (referrer, extra = {}) => classifySource({ referrer, ownHost: own, ...extra });

test('search engines and social sites by their addresses', () => {
  assert.equal(from('https://www.google.com/'), 'google');
  assert.equal(from('https://www.google.co.in/'), 'google');
  assert.equal(from('android-app://com.google.android.googlequicksearchbox/'), 'google');
  assert.equal(from('https://www.bing.com/'), 'search');
  assert.equal(from('https://duckduckgo.com/'), 'search');
  assert.equal(from('https://l.facebook.com/'), 'facebook');
  assert.equal(from('https://t.co/abc'), 'x');
  assert.equal(from('https://x.com/someone'), 'x');
  assert.equal(from('https://www.reddit.com/r/soccer/'), 'reddit');
  assert.equal(from('android-app://com.reddit.frontpage/'), 'reddit');
  assert.equal(from('https://web.whatsapp.com/'), 'whatsapp');
  assert.equal(from('android-app://com.whatsapp/'), 'whatsapp');
  assert.equal(from('https://l.instagram.com/'), 'instagram');
  assert.equal(from('https://t.me/channel'), 'telegram');
  assert.equal(from('https://discord.com/channels/1'), 'discord');
  assert.equal(from('https://www.youtube.com/'), 'youtube');
  assert.equal(from('https://some-blog.example/post'), 'other');
});

test('no referrer, or our own pages, is direct; the installed app is the app', () => {
  assert.equal(from(''), 'direct');
  assert.equal(from(`https://${own}/team/359/arsenal`), 'direct');
  assert.equal(from('', { standalone: true }), 'app');
  assert.equal(from('not a url'), 'other');
});

test('our share links and utm tags win over the referrer', () => {
  assert.equal(from('', { search: '?via=share' }), 'shared');
  assert.equal(from('https://www.google.com/', { search: '?via=share' }), 'shared');
  assert.equal(from('', { search: '?utm_source=reddit' }), 'reddit');
  assert.equal(from('', { search: '?utm_source=newsletter' }), 'other');
  assert.equal(from('', { search: '?via=share', standalone: true }), 'shared');
});

test('every source has a label', () => {
  for (const s of SOURCES) assert.ok(SOURCE_LABELS[s], s);
});
