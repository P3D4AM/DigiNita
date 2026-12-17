"use client";

/* ================================================================
   API Client — OAuth2 / JWT برای فرانت‌اند
   - افزودن خودکار Authorization: Bearer <JWT>
   - تمدید شفاف توکن هنگام 401 (چرخش refresh token) و تلاش مجدد
   - خروج خودکار در صورت شکست تمدید (refresh منقضی/باطل)
   ================================================================ */

import { useAuth } from "@/store/useApp";

/** هدرهای احراز هویت برای fetchهای دستی */
export function authHeaders(): Record<string, string> {
  const token = useAuth.getState().tokens?.accessToken;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** تمدید توکن — فقط یک تلاش هم‌زمان بین همه درخواست‌ها */
let refreshing: Promise<boolean> | null = null;

async function refreshTokens(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const { tokens, setTokens } = useAuth.getState();
    if (!tokens?.refreshToken) return false;
    try {
      const res = await fetch("/api/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        /* درخواست همزمان از تب/فریم دیگر همین توکن را چرخانده — توکن
           ذخیره‌شده ممکن است همین حالا به‌روز شده باشد؛ یک‌بار با
           مقدار تازه تلاش می‌کنیم و اگر باز هم رد شد، خروج. */
        if (d.code === "TOKEN_ALREADY_USED") {
          const current = useAuth.getState().tokens?.refreshToken;
          if (current && current !== tokens.refreshToken) {
            const retry = await fetch("/api/auth/refresh", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ refreshToken: current }),
            });
            if (retry.ok) {
              const d2 = await retry.json();
              if (d2.accessToken && d2.refreshToken) {
                setTokens({ accessToken: d2.accessToken, refreshToken: d2.refreshToken, expiresIn: d2.expiresIn });
                return true;
              }
            }
            return false;
          }
          return false;
        }
        if (res.status === 401) useAuth.getState().logout();
        return false;
      }
      const d = await res.json();
      if (d.accessToken && d.refreshToken) {
        setTokens({ accessToken: d.accessToken, refreshToken: d.refreshToken, expiresIn: d.expiresIn });
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 100);
    }
  })();
  return refreshing;
}

/**
 * fetch احراز هویت‌شده — توکن Bearer + تمدید خودکار و retry یک‌باره.
 * سازگار با fetch معمولی (همان ورودی/خروجی).
 */
export async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const doFetch = () => {
    const headers = new Headers(init.headers || {});
    const token = useAuth.getState().tokens?.accessToken;
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(url, { ...init, headers });
  };

  let res = await doFetch();

  // توکن منقضی؟ → تمدید شفاف + تلاش مجدد
  // نکته: مسیرهای ادمین برای «توکن منقضی/نامعتبر» هم 403 برمی‌گردانند
  // (unauthorized() سنتی) — بنابراین در 403 هم یک‌بار تمدید می‌کنیم؛ اگر
  // نقش واقعاً کافی نباشد، تلاش دوم هم 403 می‌شود و خطا نمایش داده می‌شود.
  const canRefresh = () => Boolean(useAuth.getState().tokens?.refreshToken);
  if ((res.status === 401 || res.status === 403) && canRefresh()) {
    const ok = await refreshTokens();
    if (ok) res = await doFetch();
  }
  return res;
}

/** authFetch + parse JSON — پرتاب خطا با پیام فارسی سرور */
export async function authJson<T = any>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await authFetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as any)?.error || "خطای سرور");
  return data as T;
}
