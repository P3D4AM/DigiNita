#!/usr/bin/env python3
"""Phase 7.4 — اعمال مکانیکی withApi روی Route Handlerهای حیاتی.

الگوی تبدیل:
  export async function POST(req: NextRequest) { ... }
→ export const POST = withApi("/api/x", async (req: NextRequest) => { ... });

همچنین console.error(e) → logRouteError("/api/x", e)
و تزریق import { withApi, logRouteError } from "@/lib/logger";
"""
import re
import sys

TARGETS = [
    ("src/app/api/auth/route.ts", "/api/auth"),
    ("src/app/api/auth/refresh/route.ts", "/api/auth/refresh"),
    ("src/app/api/orders/route.ts", "/api/orders"),
    ("src/app/api/payments/route.ts", "/api/payments"),
    ("src/app/api/payments/[id]/route.ts", "/api/payments/[id]"),
    ("src/app/api/payments/callback/route.ts", "/api/payments/callback"),
    ("src/app/api/wallet/route.ts", "/api/wallet"),
    ("src/app/api/admin/stats/route.ts", "/api/admin/stats"),
    ("src/app/api/admin/orders/route.ts", "/api/admin/orders"),
    ("src/app/api/admin/users/route.ts", "/api/admin/users"),
    ("src/app/api/v1/products/route.ts", "/api/v1/products"),
    ("src/app/api/seller-panel/products/route.ts", "/api/seller-panel/products"),
    ("src/app/api/seller-panel/orders/route.ts", "/api/seller-panel/orders"),
]

OPEN_RE = re.compile(r"^export async function (GET|POST|PUT|PATCH|DELETE)\((.+)\) \{$")

def transform(path: str, route: str) -> str:
    with open(path, encoding="utf-8") as f:
        lines = f.read().split("\n")

    # ۱) پیدا کردن شروع هر export و پایان آن (آخرین «}» ستون-صفر قبل از export بعدی/EOF)
    funcs = []  # (start_idx, method, params)
    for i, line in enumerate(lines):
        m = OPEN_RE.match(line)
        if m:
            funcs.append((i, m.group(1), m.group(2)))

    if not funcs:
        return f"⚠ {path}: هیچ export function پیدا نشد — دست نخورد"

    # ایندکس خطوط شروع exportهای بعدی (برای یافتن انتها)
    for k, (start, method, params) in enumerate(funcs):
        # جستجوی جلو تا آخرین «}» ستون-صفر قبل از export بعدی یا EOF
        limit = funcs[k + 1][0] if k + 1 < len(funcs) else len(lines)
        closers = [
            j for j in range(start + 1, limit)
            if lines[j] == "}"
        ]
        if not closers:
            return f"✗ {path}: پایان تابع {method} پیدا نشد — دست نخورد"
        end = closers[-1]
        # تبدیل
        lines[start] = f'export const {method} = withApi("{route}", async ({params}) => {{'
        lines[end] = "});"

    # ۲) console.error(e) → logRouteError
    body = "\n".join(lines)
    n_err = body.count("console.error(e);")
    body = body.replace("console.error(e);", f'logRouteError("{route}", e);')

    lines = body.split("\n")

    # ۳) تزریق import بعد از آخرین import (فقط یک‌بار)
    if 'from "@/lib/logger"' not in body:
        last_import = max(
            i for i, l in enumerate(lines) if l.startswith("import ") or l.startswith("} from")
        )
        lines.insert(last_import + 1, 'import { withApi, logRouteError } from "@/lib/logger";')

    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    return f"✓ {path}: {len(funcs)} handler، {n_err} console.error تبدیل شد"

for path, route in TARGETS:
    print(transform(path, route))

print("\nهمه فایل‌ها پردازش شدند.")
