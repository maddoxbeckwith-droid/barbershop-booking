const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

/**
 * FILE UPLOADS
 *
 * Disk storage, not S3. A barbershop uploads maybe 40 photos in its
 * lifetime; paying for object storage and a signing flow to handle that
 * is work you do not get back. When a customer outgrows it, swap the
 * storage engine here and nothing else changes.
 *
 * Filenames are `<ownerId-ish scope>-<random>.<ext>`:
 *   - scoped so you can eyeball which shop owns a file
 *   - random suffix so re-uploading never overwrites a file another
 *     row still points at, and so filenames are unguessable
 *
 * SECURITY: the client-supplied filename is NEVER used. Trusting it is
 * how you end up serving `../../server.js` or an .html file that runs
 * script in your own origin.
 */

const UPLOAD_ROOT = path.join(__dirname, '..', '..', 'public', 'uploads');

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
 * @param {'logos'|'staff'|'portfolio'|'hero'} kind  subfolder to write into
 */
function uploader(kind) {
  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(UPLOAD_ROOT, kind)),
    filename: (req, file, cb) => {
      const ext = ALLOWED[file.mimetype] || '.jpg';
      // req.tenantId is set by requireOwner, which MUST run before multer.
      const scope = (req.tenantId || 'anon').slice(0, 8);
      const target = (req.params && req.params.id ? String(req.params.id).slice(0, 8) : null);
      const rand = crypto.randomBytes(8).toString('hex');
      cb(null, [scope, target, rand].filter(Boolean).join('-') + ext);
    },
  });

  return multer({
    storage,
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

/** DB stores this; the frontend prefixes it with the API base URL. */
function publicPath(kind, filename) {
  return `/uploads/${kind}/${filename}`;
}

module.exports = { uploader, publicPath, UPLOAD_ROOT, MAX_BYTES };
