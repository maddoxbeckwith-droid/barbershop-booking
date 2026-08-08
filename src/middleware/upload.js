const crypto = require('crypto');
const multer = require('multer');
const { createClient } = require('@supabase/supabase-js');

/**
 * FILE UPLOADS — Supabase Storage
 *
 * Railway's filesystem is ephemeral: anything written to disk is wiped
 * on every redeploy, which silently destroyed every logo, hero image
 * and staff photo an owner had uploaded. Files now go to a Supabase
 * Storage bucket and the database stores the absolute public URL.
 *
 * Multer keeps the file in memory rather than on disk — we only need
 * the buffer long enough to hand it to Supabase, and the 5MB cap means
 * that is cheap.
 *
 * Object keys are `<kind>/<scope>-<target>-<random>.<ext>`:
 *   - scoped so you can eyeball which shop owns a file
 *   - random suffix so re-uploading never overwrites a file another
 *     row still points at, and so keys are unguessable
 *
 * SECURITY: the client-supplied filename is NEVER used. Trusting it is
 * how you end up with a key that escapes its prefix.
 */

const BUCKET = 'uploads';

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const STORAGE_READY = Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY);

if (!STORAGE_READY) {
  console.error(
    '[upload] SUPABASE_URL / SUPABASE_SERVICE_KEY are not set — image uploads will fail with 503.'
  );
}

// The service key bypasses row-level security, so this client must never
// be handed anything that came from a request body.
const supabase = STORAGE_READY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

const ALLOWED = {
  'image/jpeg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
};

const MAX_BYTES = 5 * 1024 * 1024; // 5MB — a phone photo, not a RAW file

/**
 * Multer instance. `kind` no longer picks a directory — it is passed to
 * putObject at upload time — but the signature is kept so routes read
 * the same as before.
 *
 * @param {'logos'|'staff'|'portfolio'|'hero'} _kind
 */
function uploader(_kind) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_BYTES, files: 10 },
    fileFilter: (req, file, cb) => {
      if (!ALLOWED[file.mimetype]) {
        const err = new Error('Only JPG, PNG, WebP, GIF or AVIF images are allowed');
        err.status = 400;
        return cb(err);
      }
      cb(null, true);
    },
  });
}

/** Build the storage key. Mirrors the old on-disk naming scheme. */
function objectKey(kind, req, file) {
  const ext = ALLOWED[file.mimetype] || '.jpg';
  const scope = (req.tenantId || 'anon').slice(0, 8);
  const target = req.params && req.params.id ? String(req.params.id).slice(0, 8) : null;
  const rand = crypto.randomBytes(8).toString('hex');
  return `${kind}/${[scope, target, rand].filter(Boolean).join('-')}${ext}`;
}

/**
 * Push one in-memory file to the bucket and return its public URL.
 * Throws with .status set so the routes' existing error handling and
 * the central error middleware report something useful.
 *
 * @param {'logos'|'staff'|'portfolio'|'hero'} kind
 * @param {object} req    the request (for tenant/target scoping)
 * @param {object} file   a multer memoryStorage file (.buffer, .mimetype)
 * @returns {Promise<string>} absolute public URL
 */
async function putObject(kind, req, file) {
  if (!supabase) {
    const err = new Error('Image storage is not configured on this server');
    err.status = 503;
    throw err;
  }

  const key = objectKey(kind, req, file);

  const { error } = await supabase.storage.from(BUCKET).upload(key, file.buffer, {
    contentType: file.mimetype,
    // Keys carry 8 random bytes, so a collision means something is
    // wrong — never silently overwrite a file a row still points at.
    upsert: false,
    cacheControl: '604800', // 7 days, matching the old static-file maxAge
  });

  if (error) {
    console.error(`[upload] Supabase rejected ${key}:`, error.message);
    const err = new Error(`Image upload failed: ${error.message}`);
    err.status = 502;
    throw err;
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(key);
  return data.publicUrl;
}

module.exports = { uploader, putObject };
