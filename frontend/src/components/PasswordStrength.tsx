/**
 * Live password requirements checklist.
 *
 * The rules here MUST match src/lib/validation.js exactly. They are
 * duplicated rather than fetched because a checklist that arrives 200ms
 * after you start typing is worse than none — but if you change one,
 * change both. There is a test in test.sh that catches drift by
 * submitting a password the client accepts and the server rejects.
 */

const MIN_LENGTH = 8;
const PASSPHRASE_LENGTH = 15;
const SPECIAL = /[^A-Za-z0-9]/;

export type Check = { id: string; label: string; met: boolean; hint?: string };

export function passwordChecks(password: string): Check[] {
  const p = password ?? '';
  return [
    { id: 'length', label: `At least ${MIN_LENGTH} characters`, met: p.length >= MIN_LENGTH },
    {
      id: 'special',
      label: 'One special character (!@?$ or similar)',
      met: SPECIAL.test(p) || p.length >= PASSPHRASE_LENGTH,
      hint: `or ${PASSPHRASE_LENGTH}+ characters instead`,
    },
  ];
}

export const isPasswordValid = (password: string) =>
  passwordChecks(password).every((c) => c.met);

export default function PasswordStrength({
  password,
  show = true,
}: { password: string; show?: boolean }) {
  const checks = passwordChecks(password);
  const met = checks.filter((c) => c.met).length;

  // Nothing typed yet: show the requirements greyed out rather than
  // hiding them. People should know the rules before they fail them.
  if (!show) return null;

  return (
    <div className="mt-2.5" aria-live="polite">
      {/* Two-segment bar. A percentage meter implies precision the rules
          do not have — this just mirrors the checklist below it. */}
      <div className="flex gap-1.5" aria-hidden="true">
        {checks.map((c) => (
          <span
            key={c.id}
            className={`h-1 flex-1 rounded-full transition-colors duration-200 ${
              c.met ? 'bg-success' : password ? 'bg-oxblood/40' : 'bg-steel/20'
            }`}
          />
        ))}
      </div>

      <ul className="mt-2 space-y-1">
        {checks.map((c) => (
          <li
            key={c.id}
            className={`flex items-start gap-2 text-[13px] transition-colors ${
              c.met ? 'text-success' : password ? 'text-oxblood' : 'text-steel'
            }`}
          >
            <span aria-hidden="true" className="mt-px w-3 shrink-0 text-center">
              {c.met ? '✓' : password ? '✕' : '·'}
            </span>
            <span>
              {c.label}
              {!c.met && c.hint && <span className="text-steel-light"> — {c.hint}</span>}
            </span>
          </li>
        ))}
      </ul>

      <span className="sr-only">
        {met} of {checks.length} password requirements met
      </span>
    </div>
  );
}
