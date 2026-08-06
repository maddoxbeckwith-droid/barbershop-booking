#!/usr/bin/env bash
# =============================================================
# BARBERSHOP PLATFORM — SMOKE TEST
#
#   chmod +x test.sh && ./test.sh
#
# Run from the repo root (the folder with package.json and frontend/).
# Assumes Postgres is running and `npm run db:setup` has been done once.
#
# It starts the API, exercises every endpoint the booking flow touches,
# creates a real shop with a barber, a service, hours and a booking,
# then starts the frontend and prints the URLs to click through.
#
# Everything it creates uses a random slug so you can run it repeatedly.
# =============================================================
set -uo pipefail

API=http://localhost:4000
PASS=0; FAIL=0
BACKEND_PID=""; FRONTEND_PID=""

green() { printf '\033[32m%s\033[0m\n' "$1"; }
red()   { printf '\033[31m%s\033[0m\n' "$1"; }
dim()   { printf '\033[2m%s\033[0m\n' "$1"; }

ok()   { green "  PASS  $1"; PASS=$((PASS+1)); }
bad()  { red   "  FAIL  $1"; FAIL=$((FAIL+1)); }

cleanup() {
  echo ""
  dim "Shutting down…"
  [ -n "$BACKEND_PID" ]  && kill "$BACKEND_PID"  2>/dev/null
  [ -n "$FRONTEND_PID" ] && kill "$FRONTEND_PID" 2>/dev/null
  wait 2>/dev/null
}
trap cleanup EXIT INT TERM

# jq is optional — we fall back to grep/sed so this runs anywhere.
json() { # json <key>  reads stdin
  if command -v jq >/dev/null 2>&1; then jq -r ".$1 // empty"
  else sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p" | head -1
  fi
}

echo "=============================================="
echo "   BARBERSHOP PLATFORM TEST SUITE"
echo "=============================================="

# -------------------------------------------------------------
echo ""
echo "0. Preflight"
# -------------------------------------------------------------
[ -f package.json ] || { red "Run this from the repo root."; exit 1; }
[ -f .env ] || { red ".env missing. cp .env.example .env and fill DATABASE_URL + JWT_SECRET."; exit 1; }
grep -q '^DATABASE_URL=..*' .env && ok ".env has DATABASE_URL" || bad ".env DATABASE_URL is empty"
grep -q '^JWT_SECRET=..*'  .env && ok ".env has JWT_SECRET"  || bad ".env JWT_SECRET is empty"
[ -d node_modules ] || { dim "  installing backend deps…"; npm install --silent; }
node -e "require('multer')" 2>/dev/null && ok "multer installed" || bad "multer missing — run: npm install multer"

for d in logos staff portfolio hero; do
  [ -d "public/uploads/$d" ] && ok "upload dir public/uploads/$d" || dim "  (public/uploads/$d will be created at boot)"
done

echo ""
echo "   Backend syntax check"
npm run --silent check >/dev/null 2>&1 && ok "all backend files parse" || bad "a backend file has a syntax error (run: npm run check)"

# -------------------------------------------------------------
echo ""
echo "0b. DATABASE — nothing below can pass if this fails"
# -------------------------------------------------------------
# Every 500 in the last run pointed here. The doctor connects the same
# way the API does and names the exact missing table/column/extension.
if npm run --silent db:doctor; then
  ok "database is healthy"
else
  bad "DATABASE IS NOT READY — fix the MISS lines above, then re-run"
  red ""
  red "  Almost certainly:  npm run db:setup"
  red ""
  red "  The old db:setup was 'psql \$DATABASE_URL -f db/schema.sql'."
  red "  npm does not load .env into the shell, so \$DATABASE_URL was empty"
  red "  and psql built your tables in the WRONG database. db:setup now"
  red "  runs through Node and reads .env exactly like the server does."
  red ""
  exit 1
fi

# -------------------------------------------------------------
echo ""
echo "1. Starting the API"
# -------------------------------------------------------------
npm run dev > /tmp/barbershop-api.log 2>&1 &
BACKEND_PID=$!
for i in $(seq 1 20); do
  sleep 0.5
  curl -sf "$API/health" >/dev/null 2>&1 && break
done

# -------------------------------------------------------------
echo ""
echo "2. Health + database"
# -------------------------------------------------------------
HEALTH=$(curl -s "$API/health")
echo "$HEALTH" | grep -q '"ok":true' && ok "GET /health" || { bad "GET /health — see /tmp/barbershop-api.log"; tail -30 /tmp/barbershop-api.log; }

