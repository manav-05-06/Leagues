// Feedback from visitors (the /feedback page), read by the owner on /stats.
// (One function for all of it: Vercel's free plan allows 12, and this is the 12th.)
//
//   POST { action: 'upload', name, size }  -> { pathname, url }: a link the browser
//          can put one attachment to (10 MB at most), straight into Vercel Blob.
//          It can't come through here: a function only accepts 4.5 MB.
//   POST { kind, message, email, page, file: { pathname, name } }  -> saves a message
//   With "Authorization: Bearer <STATS_SECRET>", the owner:
//   GET                  -> { items, files }   newest first; files: can attachments be stored?
//   GET ?file=<id>       -> { url }            a link to the attachment, good for 5 minutes
//   DELETE ?id=<id>      -> deletes a message and its attachment
//
// Messages are kept in Redis for a year. Attachments are in a private Blob store
// and delete themselves after 90 days. Connecting the store in Vercel sets
// BLOB_STORE_ID; the library signs in with the identity token Vercel gives every
// deployment, so there is no Blob secret to keep.
import crypto from 'node:crypto';
import { BlobNotFoundError, del, head, issueSignedToken, presignUrl } from '@vercel/blob';
import { redis, redisPipeline, jsonBody, overDailyLimit } from './push/_lib.js';
import { sameSite, allowedToRead } from './visits.js';
import {
  cleanFeedback, cleanFileName, fileProblem, fileType, isFilePath, newFilePath,
  FILE_KEEP_DAYS, MAX_FILE_BYTES, MESSAGE_KEEP_DAYS,
} from '../src/ui/feedback.js';

export const LIST_KEY = 'feedback:ids';
export const itemKey = (id) => `feedback:item:${id}`;
const DAY_S = 24 * 60 * 60;
const SHOWN = 100;
// Per network: a college's Wi-Fi can have many people behind one address.
export const MESSAGES_PER_IP_DAILY = 50;
export const UPLOADS_PER_IP_DAILY = 20;
// From everyone: the free Blob store holds 1 GB, so nobody can fill it in a day.
export const UPLOADS_DAILY = 50;
const UPLOAD_MS = 15 * 60 * 1000;
const LINK_MS = 5 * 60 * 1000;

export const feedbackDeps = {
  now: () => Date.now(),
  uuid: () => crypto.randomUUID(),
  del, head, issueSignedToken, presignUrl,
};

const fail = (status, message) => Object.assign(new Error(message), { status });
const hasFileStore = () => Boolean(process.env.BLOB_STORE_ID?.trim());
const noAttachments = () => fail(503, 'Attachments aren’t available right now. You can still send your message without one.');

async function startUpload(req, res, body) {
  if (!hasFileStore()) throw noAttachments();
  const problem = fileProblem({ name: body.name, size: Number(body.size) });
  if (problem) throw fail(400, problem);
  const tooMany = fail(429, 'Too many attachments today. You can still send your message without one.');
  if (await overDailyLimit(req, 'feedback-file', UPLOADS_PER_IP_DAILY)) throw tooMany;
  const now = feedbackDeps.now();
  const dayKey = `feedback:uploads:${new Date(now).toISOString().slice(0, 10)}`;
  const [n] = await redisPipeline([['INCR', dayKey], ['EXPIRE', dayKey, DAY_S]]);
  if (Number(n) > UPLOADS_DAILY) throw tooMany;

  const pathname = newFilePath(body.name, feedbackDeps.uuid());
  // Blob itself refuses anything bigger, of another type or at another path.
  const limits = {
    pathname,
    maximumSizeInBytes: MAX_FILE_BYTES,
    allowedContentTypes: [fileType(pathname)],
    validUntil: now + UPLOAD_MS,
  };
  try {
    const signed = await feedbackDeps.issueSignedToken({ ...limits, operations: ['put'] });
    const { presignedUrl } = await feedbackDeps.presignUrl(signed, {
      ...limits, operation: 'put', access: 'private', addRandomSuffix: false, allowOverwrite: false, ttlDays: FILE_KEEP_DAYS,
    });
    return res.status(200).json({ pathname, url: presignedUrl });
  } catch (err) {
    console.error('[feedback] no upload link:', err.message);
    throw noAttachments();
  }
}

