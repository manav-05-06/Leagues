/**
 * What a feedback message may hold. Shared by the form (src/pages/FeedbackPage.jsx)
 * and the server (api/feedback.js), which checks everything again.
 */

export const KINDS = [
  { id: 'bug', label: 'Something’s broken' },
  { id: 'data', label: 'Wrong score or stat' },
  { id: 'idea', label: 'Idea' },
  { id: 'other', label: 'Something else' },
];
const KIND_IDS = new Set(KINDS.map((k) => k.id));
export const kindLabel = (id) => KINDS.find((k) => k.id === id)?.label || 'Something else';

export const MIN_MESSAGE = 5;
export const MAX_MESSAGE = 3000;
export const MAX_EMAIL = 200;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Attachments delete themselves after this long, messages after a year (said on the privacy page). */
export const FILE_KEEP_DAYS = 90;
export const MESSAGE_KEEP_DAYS = 365;

// By extension: browsers leave the type empty for some files (HEIC on Windows).
// Nothing that can run code when opened (no SVG or HTML).
const TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  heic: 'image/heic', heif: 'image/heif',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  pdf: 'application/pdf', txt: 'text/plain',
};
export const FILE_ACCEPT = Object.keys(TYPES).map((ext) => `.${ext}`).join(',');

const extension = (name) => String(name || '').match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() || '';
/** The content type a file is stored with, or null when that kind of file isn't accepted. */
export const fileType = (name) => (Object.hasOwn(TYPES, extension(name)) ? TYPES[extension(name)] : null);

export function formatBytes(n) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Why a chosen file can't be attached, or '' when it can. */
export function fileProblem(file) {
  if (!fileType(file?.name)) return 'That kind of file can’t be attached. Use a photo, a screenshot, a video (MP4, MOV, WebM), a PDF or a text file.';
  if (!(file.size > 0)) return 'That file is empty.';
  if (file.size > MAX_FILE_BYTES) return `That file is ${formatBytes(file.size)}. The limit is 10 MB.`;
  return '';
}

export const emailLooksRight = (s) => s.length <= MAX_EMAIL && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(s);

// Drops control characters (new lines and tabs stay when `lines`).
const clean = (s, max, lines = false) => [...String(s ?? '')]
  .filter((ch) => (ch >= ' ' && ch !== '\u007f') || (lines && (ch === '\n' || ch === '\t')))
  .join('').trim().slice(0, max);

/** One of our own page addresses ("/match/401/…"), or ''. */
export const cleanPage = (s) => (/^\/(?!\/)/.test(String(s ?? '')) ? clean(String(s).split(/[?#]/)[0], 200) : '');
export const cleanFileName = (s) => clean(String(s ?? '').split(/[\\/]/).pop(), 120);

/** A message from the form → what is stored, or { error } to show. */
export function cleanFeedback(body) {
  const message = clean(body?.message, MAX_MESSAGE, true);
  if (message.length < MIN_MESSAGE) return { error: 'Please write a few words about it.' };
  const email = clean(body?.email, MAX_EMAIL + 1);
  if (email && !emailLooksRight(email)) return { error: 'That email address doesn’t look right.' };
  return { value: { kind: KIND_IDS.has(body?.kind) ? body.kind : 'other', message, email, page: cleanPage(body?.page) } };
}

const FILE_PATH = /^feedback\/[0-9a-f-]{36}\.([a-z0-9]{2,4})$/;
/** Where an attachment is stored: a name nobody can guess, keeping the extension. */
export const newFilePath = (name, uuid) => `feedback/${uuid}.${extension(name)}`;
export const isFilePath = (p) => FILE_PATH.test(String(p)) && Boolean(fileType(p));