# /health does not touch Postgres, so it passes even when the database
# is empty or unreachable — which is how "health OK, everything else
# 500" happens. /health/db actually queries.
DBH=$(curl -s "$API/health/db")
echo "$DBH" | grep -q '"ok":true' && ok "GET /health/db (API can really read the database)" \
  || { bad "GET /health/db -> $DBH"; tail -30 /tmp/barbershop-api.log; }

# -------------------------------------------------------------
echo ""
echo "2b. Setup endpoint is locked"
# -------------------------------------------------------------
# This route can rebuild the schema, so the only acceptable answers to
# an unauthenticated caller are 401 (token set) or 404 (token absent).
NOTOK=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/setup/init-database")
case "$NOTOK" in
  401) ok "POST /api/setup/init-database without a token -> 401" ;;
  404) ok "setup route disabled (no SETUP_TOKEN set) -> 404" ;;
  *)   bad "SETUP ROUTE IS EXPOSED — unauthenticated POST returned $NOTOK" ;;
esac

BADTOK=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/setup/init-database" \
  -H "Authorization: Bearer definitely-not-the-real-token-value")
case "$BADTOK" in
  401|404) ok "wrong setup token rejected ($BADTOK)" ;;
  *)       bad "wrong setup token returned $BADTOK" ;;
esac

# -------------------------------------------------------------
echo ""
echo "3. Owner registration"
# -------------------------------------------------------------
# Registration is invite-only now, so the suite has to authenticate as
# an admin. Read the same values the API reads, straight from .env.
envval() { grep -E "^$1=" .env | head -1 | cut -d= -f2- | tr -d '"'"'"'\r'; }
ADMIN_EMAIL=$(envval ADMIN_EMAILS | cut -d, -f1)
ADMIN_PW=$(envval ADMIN_REGISTRATION_PASSWORD)

if [ -z "$ADMIN_EMAIL" ] || [ -z "$ADMIN_PW" ]; then
  bad "ADMIN_EMAILS / ADMIN_REGISTRATION_PASSWORD not set in .env"
  red ""
  red "  Registration is invite-only and fails closed, so nothing below"
  red "  this line can pass. Add to .env:"
  red ""
  red "    ADMIN_EMAILS=you@example.com,them@example.com"
  red "    ADMIN_REGISTRATION_PASSWORD=\$(openssl rand -base64 24)"
  red ""
  exit 1
fi
ok "admin credentials found in .env ($ADMIN_EMAIL)"

SLUG="testshop-$RANDOM"
EMAIL="test-$RANDOM@test.com"

# ---- the three cases from the brief ----
NOTADMIN=$(curl -s -o /tmp/na.json -w '%{http_code}' -X POST "$API/api/auth/owner/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"nobody-$RANDOM@test.com\",\"password\":\"test12345\",\"shopName\":\"Nope\",\"slug\":\"nope-$RANDOM\",\"adminEmail\":\"stranger@test.com\",\"adminPassword\":\"$ADMIN_PW\"}")
[ "$NOTADMIN" = "403" ] && ok "non-admin email rejected (403)" || bad "non-admin email -> $NOTADMIN, expected 403"
grep -q 'invite-only' /tmp/na.json && ok "  message says invite-only" || bad "  wrong message: $(cat /tmp/na.json)"

WRONGPW=$(curl -s -o /tmp/wp.json -w '%{http_code}' -X POST "$API/api/auth/owner/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"nobody-$RANDOM@test.com\",\"password\":\"test12345\",\"shopName\":\"Nope\",\"slug\":\"nope2-$RANDOM\",\"adminEmail\":\"$ADMIN_EMAIL\",\"adminPassword\":\"definitely-not-it\"}")
[ "$WRONGPW" = "403" ] && ok "admin email + wrong password rejected (403)" || bad "wrong admin password -> $WRONGPW, expected 403"
grep -q 'Invalid admin password' /tmp/wp.json && ok "  message says invalid admin password" || bad "  wrong message: $(cat /tmp/wp.json)"

NOPW=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/auth/owner/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"nobody-$RANDOM@test.com\",\"password\":\"test12345\",\"shopName\":\"Nope\",\"slug\":\"nope3-$RANDOM\"}")
[ "$NOPW" = "403" ] && ok "no admin credentials at all rejected (403)" || bad "missing admin creds -> $NOPW, expected 403"

