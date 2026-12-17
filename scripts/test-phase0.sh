#!/bin/bash
# ============================================================
# تست‌های پذیرش Phase 0 — روی سرور standalone (NODE_ENV=production, port 3100)
# ============================================================
B="http://localhost:3100"
PASS=0; FAIL=0
ok()  { echo "✅ $1"; PASS=$((PASS+1)); }
bad() { echo "❌ $1"; FAIL=$((FAIL+1)); }

# دریافت شناسه‌های واقعی از دیتابیس برای شبیه‌سازی حمله واقعی
cd /home/z/my-project
ADMIN_ID=$(bun -e 'const{PrismaClient}=require("@prisma/client");const d=new PrismaClient();d.user.findFirst({where:{role:"admin"}}).then(u=>{console.log(u?u.id:"");process.exit(0)})' 2>/dev/null)
VENDOR_ID=$(bun -e 'const{PrismaClient}=require("@prisma/client");const d=new PrismaClient();d.user.findUnique({where:{phone:"09121112222"}}).then(u=>{console.log(u.id);process.exit(0)})' 2>/dev/null)

echo "── تست ۱: x-admin-id (حتی با شناسه واقعی مدیر) نباید دسترسی بدهد"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$B/api/admin/stats" -H "x-admin-id: $ADMIN_ID")
[ "$CODE" != "200" ] && ok "x-admin-id → $CODE (رد شد)" || bad "x-admin-id → 200 (سوراخ امنیتی!)"

echo "── تست ۲: x-seller-user-id (حتی با شناسه واقعی فروشنده) نباید دسترسی بدهد"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$B/api/seller-panel/products" -H "x-seller-user-id: $VENDOR_ID")
[ "$CODE" != "200" ] && ok "x-seller-user-id → $CODE (رد شد)" || bad "x-seller-user-id → 200 (سوراخ امنیتی!)"

echo "── تست ۳: userId جعلی در هدر legacy + توکن کاربر عادی روی API ادمین"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$B/api/admin/stats" -H "x-admin-id: FAKE-USER-ID-123")
[ "$CODE" != "200" ] && ok "userId جعلی → $CODE (رد شد)" || bad "userId جعلی → 200"
# توکن کاربر عادی → ادمین API باید 403 بدهد
USER_TOK=$(curl -s -X POST "$B/api/auth" -H "Content-Type: application/json" -d '{"mode":"login","phone":"09121234567","password":"demo1234"}' | python3 -c "import json,sys;print(json.load(sys.stdin)['accessToken'])")
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$B/api/admin/stats" -H "Authorization: Bearer $USER_TOK")
[ "$CODE" = "403" ] || [ "$CODE" = "401" ] && ok "توکن کاربر عادی روی API ادمین → $CODE (رد شد)" || bad "توکن کاربر عادی → $CODE"

echo "── تست ۴: هیچ Password plaintext در دیتابیس نیست"
PLAIN=$(bun -e 'const{PrismaClient}=require("@prisma/client");const d=new PrismaClient();d.user.findMany({select:{password:true}}).then(us=>{console.log(us.filter(u=>!/^\$argon2(id|i|d)\$/.test(u.password)).length);process.exit(0)})' 2>/dev/null)
[ "$PLAIN" = "0" ] && ok "رمز plaintext باقی‌مانده: $PLAIN" || bad "رمز plaintext باقی‌مانده: $PLAIN"

echo "── تست ۶ (جریان مثبت): ورود با Argon2 + Bearer در production"
ADMIN_TOK=$(curl -s -X POST "$B/api/auth" -H "Content-Type: application/json" -d "{\"mode\":\"login\",\"phone\":\"${TEST_ADMIN_PHONE:?TEST_ADMIN_PHONE لازم است}\",\"password\":\"${TEST_ADMIN_PASSWORD:?TEST_ADMIN_PASSWORD لازم است}\"}" | python3 -c "import json,sys;print(json.load(sys.stdin)['accessToken'])")
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$B/api/admin/stats" -H "Authorization: Bearer $ADMIN_TOK")
[ "$CODE" = "200" ] && ok "ورود مدیر + Bearer → 200 (جریان سالم کار می‌کند)" || bad "ورود ادمین → $CODE"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$B/api/auth" -H "Content-Type: application/json" -d "{\"mode\":\"login\",\"phone\":\"${TEST_ADMIN_PHONE:?}\",\"password\":\"WRONG\"}")
[ "$CODE" = "401" ] && ok "رمز اشتباه → 401" || bad "رمز اشتباه → $CODE"

echo "── تست ۷: آپلود عکس دیدگاه بدون توکن → 401 (هویت فقط از JWT)"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$B/api/reviews/upload" -F "file=@scripts/test-photo.jpg" -F "productId=x")
[ "$CODE" = "401" ] && ok "آپلود بدون توکن → 401" || bad "آپلود بدون توکن → $CODE"

echo ""
echo "══════════ نتیجه: $PASS پاس / $FAIL خطا ══════════"
exit $FAIL
