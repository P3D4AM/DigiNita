#!/usr/bin/env python3
# حذف نام «مارکت‌پلیس» از رابط کاربری و جایگزینی با نام‌های مناسب‌تر
import os, re

ROOT = "/home/z/my-project/src"

# قوانین هدفمند (ترتیب مهم است — اول موارد خاص، بعد عمومی)
RULES = [
    # --- بافت‌های خاص: نوع فروشگاه ---
    ('isMarketplace ? "مارکت‌پلیس" : "رسمی دیجی‌استور"', 'isMarketplace ? "فروشنده دیگر" : "فروشگاه رسمی"'),
    ('isMarketplace ? "مارکت‌پلیس" : "رسمی"', 'isMarketplace ? "فروشنده دیگر" : "رسمی"'),
    ('<span className="text-[10px] font-bold text-digi shrink-0">مارکت‌پلیس</span>',
     '<span className="text-[10px] font-bold text-digi shrink-0">فروشنده دیگر</span>'),
    ('rounded-full px-2 py-0.5 font-bold">مارکت‌پلیس</span>', 'rounded-full px-2 py-0.5 font-bold">فروشنده دیگر</span>'),
    # --- ترکیب‌های بلند ---
    ("مارکت‌پلیس دیجی‌استور", "دیجی‌استور"),
    ("فروشندگان مارکت‌پلیس", "فروشندگان دیجی‌استور"),
    ("فروشنده مارکت‌پلیس", "فروشنده دیگر"),
    ("دیجی‌استور مارکت", "دیجی‌استور"),
    ("مدیریت مارکت‌پلیس", "مدیریت فروشندگان"),
    ("فروش مارکت‌پلیس", "فروش فروشندگان"),
    ("فروشگاه در مارکت‌پلیس", "فروشگاه در دیجی‌استور"),
    # --- باقی‌مانده‌های عمومی ---
    ("مارکت‌پلیس", "فروشندگان"),
    ("مارکت پلیس", "فروشندگان"),
]

changed = {}
for dirpath, _, files in os.walk(ROOT):
    for fn in files:
        if not fn.endswith((".ts", ".tsx")):
            continue
        p = os.path.join(dirpath, fn)
        try:
            s = open(p, encoding="utf-8").read()
        except Exception:
            continue
        orig = s
        n = 0
        for old, new in RULES:
            c = s.count(old)
            if c:
                s = s.replace(old, new)
                n += c
        if s != orig:
            open(p, "w", encoding="utf-8").write(s)
            changed[p] = n

for p, n in sorted(changed.items()):
    print(f"{n:3d}  {p.replace(ROOT + '/', '')}")
print(f"\nTOTAL: {sum(changed.values())} replacements in {len(changed)} files")