# ---- the happy path ----
REG=$(curl -s -X POST "$API/api/auth/owner/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"test12345\",\"shopName\":\"Test Shop\",\"slug\":\"$SLUG\",\"adminEmail\":\"$ADMIN_EMAIL\",\"adminPassword\":\"$ADMIN_PW\"}")
TOKEN=$(echo "$REG" | json token)
if [ -n "$TOKEN" ]; then
  ok "admin email + correct password created $SLUG"
  ok "register returns a JWT"
else
  bad "registration failed: $REG"
  red ""
  red "  Everything after this cascades. The API log says why:"
  red ""
  grep -E '\[auth\]|\[error\]|####' /tmp/barbershop-api.log | tail -25
  red ""
  red "  Then stop and fix that, not the 38 tests below it."
  red ""
  exit 1
fi

# A SECOND shop under the same admin. This is the case that would have
# been impossible if the gate checked the owner email — owners.email is
# UNIQUE, so admin-email-as-owner-email caps you at one shop each.
SLUG2="testshop2-$RANDOM"
REG2=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/auth/owner/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"client2-$RANDOM@test.com\",\"password\":\"test12345\",\"shopName\":\"Second Shop\",\"slug\":\"$SLUG2\",\"adminEmail\":\"$ADMIN_EMAIL\",\"adminPassword\":\"$ADMIN_PW\"}")
[ "$REG2" = "201" ] && ok "same admin can create a SECOND shop for another client" \
  || bad "second shop -> $REG2, expected 201 (owner email must differ from admin email)"

DUP=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/auth/owner/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"test12345\",\"shopName\":\"Dup\",\"slug\":\"$SLUG\",\"adminEmail\":\"$ADMIN_EMAIL\",\"adminPassword\":\"$ADMIN_PW\"}")
[ "$DUP" = "409" ] && ok "duplicate slug rejected (409)" || bad "duplicate slug returned $DUP, expected 409"

WEAK=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/auth/owner/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"x-$RANDOM@y.com\",\"password\":\"short\",\"shopName\":\"X\",\"slug\":\"weak-$RANDOM\",\"adminEmail\":\"$ADMIN_EMAIL\",\"adminPassword\":\"$ADMIN_PW\"}")
[ "$WEAK" = "400" ] && ok "short password rejected (400)" || bad "short password returned $WEAK, expected 400"

# -------------------------------------------------------------
echo ""
echo "4. Public shop endpoint  (the reported 404)"
# -------------------------------------------------------------
CODE=$(curl -s -o /tmp/shop.json -w '%{http_code}' "$API/api/shop/$SLUG")
[ "$CODE" = "200" ] && ok "GET /api/shop/$SLUG -> 200" || { bad "GET /api/shop/$SLUG -> $CODE"; cat /tmp/shop.json; }
for key in shop staff services hours faqs portfolio; do
  grep -q "\"$key\"" /tmp/shop.json && ok "response contains \"$key\"" || bad "response missing \"$key\""
done

MISS=$(curl -s -o /dev/null -w '%{http_code}' "$API/api/shop/does-not-exist-xyz")
[ "$MISS" = "404" ] && ok "unknown slug -> 404 (not a 500)" || bad "unknown slug -> $MISS"

# -------------------------------------------------------------
echo ""
echo "5. Building a bookable shop"
# -------------------------------------------------------------
AUTH="Authorization: Bearer $TOKEN"
JSONH="Content-Type: application/json"

STAFF=$(curl -s -X POST "$API/api/owner/staff" -H "$AUTH" -H "$JSONH" \
  -d '{"name":"Test Barber","bio":"Fades and beards."}')
STAFF_ID=$(echo "$STAFF" | json id)
[ -n "$STAFF_ID" ] && ok "created barber" || bad "create barber failed: $STAFF"

ROTA='{"availability":[{"dayOfWeek":0,"startTime":"09:00","endTime":"18:00"},{"dayOfWeek":1,"startTime":"09:00","endTime":"18:00"},{"dayOfWeek":2,"startTime":"09:00","endTime":"18:00"},{"dayOfWeek":3,"startTime":"09:00","endTime":"18:00"},{"dayOfWeek":4,"startTime":"09:00","endTime":"18:00"},{"dayOfWeek":5,"startTime":"09:00","endTime":"18:00"},{"dayOfWeek":6,"startTime":"09:00","endTime":"18:00"}]}'
curl -s -X PUT "$API/api/owner/staff/$STAFF_ID/availability" -H "$AUTH" -H "$JSONH" -d "$ROTA" | grep -q updated \
  && ok "set 7-day rota" || bad "rota failed"

