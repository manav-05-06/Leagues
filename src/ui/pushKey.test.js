import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameKey } from '../push.js';

const KEY = 'BKZE-DkY2PvjiEuWvsH7GEIoF9gJ-CSUpu7-uNCFcUiTiNdj31lEjkzVxCyZoyIUDAIP6gWgFvt0FR9IJbStS2E';
const bytes = (b64) => Uint8Array.from(Buffer.from(b64, 'base64url'));

test('sameKey spots a subscription made with an older server key', () => {
  assert.equal(sameKey({ options: { applicationServerKey: bytes(KEY).buffer } }, KEY), true);
  const old = bytes(KEY); old[5] ^= 1;
  assert.equal(sameKey({ options: { applicationServerKey: old.buffer } }, KEY), false);
  assert.equal(sameKey({ options: {} }, KEY), true); // browser doesn't say: keep it
});