/** The attachment as it really is in the store (its size and type aren't taken from the browser). */
async function storedFile(file) {
  if (!isFilePath(file.pathname)) throw fail(400, 'That attachment isn’t valid. Remove it and add it again.');
  try {
    const { size, contentType } = await feedbackDeps.head(file.pathname);
    return { pathname: file.pathname, name: cleanFileName(file.name) || 'attachment', size, type: contentType };
  } catch (err) {
    if (!(err instanceof BlobNotFoundError)) console.error('[feedback] attachment check:', err.message);
    throw fail(400, 'The attachment didn’t arrive. Remove it and add it again.');
  }
}

async function saveMessage(req, res, body) {
  // A box people can't see: only a script fills it in. Let it think it worked.
  if (body.website) return res.status(200).json({ ok: true });
  const { error, value } = cleanFeedback(body);
  if (error) throw fail(400, error);
  if (await overDailyLimit(req, 'feedback', MESSAGES_PER_IP_DAILY)) throw fail(429, 'Too many messages from this network today. Please try again tomorrow.');
  const file = body.file ? await storedFile(body.file) : null;
  const id = feedbackDeps.uuid();
  const at = feedbackDeps.now();
  const item = { id, at, ...value, browser: String(req.headers?.['user-agent'] || '').slice(0, 250), file };
  await redisPipeline([
    ['SET', itemKey(id), JSON.stringify(item), 'EX', MESSAGE_KEEP_DAYS * DAY_S],
    ['ZADD', LIST_KEY, at, id],
    ['ZREMRANGEBYSCORE', LIST_KEY, 0, at - MESSAGE_KEEP_DAYS * DAY_S * 1000],
  ]);
  return res.status(200).json({ ok: true });
}

const readItem = async (id) => {
  const raw = /^[0-9a-f-]{36}$/.test(String(id)) ? await redis('GET', itemKey(id)) : null;
  if (!raw) throw fail(404, 'That message is no longer here.');
  return JSON.parse(raw);
};

async function listMessages(res) {
  const ids = await redis('ZREVRANGE', LIST_KEY, 0, SHOWN - 1);
  const rows = ids?.length ? await redis('MGET', ...ids.map(itemKey)) : [];
  return res.status(200).json({ items: rows.filter(Boolean).map((r) => JSON.parse(r)), files: hasFileStore() });
}

async function fileLink(res, id) {
  const { file } = await readItem(id);
  if (!file) throw fail(404, 'That message has no attachment.');
  try {
    await feedbackDeps.head(file.pathname);
  } catch (err) {
    if (err instanceof BlobNotFoundError) throw fail(404, `The attachment has been deleted (they are kept for ${FILE_KEEP_DAYS} days).`);
    throw err;
  }
  const validUntil = feedbackDeps.now() + LINK_MS;
  const signed = await feedbackDeps.issueSignedToken({ pathname: file.pathname, operations: ['get'], validUntil });
  const { presignedUrl } = await feedbackDeps.presignUrl(signed, { operation: 'get', pathname: file.pathname, access: 'private', validUntil });
  return res.status(200).json({ url: presignedUrl });
}

async function deleteMessage(res, id) {
  const { file } = await readItem(id);
  // The file first: if that fails the message stays, so it can be tried again.
  if (file && hasFileStore()) await feedbackDeps.del(file.pathname);
  await redisPipeline([['DEL', itemKey(id)], ['ZREM', LIST_KEY, id]]);
  return res.status(200).json({ ok: true });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST') {
      if (!sameSite(req)) throw fail(403, 'Not from this site');
      const body = await jsonBody(req);
      return body?.action === 'upload' ? await startUpload(req, res, body) : await saveMessage(req, res, body || {});
    }
    if (req.method === 'GET' || req.method === 'DELETE') {
      if (!allowedToRead(req)) throw fail(401, 'Wrong key');
      if (req.method === 'DELETE') return await deleteMessage(res, req.query?.id);
      return req.query?.file ? await fileLink(res, req.query.file) : await listMessages(res);
    }
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    if (!err.status) console.error('[feedback]', err.message);
    return res.status(err.status || 503).json({ error: err.status ? err.message : 'Feedback isn’t available right now. Please try again in a few minutes.' });
  }
}