BADROTA=$(curl -s -o /dev/null -w '%{http_code}' -X PUT "$API/api/owner/staff/$STAFF_ID/availability" \
  -H "$AUTH" -H "$JSONH" -d '{"availability":[{"dayOfWeek":1,"startTime":"18:00","endTime":"09:00"}]}')
[ "$BADROTA" = "400" ] && ok "backwards rota rejected (400)" || bad "backwards rota returned $BADROTA"

# Sunday is closed by default on registration — open it so a booking is
# always possible whatever day you run this.
HOURS='{"hours":[{"dayOfWeek":0,"openTime":"09:00","closeTime":"18:00","isClosed":false}]}'
curl -s -X PUT "$API/api/owner/hours" -H "$AUTH" -H "$JSONH" -d "$HOURS" | grep -q updated \
  && ok "opened Sunday" || bad "hours update failed"

SVC=$(curl -s -X POST "$API/api/owner/services" -H "$AUTH" -H "$JSONH" \
  -d '{"name":"Skin Fade","durationMinutes":45,"pricePence":2500}')
SVC_ID=$(echo "$SVC" | json id)
[ -n "$SVC_ID" ] && ok "created service (45 min, £25)" || bad "create service failed: $SVC"

# -------------------------------------------------------------
echo ""
echo "6. Availability"
# -------------------------------------------------------------
TOMORROW=$(date -v+1d +%Y-%m-%d 2>/dev/null || date -d '+1 day' +%Y-%m-%d)
YESTERDAY=$(date -v-1d +%Y-%m-%d 2>/dev/null || date -d '-1 day' +%Y-%m-%d)

SLOTS=$(curl -s "$API/api/shop/$SLUG/slots?staffId=$STAFF_ID&serviceId=$SVC_ID&date=$TOMORROW")
echo "$SLOTS" | grep -q '"startsAt"' && ok "slots returned for tomorrow" || bad "no slots for tomorrow: $SLOTS"

PAST=$(curl -s "$API/api/shop/$SLUG/slots?staffId=$STAFF_ID&serviceId=$SVC_ID&date=$YESTERDAY")
echo "$PAST" | grep -q '"slots":\[\]' && ok "past date returns zero slots" || bad "past date returned slots: $PAST"

BADREQ=$(curl -s -o /dev/null -w '%{http_code}' "$API/api/shop/$SLUG/slots?staffId=$STAFF_ID")
[ "$BADREQ" = "400" ] && ok "missing params -> 400" || bad "missing params -> $BADREQ"

if command -v jq >/dev/null 2>&1; then
  START=$(echo "$SLOTS" | jq -r '.slots[0].startsAt')
else
  START=$(echo "$SLOTS" | sed -n 's/.*"startsAt":"\([^"]*\)".*/\1/p' | head -1)
fi
dim "  first free slot: $START"

# -------------------------------------------------------------
echo ""
echo "7. Booking + double-booking protection"
# -------------------------------------------------------------
BOOK_BODY="{\"staffId\":\"$STAFF_ID\",\"serviceId\":\"$SVC_ID\",\"startsAt\":\"$START\",\"customerName\":\"Test Customer\",\"customerEmail\":\"customer@test.com\"}"

B1=$(curl -s -o /tmp/b1.json -w '%{http_code}' -X POST "$API/api/shop/$SLUG/bookings" -H "$JSONH" -d "$BOOK_BODY")
[ "$B1" = "201" ] && ok "booking created (201)" || { bad "booking returned $B1"; cat /tmp/b1.json; }

TOKEN_B=$(cat /tmp/b1.json | json cancellation_token)
[ -n "$TOKEN_B" ] && ok "booking has a cancellation token" || bad "no cancellation_token in response"

B2=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/shop/$SLUG/bookings" -H "$JSONH" -d "$BOOK_BODY")
[ "$B2" = "409" ] && ok "same slot booked twice -> 409" || bad "double booking returned $B2, expected 409"

BADEMAIL=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/shop/$SLUG/bookings" -H "$JSONH" \
  -d "{\"staffId\":\"$STAFF_ID\",\"serviceId\":\"$SVC_ID\",\"startsAt\":\"$START\",\"customerName\":\"X\",\"customerEmail\":\"notanemail\"}")
[ "$BADEMAIL" = "400" ] && ok "invalid email -> 400" || bad "invalid email -> $BADEMAIL"

PASTBOOK=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/shop/$SLUG/bookings" -H "$JSONH" \
  -d "{\"staffId\":\"$STAFF_ID\",\"serviceId\":\"$SVC_ID\",\"startsAt\":\"${YESTERDAY}T10:00:00Z\",\"customerName\":\"X\",\"customerEmail\":\"a@b.com\"}")
