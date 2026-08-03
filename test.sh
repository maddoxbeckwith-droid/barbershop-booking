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
echo "$HEALTH" | grep -q '"ok":true' && ok "GET /health" || { bad "GET /health — see /tmp/barbershop-api.log"; tail -20 /tmp/barbershop-api.log; }

# -------------------------------------------------------------
echo ""
echo "3. Owner registration"
# -------------------------------------------------------------
SLUG="testshop-$RANDOM"
EMAIL="test-$RANDOM@test.com"
REG=$(curl -s -X POST "$API/api/auth/owner/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"test12345\",\"shopName\":\"Test Shop\",\"slug\":\"$SLUG\"}")
TOKEN=$(echo "$REG" | json token)
[ -n "$TOKEN" ] && ok "registered $SLUG" || { bad "registration failed: $REG"; }

echo "$REG" | grep -q 'token' && ok "register returns a JWT" || bad "no token in register response"

DUP=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/auth/owner/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"test12345\",\"shopName\":\"Dup\",\"slug\":\"$SLUG\"}")
[ "$DUP" = "409" ] && ok "duplicate slug rejected (409)" || bad "duplicate slug returned $DUP, expected 409"

WEAK=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/auth/owner/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"x@y.com","password":"short","shopName":"X","slug":"weak-test"}')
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
echo "  [ ] Hero, barbers, prices, gallery, hours, FAQ, footer all render"
echo "  [ ] Book Now goes to the booking flow and back arrow returns"
echo "  [ ] Complete a booking -> confirmation page with a real URL"
echo "  [ ] Owner: click all six sidebar links, no white screens"
echo "  [ ] Owner: upload a logo and a barber photo, both appear"
echo "  [ ] Staff: pick a barber, see the diary, mark one Done"
echo "  [ ] Resize to 375px / 768px / 1024px on every screen"
echo ""
echo "  API log:      /tmp/barbershop-api.log"
echo "  Frontend log: /tmp/barbershop-web.log"
echo ""
dim "Ctrl+C to stop both servers."
wait $FRONTEND_PID 2>/dev/null
