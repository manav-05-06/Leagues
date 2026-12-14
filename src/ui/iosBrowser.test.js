import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { iosBrowserFromUA, iosVersionFromUA, iosSupportsPush } from './iosBrowser.js';

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const FIREFOX = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/132.0 Mobile/15E148 Safari/605.1.15';
const EDGE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/131.0 Mobile/15E148 Safari/605.1.15';
const INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 340.0.0.22.109';
const FACEBOOK = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0.0.0]';
const WEBVIEW = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const OLD = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.3 Mobile/15E148 Safari/604.1';

describe('iosBrowserFromUA', () => {
  it('tells the browsers apart', () => {
    assert.equal(iosBrowserFromUA(SAFARI), 'safari');
    assert.equal(iosBrowserFromUA(CHROME), 'chrome');
    assert.equal(iosBrowserFromUA(FIREFOX), 'firefox');
    assert.equal(iosBrowserFromUA(EDGE), 'edge');
    assert.equal(iosBrowserFromUA(IPAD_DESKTOP), 'safari');
  });

  it('spots browsers built into other apps', () => {
    assert.equal(iosBrowserFromUA(INSTAGRAM), 'inapp');
    assert.equal(iosBrowserFromUA(FACEBOOK), 'inapp');
    assert.equal(iosBrowserFromUA(WEBVIEW), 'inapp');
  });
});

describe('iosVersionFromUA and iosSupportsPush', () => {
  it('reads the iOS version', () => {
    assert.deepEqual(iosVersionFromUA(SAFARI), [18, 1]);
    assert.deepEqual(iosVersionFromUA(IPAD_DESKTOP), [17, 4]);
    assert.equal(iosVersionFromUA(''), null);
  });

  it('needs iOS 16.4 for push', () => {
    assert.equal(iosSupportsPush([16, 3]), false);
    assert.equal(iosSupportsPush(iosVersionFromUA(OLD)), false);
    assert.equal(iosSupportsPush([16, 4]), true);
    assert.equal(iosSupportsPush([17, 0]), true);
    assert.equal(iosSupportsPush(null), true);
  });
});