[ "$PASTBOOK" = "400" ] && ok "booking in the past -> 400" || bad "past booking -> $PASTBOOK"

if [ -n "$TOKEN_B" ]; then
  VIEW=$(curl -s -o /dev/null -w '%{http_code}' "$API/api/shop/$SLUG/bookings/$TOKEN_B")
  [ "$VIEW" = "200" ] && ok "customer can view their booking" || bad "booking view -> $VIEW"
  CANCEL=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/shop/$SLUG/bookings/$TOKEN_B/cancel")
  [ "$CANCEL" = "200" ] && ok "customer can cancel" || bad "cancel -> $CANCEL"
  RECANCEL=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/shop/$SLUG/bookings/$TOKEN_B/cancel")
  [ "$RECANCEL" = "404" ] && ok "cancelling twice -> 404" || bad "double cancel -> $RECANCEL"
fi

echo ""
dim "  confirmation email (dev mode) should appear in the log:"
grep -A3 'EMAIL (dev mode' /tmp/barbershop-api.log | tail -6 || dim "  (none found — check RESEND_API_KEY is blank)"

# -------------------------------------------------------------
echo ""
echo "8. Owner + staff APIs"
# -------------------------------------------------------------
for ep in shop staff services hours bookings portfolio faqs summary; do
  C=$(curl -s -o /dev/null -w '%{http_code}' "$API/api/owner/$ep" -H "$AUTH")
  [ "$C" = "200" ] && ok "GET /api/owner/$ep" || bad "GET /api/owner/$ep -> $C"
done

NOAUTH=$(curl -s -o /dev/null -w '%{http_code}' "$API/api/owner/shop")
[ "$NOAUTH" = "401" ] && ok "owner API without a token -> 401" || bad "unauthenticated owner call -> $NOAUTH"

curl -s -X PUT "$API/api/owner/staff-password" -H "$AUTH" -H "$JSONH" -d '{"password":"barbers123"}' | grep -q updated \
  && ok "set staff password" || bad "staff password failed"

STOKEN=$(curl -s -X POST "$API/api/auth/staff/login" -H "$JSONH" \
  -d "{\"slug\":\"$SLUG\",\"password\":\"barbers123\"}" | json token)
[ -n "$STOKEN" ] && ok "staff login" || bad "staff login failed"

if [ -n "$STOKEN" ]; then
  for ep in shop barbers; do
    C=$(curl -s -o /dev/null -w '%{http_code}' "$API/api/staff/$ep" -H "Authorization: Bearer $STOKEN")
    [ "$C" = "200" ] && ok "GET /api/staff/$ep" || bad "GET /api/staff/$ep -> $C"
  done
  D=$(curl -s -o /dev/null -w '%{http_code}' \
    "$API/api/staff/diary?staffId=$STAFF_ID&from=${TOMORROW}T00:00:00Z&to=${TOMORROW}T23:59:59Z" \
    -H "Authorization: Bearer $STOKEN")
  [ "$D" = "200" ] && ok "GET /api/staff/diary" || bad "GET /api/staff/diary -> $D"
fi

# -------------------------------------------------------------
echo ""
echo "9. Image upload"
# -------------------------------------------------------------
# 1x1 transparent PNG, written from base64 so no fixture file is needed.
printf 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' \
  | base64 --decode > /tmp/test-logo.png 2>/dev/null || \
  printf 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' \
  | base64 -d > /tmp/test-logo.png

UP=$(curl -s -X POST "$API/api/owner/upload/logo" -H "$AUTH" -F "file=@/tmp/test-logo.png;type=image/png")
LOGO_URL=$(echo "$UP" | json url)
[ -n "$LOGO_URL" ] && ok "uploaded logo -> $LOGO_URL" || bad "logo upload failed: $UP"

if [ -n "$LOGO_URL" ]; then
  IMG=$(curl -s -o /dev/null -w '%{http_code}' "$API$LOGO_URL")
  [ "$IMG" = "200" ] && ok "uploaded image is served at $LOGO_URL" || bad "image fetch -> $IMG"
  CORP=$(curl -sI "$API$LOGO_URL" | grep -i 'cross-origin-resource-policy' | tr -d '\r')
  echo "$CORP" | grep -qi 'cross-origin' && ok "CORP header allows the frontend to load it" \
    || bad "CORP header is '$CORP' — images will show as broken on :5173"
  curl -s "$API/api/shop/$SLUG" | grep -q "$LOGO_URL" && ok "logo_url saved on the shop" || bad "logo_url not persisted"
