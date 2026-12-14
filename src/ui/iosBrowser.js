/**
 * iPhone and iPad: which browser the page is open in, and which iOS version.
 * Installing to the Home Screen (and so phone notifications) works from Safari,
 * and from Chrome, Edge and Firefox on iOS 16.4+, but not from the browser built
 * into apps like Instagram or Facebook. Pure functions of the user-agent string.
 */

/** 'safari' | 'chrome' | 'edge' | 'firefox' | 'inapp' for an iOS user agent. */
export function iosBrowserFromUA(ua = '') {
  if (/FBAN|FBAV|FBIOS|Instagram|Snapchat|LinkedInApp|Line\/|MicroMessenger|TikTok|musical_ly|Pinterest|Twitter|GSA\//i.test(ua)) return 'inapp';
  if (/CriOS\//.test(ua)) return 'chrome';
  if (/EdgiOS\//.test(ua)) return 'edge';
  if (/FxiOS\//.test(ua)) return 'firefox';
  // Apps that embed a plain web view leave out the "Safari/" token.
  if (!/Safari\//.test(ua)) return 'inapp';
  return 'safari';
}

/** iOS version as [major, minor] (e.g. [17, 4]), or null when the UA doesn't say. */
export function iosVersionFromUA(ua = '') {
  const m = ua.match(/OS (\d+)[._](\d+)/);
  if (m) return [Number(m[1]), Number(m[2])];
  // iPad in desktop mode reports a Mac: the Safari version follows the iOS version.
  const v = ua.match(/Version\/(\d+)\.(\d+)/);
  return v ? [Number(v[1]), Number(v[2])] : null;
}

/** Home Screen web apps can receive push from iOS 16.4. Unknown version: assume yes. */
export function iosSupportsPush(version) {
  if (!version) return true;
  const [major, minor] = version;
  return major > 16 || (major === 16 && minor >= 4);
}
