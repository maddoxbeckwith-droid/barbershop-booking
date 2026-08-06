#!/usr/bin/env bash
# =============================================================
# VERIFY THE MERGE — run BEFORE you commit, not after
#
#   chmod +x verify-merge.sh && ./verify-merge.sh
#
# Checks three things, in the order they can go wrong:
#
#   1. No conflict markers left anywhere
#   2. Every feature from BOTH branches is still present
#   3. It actually compiles — backend syntax + frontend build
#
# Step 2 is the one that matters. A merge can resolve cleanly, compile
# perfectly, and have silently dropped half of one branch — the marker
# checks below are the only thing that catches it.
# =============================================================
set -uo pipefail

PASS=0; FAIL=0
green() { printf '\033[32m%s\033[0m\n' "$1"; }
red()   { printf '\033[31m%s\033[0m\n' "$1"; }
dim()   { printf '\033[2m%s\033[0m\n' "$1"; }

ok()  { printf '  \033[32mPASS\033[0m  %s\n' "$1"; PASS=$((PASS+1)); }
bad() { printf '  \033[31mFAIL\033[0m  %s\n' "$1"; FAIL=$((FAIL+1)); }

# has <description> <file> <grep-pattern>
has() {
  if [ ! -f "$2" ]; then bad "$1 — file missing: $2"; return; fi
  if grep -q "$3" "$2" 2>/dev/null; then ok "$1"; else bad "$1 — not found in $2"; fi
}

echo "=============================================="
echo "   MERGE VERIFICATION  dev -> main"
echo "=============================================="

# -------------------------------------------------------------
echo ""
echo "1. Conflict markers"
# -------------------------------------------------------------
# Written as a variable so this script does not match itself.
MARK='^<<<<<<< \|^>>>>>>> \|^=======$'
LEFT=$(grep -rIl "$MARK" . \
        --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist \
        --exclude=verify-merge.sh 2>/dev/null || true)
if [ -z "$LEFT" ]; then
  ok "no conflict markers anywhere in the tree"
else
  bad "conflict markers still present in:"
  echo "$LEFT" | sed 's/^/          /'
fi

# -------------------------------------------------------------
echo ""
echo "2. Features from MAIN (Gmail SMTP, branding, Railway, directory)"
# -------------------------------------------------------------
has "Gmail SMTP transport"          src/services/email.js          'smtp.gmail.com'
has "nodemailer wired"              src/services/email.js          'nodemailer'
has "lead notification email"       src/services/email.js          'sendLeadNotification'
has "nodemailer dependency"         package.json                   '"nodemailer"'
has "multer dependency"             package.json                   '"multer"'
has "email:test script"             package.json                   'email:test'
has "leads table"                   db/schema.sql                  'CREATE TABLE IF NOT EXISTS leads'
has "tenants.is_listed"             db/schema.sql                  'is_listed'
has "custom_reviews table"          db/schema.sql                  'custom_reviews'
has "doctor knows leads"            db/doctor.js                   'leads:'
has "doctor knows custom_reviews"   db/doctor.js                   'custom_reviews:'
has "directory + leads routes"      src/routes/directory.js        '/shops'
has "directory mounted"             src/server.js                  "app.use('/api', directoryRoutes)"
has "Railway setup endpoint"        src/routes/setup.js            'init-database'
has "trust proxy fix"               src/server.js                  "trust proxy"
has "Caddy binds \$PORT"            frontend/Caddyfile             'PORT'
has "FLOBOOKIT branding"            frontend/src/components/Footer.tsx  'FLOBOOKIT'
has "landing directory fetch"       frontend/src/pages/LandingPage.tsx  '/api/shops'
has "landing leads form"            frontend/src/pages/LandingPage.tsx  '/api/leads'
has "reviews carousel"              frontend/src/components/ReviewsCarousel.tsx 'ReviewsCarousel\|export default'
has "DirectoryShop type"            frontend/src/lib/api.ts        'DirectoryShop'

# -------------------------------------------------------------
echo ""
echo "3. Features from DEV (analytics, reset, strength, legal)"
# -------------------------------------------------------------
has "password rules module"         src/lib/validation.js          'validatePassword'
has "registration validates strength" src/routes/auth.js           'validatePassword'
has "request-password-reset"        src/routes/auth.js             'request-password-reset'
has "reset-password"                src/routes/auth.js             'reset-password'
has "reset tokens stored HASHED"    src/routes/auth.js             'hashToken'
has "reset email template"          src/services/email.js          'sendPasswordReset'
has "password_reset_tokens table"   db/schema.sql                  'password_reset_tokens'
has "doctor knows reset tokens"     db/doctor.js                   'password_reset_tokens:'
has "analytics endpoint"            src/routes/owner.js            "router.get('/analytics'"
has "analytics uses shop timezone"  src/routes/owner.js            'AT TIME ZONE'
has "recharts dependency"           frontend/package.json          '"recharts"'
has "analytics page"                frontend/src/pages/OwnerAnalytics.tsx 'export default'
has "password strength meter"       frontend/src/components/PasswordStrength.tsx 'passwordChecks'
has "reset page"                    frontend/src/pages/PasswordReset.tsx 'RequestPasswordReset'
has "terms page"                    frontend/src/pages/TermsAndConditions.tsx 'export default'
has "privacy page"                  frontend/src/pages/PrivacyPolicy.tsx 'export default'
has "support page"                  frontend/src/pages/Support.tsx 'export default'
has "Analytics type"                frontend/src/lib/api.ts        'export type Analytics'
has "analytics route"               frontend/src/App.tsx           'OwnerAnalytics'
has "reset routes"                  frontend/src/App.tsx           'reset-password'
has "terms route"                   frontend/src/App.tsx           'terms-and-conditions'
has "privacy route"                 frontend/src/App.tsx           'privacy-policy'
has "support route"                 frontend/src/App.tsx           'element={<Support'
has "analytics in owner nav"        frontend/src/owner/OwnerLayout.tsx 'analytics'
has "forgot password link"          frontend/src/owner/OwnerLogin.tsx 'request-password-reset'