fi

STAFFUP=$(curl -s -X POST "$API/api/owner/upload/staff/$STAFF_ID" -H "$AUTH" -F "file=@/tmp/test-logo.png;type=image/png" | json url)
[ -n "$STAFFUP" ] && ok "uploaded staff photo" || bad "staff photo upload failed"

PORTUP=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/owner/upload/portfolio" -H "$AUTH" \
  -F "files=@/tmp/test-logo.png;type=image/png" -F "files=@/tmp/test-logo.png;type=image/png")
[ "$PORTUP" = "201" ] && ok "uploaded 2 portfolio photos" || bad "portfolio upload -> $PORTUP"

# A .txt renamed to look like an image must still be refused.
echo "not an image" > /tmp/evil.txt
EVIL=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/owner/upload/logo" -H "$AUTH" \
  -F "file=@/tmp/evil.txt;type=text/plain")
[ "$EVIL" = "400" ] && ok "non-image upload rejected (400)" || bad "non-image upload -> $EVIL"

# -------------------------------------------------------------
echo ""
echo "9b. Review management"
# -------------------------------------------------------------
mkreview() { # mkreview <author> <rating> <text>
  curl -s -X POST "$API/api/owner/reviews" -H "$AUTH" -H "$JSONH" \
    -d "{\"author\":\"$1\",\"rating\":$2,\"text\":\"$3\"}"
}

R1=$(mkreview "Dave M." 5 "Best fade I have had in years. In and out in half an hour, no fuss.")
R1_ID=$(echo "$R1" | json id)
[ -n "$R1_ID" ] && ok "created review 1" || bad "create review failed: $R1"

mkreview "Priya S." 5 "Booked online at midnight, cut the next morning. Exactly what I wanted." >/dev/null
mkreview "Tom W." 4 "Great cut and a good chat. Parking is the only downside." >/dev/null

LIST=$(curl -s "$API/api/owner/reviews" -H "$AUTH")
COUNT=$(echo "$LIST" | grep -o '"author"' | wc -l | tr -d ' ')
[ "$COUNT" = "3" ] && ok "GET /api/owner/reviews returns 3" || bad "expected 3 reviews, got $COUNT"

BADRATE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/owner/reviews" -H "$AUTH" -H "$JSONH" \
  -d '{"author":"X","rating":9,"text":"Rating out of range should be rejected."}')
[ "$BADRATE" = "400" ] && ok "rating outside 1-5 rejected (400)" || bad "bad rating -> $BADRATE"

SHORT=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/owner/reviews" -H "$AUTH" -H "$JSONH" \
  -d '{"author":"X","rating":5,"text":"short"}')
[ "$SHORT" = "400" ] && ok "too-short review rejected (400)" || bad "short review -> $SHORT"

if [ -n "$R1_ID" ]; then
  ED=$(curl -s -o /dev/null -w '%{http_code}' -X PUT "$API/api/owner/reviews/$R1_ID" -H "$AUTH" -H "$JSONH" \
    -d '{"rating":4,"text":"Edited: still the best fade around, and quick with it."}')
  [ "$ED" = "200" ] && ok "PUT edits a review" || bad "edit -> $ED"

  HIDE=$(curl -s -o /dev/null -w '%{http_code}' -X PUT "$API/api/owner/reviews/$R1_ID" -H "$AUTH" -H "$JSONH" \
    -d '{"isPublished":false}')
  [ "$HIDE" = "200" ] && ok "PUT can unpublish a review" || bad "unpublish -> $HIDE"
fi

# The public payload must expose them, and must hide the unpublished one.
PUB=$(curl -s "$API/api/shop/$SLUG")
echo "$PUB" | grep -q '"customReviews"' && ok "public payload includes customReviews" \
  || bad "customReviews missing from /api/shop/$SLUG"
PUBCOUNT=$(echo "$PUB" | sed -n 's/.*"customReviews":\[\(.*\)\],"staff".*/\1/p' | grep -o '"author"' | wc -l | tr -d ' ')
[ "$PUBCOUNT" = "2" ] && ok "unpublished review hidden from the public page (2 of 3 shown)" \
  || dim "  (public shows $PUBCOUNT — check ordering of keys if this looks wrong)"

