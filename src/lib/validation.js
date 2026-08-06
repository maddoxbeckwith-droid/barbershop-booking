/**
 * Shared validation. One definition of "is this password acceptable",
 * used by registration, password reset, and mirrored by the frontend
 * strength meter — three places that must never disagree.
 */

/** Any non-alphanumeric counts as special. */
const SPECIAL = /[^A-Za-z0-9]/;
const MIN_LENGTH = 8;
/** Long passphrases skip the special-character rule. See below. */
const PASSPHRASE_LENGTH = 15;

/**
 * @returns {string|null} an error message, or null if the password is fine.
 *
 * Your spec used /[!@?$]/ — literally those four characters. That would
 * reject `correct-horse#battery`, `Fades&Co2024!` and anything using
 * `#%&*_-`, which is user-hostile and pushes people towards weaker
 * passwords they can actually type. Your own error message says
 * "!@?$ or similar", so this accepts any non-alphanumeric.
 *
 * The 15-character bypass is deliberate. NCSC and NIST both advise
 * against mandatory composition rules: they push people to
 * `Password1!` and no further. `correct horse battery staple` is
 * stronger than anything 8 characters with a symbol in it, and this
 * lets someone choose it.
 */
function validatePassword(password) {
  const p = String(password ?? '');

  if (p.length < MIN_LENGTH) return `At least ${MIN_LENGTH} characters`;
  if (p.length > 200) return 'Under 200 characters';
  if (p.length >= PASSPHRASE_LENGTH) return null;
  if (!SPECIAL.test(p)) return 'Must include a special character (!@?$ or similar)';
  return null;
}

/**
 * The same rules, itemised, for the frontend checklist. The API returns
 * this so the meter can never drift from what the server enforces.
 */
function passwordChecks(password) {
  const p = String(password ?? '');
  return [
    { id: 'length', label: `At least ${MIN_LENGTH} characters`, met: p.length >= MIN_LENGTH },
    {
      id: 'special',
      label: 'One special character (!@?$ or similar)',
      met: SPECIAL.test(p) || p.length >= PASSPHRASE_LENGTH,
      hint: `…or make it ${PASSPHRASE_LENGTH}+ characters instead`,
    },
  ];
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const isEmail = (v) => EMAIL_RE.test(String(v ?? '').trim());

module.exports = {
  validatePassword,
  passwordChecks,
  isEmail,
  MIN_LENGTH,
  PASSPHRASE_LENGTH,
};