# -------------------------------------------------------------
echo ""
echo "4. Merge hazards — things that survive a bad merge silently"
# -------------------------------------------------------------
# LandingPage was an add/add conflict. If both sides got concatenated
# you end up with two Footer definitions and a duplicate-identifier
# build error, or a shadowed import that renders the wrong footer.
# NOTE: `grep -c` prints 0 AND exits 1 when there are no matches, so a
# `|| echo 0` fallback appends a second zero and gives you "0\n0".
# Count lines instead — it behaves the same whether or not there's a match.
DUP=$(grep '^function Footer' frontend/src/pages/LandingPage.tsx 2>/dev/null | wc -l | tr -d ' ')
[ "${DUP:-0}" -eq 0 ] && ok "LandingPage has no duplicate local Footer" \
  || bad "LandingPage still defines its own Footer (x$DUP) — should import ../components/Footer"

has "LandingPage imports shared Footer" frontend/src/pages/LandingPage.tsx "components/Footer"

# Duplicate route paths mean one of them is dead.
if [ -f frontend/src/App.tsx ]; then
  DUPR=$(grep -o 'path="[^"]*"' frontend/src/App.tsx | sort | uniq -d)
  [ -z "$DUPR" ] && ok "no duplicate route paths in App.tsx" \
    || { bad "duplicate routes in App.tsx:"; echo "$DUPR" | sed 's/^/          /'; }
fi

# Duplicate keys in package.json = last one silently wins.
for f in package.json frontend/package.json; do
  if [ -f "$f" ]; then
    node -e "JSON.parse(require('fs').readFileSync('$f','utf8'))" 2>/dev/null \
      && ok "$f is valid JSON" || bad "$f is NOT valid JSON"
  fi
done

# Both branches touched module.exports in email.js. Losing one export
# is a runtime crash, not a build error.
for fn in sendBookingConfirmation sendOwnerAlert sendLeadNotification sendPasswordReset; do
  grep -q "  $fn," src/services/email.js 2>/dev/null && ok "email.js exports $fn" \
    || bad "email.js does NOT export $fn"
done

# -------------------------------------------------------------
echo ""
echo "5. Backend compiles"
# -------------------------------------------------------------
SYNTAX_OK=1
for f in $(find src db scripts -name '*.js' 2>/dev/null); do
  node --check "$f" >/dev/null 2>&1 || { bad "syntax error in $f"; node --check "$f" 2>&1 | head -3; SYNTAX_OK=0; }
done
[ "$SYNTAX_OK" = "1" ] && ok "every backend .js file parses"

bash -n test.sh 2>/dev/null && ok "test.sh parses" || bad "test.sh has a syntax error"
bash -n verify-merge.sh 2>/dev/null && ok "verify-merge.sh parses" || true

# -------------------------------------------------------------
echo ""
echo "6. Frontend builds"
# -------------------------------------------------------------
if [ -d frontend ]; then
  cd frontend
  [ -d node_modules ] || { dim "  installing frontend deps (first run)…"; npm install --silent --no-audit --no-fund; }

  dim "  typechecking…"
  if npx tsc --noEmit > /tmp/merge-tsc.log 2>&1; then
    ok "TypeScript compiles with no errors"
  else
    bad "TypeScript errors:"
    head -25 /tmp/merge-tsc.log | sed 's/^/          /'
  fi

  dim "  building…"
  if npm run build > /tmp/merge-build.log 2>&1; then
    ok "npm run build succeeded"
    [ -f dist/index.html ] && ok "dist/index.html produced" || bad "build ran but dist/index.html is missing"
    dim "  bundle: $(du -sh dist 2>/dev/null | cut -f1)"
  else
    bad "npm run build FAILED:"
    tail -25 /tmp/merge-build.log | sed 's/^/          /'
  fi
  cd ..
else
  bad "frontend/ folder not found"
fi

# -------------------------------------------------------------
echo ""
echo "=============================================="
green "  $PASS passed"
if [ "$FAIL" -gt 0 ]; then
  red "  $FAIL failed"
  echo "=============================================="
  echo ""
  red "  DO NOT PUSH. Fix the failures above first."
  echo ""
  exit 1
fi
green "  0 failed"
echo "=============================================="
echo ""
green "  Merge looks clean. Both feature sets are present and it builds."
echo ""
echo "  Next:"
echo "    npm run db:setup     # picks up password_reset_tokens"
echo "    npm run db:doctor    # expect 16 tables"
echo "    ./test.sh            # full runtime suite"
echo ""
echo "  Then commit and push."
echo ""