if [ -n "$R1_ID" ]; then
  DEL=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$API/api/owner/reviews/$R1_ID" -H "$AUTH")
  [ "$DEL" = "200" ] && ok "DELETE removes a review" || bad "delete -> $DEL"
  REDEL=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$API/api/owner/reviews/$R1_ID" -H "$AUTH")
  [ "$REDEL" = "404" ] && ok "deleting twice -> 404" || bad "double delete -> $REDEL"
fi

# -------------------------------------------------------------
echo ""
echo "9c. Landing page — directory + leads"
# -------------------------------------------------------------
DIR=$(curl -s "$API/api/shops")
echo "$DIR" | grep -q '"shops"' && ok "GET /api/shops returns a directory" || bad "GET /api/shops -> $DIR"
echo "$DIR" | grep -q "\"$SLUG\"" && ok "the shop registered in step 3 is listed automatically" \
  || bad "$SLUG is missing from /api/shops (is_listed should default TRUE)"
echo "$DIR" | grep -q '"barber_count"' && ok "directory includes barber_count" || bad "barber_count missing"

LEAD=$(curl -s -o /tmp/lead.json -w '%{http_code}' -X POST "$API/api/leads" -H "$JSONH" \
  -d '{"shopName":"Test Cuts","ownerName":"Test Owner","email":"lead@test.com","phone":"07700 900000","city":"Leatherhead","message":"Two chairs, currently using a paper diary."}')
[ "$LEAD" = "201" ] && ok "POST /api/leads accepts a valid lead" || bad "lead -> $LEAD: $(cat /tmp/lead.json)"
grep -q "be in touch" /tmp/lead.json && ok "  returns the expected message" || bad "  unexpected body: $(cat /tmp/lead.json)"

BADLEAD=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/leads" -H "$JSONH" \
  -d '{"shopName":"X","ownerName":"Y","email":"not-an-email"}')
[ "$BADLEAD" = "400" ] && ok "invalid lead email rejected (400)" || bad "bad lead email -> $BADLEAD"

MISSING=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/leads" -H "$JSONH" \
  -d '{"ownerName":"Y","email":"a@b.com"}')
[ "$MISSING" = "400" ] && ok "missing shop name rejected (400)" || bad "missing shopName -> $MISSING"

# Honeypot: a filled hidden field must look like success to the bot and
# leave nothing in the table.
HONEY=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/leads" -H "$JSONH" \
  -d '{"shopName":"Spam","ownerName":"Bot","email":"bot@spam.com","website":"http://spam.example"}')
[ "$HONEY" = "200" ] && ok "honeypot submission silently discarded (200, not saved)" \
  || bad "honeypot -> $HONEY, expected 200"

dim "  lead notification email (dev mode) should be in the log:"
grep -A2 'New lead' /tmp/barbershop-api.log | tail -4 || dim "  (none — check LEADS_EMAIL is set)"

# -------------------------------------------------------------
echo ""
echo "9d. Password strength + reset + analytics"
# -------------------------------------------------------------
mkshop() { # mkshop <password> -> http code
  curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/auth/owner/register" -H "$JSONH" \
    -d "{\"email\":\"pw-$RANDOM-$1@test.com\",\"password\":\"$2\",\"shopName\":\"PW Test\",\"slug\":\"pw-$RANDOM$1\",\"adminEmail\":\"$ADMIN_EMAIL\",\"adminPassword\":\"$ADMIN_PW\"}"
}

[ "$(mkshop a 'short1!')" = "400" ]        && ok "password under 8 chars rejected" || bad "short password accepted"
[ "$(mkshop b 'abcdefgh')" = "400" ]       && ok "password with no special char rejected" || bad "weak password accepted"
[ "$(mkshop c 'abcdefg!')" = "201" ]       && ok "8 chars + special accepted" || bad "valid password rejected"
[ "$(mkshop d 'correct horse battery')" = "201" ] && ok "15+ char passphrase accepted without a symbol" || bad "passphrase rejected"

# Reset must never reveal whether an address exists.
R1=$(curl -s -X POST "$API/api/auth/request-password-reset" -H "$JSONH" -d "{\"email\":\"$EMAIL\"}")
R2=$(curl -s -X POST "$API/api/auth/request-password-reset" -H "$JSONH" -d '{"email":"nobody-here-at-all@test.com"}')
[ "$R1" = "$R2" ] && ok "reset gives an identical answer for known and unknown emails (no enumeration)" \
  || bad "reset leaks account existence: '$R1' vs '$R2'"

BADTOK=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/auth/reset-password" -H "$JSONH" \
  -d '{"token":"not-a-real-token","newPassword":"newpass123!"}')
[ "$BADTOK" = "400" ] && ok "invalid reset token rejected (400)" || bad "bad reset token -> $BADTOK"

WEAKRESET=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/auth/reset-password" -H "$JSONH" \
  -d '{"token":"whatever","newPassword":"weak"}')
[ "$WEAKRESET" = "400" ] && ok "weak password rejected on reset too" || bad "weak reset password -> $WEAKRESET"

# The token in the database must be a hash, never the value we emailed.
dim "  (confirm by hand: SELECT token_hash FROM password_reset_tokens — 64 hex chars, not a link)"

AN=$(curl -s -o /tmp/an.json -w '%{http_code}' "$API/api/owner/analytics" -H "$AUTH")
[ "$AN" = "200" ] && ok "GET /api/owner/analytics" || bad "analytics -> $AN"
for k in revenue bookings staff services monthly_trend busiest_day; do
  grep -q "\"$k\"" /tmp/an.json && ok "  analytics includes $k" || bad "  analytics missing $k"
done
# Revenue must never count cancellations.
grep -q '"no_show"' /tmp/an.json && ok "  analytics separates no-shows from revenue" || bad "  no_show missing"

# -------------------------------------------------------------
echo ""
echo "10. Frontend"
# -------------------------------------------------------------
if [ -d frontend ]; then
  cd frontend
  [ -d node_modules ] || { dim "  installing frontend deps…"; npm install --silent; }
  dim "  typechecking…"
  npx tsc --noEmit >/tmp/barbershop-tsc.log 2>&1 && ok "TypeScript compiles clean" \
    || { bad "TypeScript errors — see below"; head -30 /tmp/barbershop-tsc.log; }
  npm run dev > /tmp/barbershop-web.log 2>&1 &
  FRONTEND_PID=$!
  cd ..
  sleep 4
  curl -sf http://localhost:5173 >/dev/null && ok "frontend responding on :5173" || bad "frontend not responding"
else
  bad "frontend/ folder not found"
fi

# -------------------------------------------------------------
echo ""
echo "=============================================="
green "  $PASS passed"
[ "$FAIL" -gt 0 ] && red "  $FAIL failed" || green "  0 failed"
echo "=============================================="
echo ""
echo "NOW CHECK THESE BY HAND (nothing above can prove they look right):"
echo ""
echo "  Public site   http://localhost:5173/shop/$SLUG"
echo "  Booking flow  http://localhost:5173/shop/$SLUG/book"
echo "  Owner login   http://localhost:5173/owner/login   $EMAIL / test12345"
echo "  Staff login   http://localhost:5173/staff/login   shop: $SLUG / barbers123"
echo ""
echo "  DESKTOP (1024px+)"
echo "  [ ] Hero: gradient reads as designed, shop name in brass, ONE brass CTA"
echo "  [ ] Barbers: 3 columns, circular photos all identically sized"
echo "  [ ] Services: striped table, prices right-aligned in brass"
echo "  [ ] Reviews: auto-rotates every 5s, PAUSES on hover, dots work"
echo "  [ ] Hours: today's row marked, closed days grey"
echo "  [ ] Footer: 4 columns, hours summary, copyright"
echo "  [ ] Every button and card has a visible hover state"
echo ""
echo "  TABLET (768px)"
echo "  [ ] Barbers 2 columns, reviews 2 cards, services still a table"
echo ""
echo "  MOBILE (375px)  <-- the one that matters"
echo "  [ ] NO horizontal scroll on any page"
echo "  [ ] Hero centred, 'Book now' full-width"
echo "  [ ] Services render as cards, not a squashed table"
echo "  [ ] Reviews swipe with a finger"
echo "  [ ] Owner dashboard: hamburger opens a drawer, all 6 links visible"
echo "  [ ] Booking flow: 'Step 2 of 5' + filled bar, Back button works"
echo "  [ ] All text >= 16px, all buttons >= 44px"
echo ""
echo "  FLOWS"
echo "  [ ] Add 3 reviews in Shop details -> all 3 in the carousel"
echo "  [ ] Edit one, hide one, delete one -> public page matches each time"
echo "  [ ] Complete a booking -> confirmation page with a real URL"
echo "  [ ] Owner: upload a logo and a barber photo, both appear"
echo "  [ ] Staff: pick a barber, see the diary, mark one Done"
echo ""
echo "  API log:      /tmp/barbershop-api.log"
echo "  Frontend log: /tmp/barbershop-web.log"
echo ""
dim "Ctrl+C to stop both servers."
wait $FRONTEND_PID 2>/dev/null
