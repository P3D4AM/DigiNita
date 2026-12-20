/* ================================================================
   Credentials درگاه‌های پرداخت — لایه مرکزی رمزنگاری در سکون
   ----------------------------------------------------------------
   اصول:
   • مقادیر حساس (username، password، apiKey، terminalId، merchantId)
     هرگز به‌صورت plaintext در DB ذخیره نمی‌شوند — AES-256-GCM
     با SecretBox موجود پروژه (enc:v1:…).
   • بدون کلید رمزنگاری معتبر، ذخیره plaintext «رفض» می‌شود
     (fail-closed) — نه بی‌سروصدا ذخیره.
   • خواندن: مقادیر قدیمی plaintext هم خوانده می‌شوند (compat) و
     در اولین فرصت رمزنگاری‌شده بازنویسی می‌شوند (lazy migration).
   • خطای رمزگشایی (کلید عوض‌شده/داده خراب) → مقدار خالی؛ بدون
     افشای محتوا یا کرش.
   • نمایش وضعیت: فقط مقادیر ماسک‌شده + وضعیت پیکربندی.
   ================================================================ */

import { db } from "@/lib/db";
import {
  encryptSecret,
  decryptSecret,
  isEncrypted,
  encryptionKeySource,
} from "@/lib/crypto/secretBox";
import type { GatewayCredentials } from "./types";
import { PAYMENT_GATEWAY_IDS } from "./types";

/** فیلدهای حساس — همیشه رمزنگاری‌شده ذخیره می‌شوند */
const SENSITIVE_FIELDS = ["terminalId", "merchantId", "username", "password", "apiKey"] as const;

type StoredCredentials = Record<string, string>;

/** آیا کلید رمزنگاری در دسترس است؟ */
export function encryptionAvailable(): boolean {
  return encryptionKeySource() !== "none";
}

/**
 * ساخت رشته Setting رمزنگاری‌شده از credentials خام.
 * بدون کلید معتبر → خطا (ذخیره plaintext ممنوع).
 */
export function serializeCredentials(creds: GatewayCredentials): string {
  if (!encryptionAvailable()) {
    throw new Error(
      "ENCRYPTION_KEY_MISSING — کلید رمزنگاری (ENCRYPTION_KEY یا JWT_SECRET) تنظیم نشده؛ " +
        "credentials درگاه فقط با کلید معتبر قابل ذخیره است، plaintext ذخیره نمی‌شود"
    );
  }
  const stored: StoredCredentials = {
    mode: creds.mode === "real" ? "real" : "simulated",
    __enc: "v1",
  };
  for (const field of SENSITIVE_FIELDS) {
    const value = ((creds as unknown) as Record<string, unknown>)[field];
    if (typeof value === "string" && value.trim()) {
      stored[field] = encryptSecret(value.trim());
    }
  }
  return JSON.stringify(stored);
}

export interface ParsedCredentialsResult {
  creds: GatewayCredentials;
  /** فیلدهایی که plaintext قدیمی بودند و باید مهاجرت شوند */
  legacyFields: string[];
  /** فیلدهای رمزنگاری‌شده‌ای که رمزگشایی نشدند (کلید عوض‌شده/داده خراب) */
  corruptFields: string[];
}

/**
 * خواندن credentials از رشته Setting (decrypt).
 * plaintext قدیمی بدون خطا خوانده می‌شود (migrate بعدی).
 */
export function parseCredentials(raw: string | null | undefined): ParsedCredentialsResult {
  const creds: GatewayCredentials = { mode: "simulated" };
  const legacyFields: string[] = [];
  const corruptFields: string[] = [];

  if (!raw) return { creds, legacyFields, corruptFields };

  let stored: StoredCredentials | unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return { creds, legacyFields, corruptFields };
  }
  if (!stored || typeof stored !== "object") {
    return { creds, legacyFields, corruptFields };
  }

  const record = stored as Record<string, unknown>;
  creds.mode = record.mode === "real" ? "real" : "simulated";

  for (const field of SENSITIVE_FIELDS) {
    const value = record[field];
    if (typeof value !== "string" || !value) continue;

    if (isEncrypted(value)) {
      const plain = decryptSecret(value);
      if (!plain) {
        /* رمزگشایی ناموفق — مقدار قابل استفاده نیست؛ محتوا افشا نمی‌شود */
        corruptFields.push(field);
        continue;
      }
      ((creds as unknown) as Record<string, unknown>)[field] = plain;
    } else {
      /* plaintext قدیمی — خوانده می‌شود تا فروشگاه از کار نیفتد */
      legacyFields.push(field);
      ((creds as unknown) as Record<string, unknown>)[field] = value;
    }
  }

  return { creds, legacyFields, corruptFields };
}

/** کلید Setting هر درگاه */
export function gatewaySettingKey(id: string): string {
  return `payment:${id}`;
}

/** خواندن credentials یک درگاه از DB */
export async function readGatewayCredentials(id: string): Promise<GatewayCredentials> {
  const row = await db.setting.findUnique({ where: { key: gatewaySettingKey(id) } });
  const { creds, legacyFields, corruptFields } = parseCredentials(row?.value);

  if (legacyFields.length > 0) {
    /* lazy migration — بازنویسی امن (بدون از دست رفتن تنظیمات) */
    try {
      await writeGatewayCredentials(id, creds, { keepMode: true });
    } catch {
      /* کلید نیست — plaintext حفظ می‌شود تا بعد از تنظیم کلید */
    }
  }
  if (corruptFields.length > 0) {
    /* فاز ۵ — وضعیت خرابی بدون ثبت Secret خام در لاگ */
    const { structLog } = await import("@/lib/logger");
    structLog("error", "gateway_credentials_corrupt", {
      route: "payments/credentials",
      gateway: id,
      corruptFields,
    });
  }
  return creds;
}

/**
 * ذخیره credentials یک درگاه — همیشه رمزنگاری‌شده.
 * خالی گذاشتن فیلدها = حفظ مقدار قبلی (merge).
 */
export async function writeGatewayCredentials(
  id: string,
  incoming: GatewayCredentials,
  opts: { keepMode?: boolean } = {}
): Promise<GatewayCredentials> {
  if (!PAYMENT_GATEWAY_IDS.includes(id as (typeof PAYMENT_GATEWAY_IDS)[number])) {
    throw new Error("درگاه نامعتبر است");
  }

  const existingRow = await db.setting.findUnique({ where: { key: gatewaySettingKey(id) } });
  const existing = existingRow ? parseCredentials(existingRow.value).creds : { mode: "simulated" as const };

  const merged: GatewayCredentials = {
    mode: opts.keepMode ? existing.mode : incoming.mode === "real" ? "real" : "simulated",
  };
  for (const field of SENSITIVE_FIELDS) {
    const incomingValue = ((incoming as unknown) as Record<string, unknown>)[field];
    const existingValue = ((existing as unknown) as Record<string, unknown>)[field];
    const chosen =
      typeof incomingValue === "string" && incomingValue.trim()
        ? incomingValue.trim()
        : typeof existingValue === "string" && existingValue.trim()
          ? existingValue.trim()
          : undefined;
    if (chosen) ((merged as unknown) as Record<string, unknown>)[field] = chosen;
  }

  const value = serializeCredentials(merged); /* بدون کلید → throw */
  await db.setting.upsert({
    where: { key: gatewaySettingKey(id) },
    update: { value },
    create: { key: gatewaySettingKey(id), value },
  });
  return merged;
}

/** حذف کامل credentials یک درگاه (تنظیم به simulated) */
export async function clearGatewayCredentials(id: string): Promise<void> {
  await db.setting.deleteMany({ where: { key: gatewaySettingKey(id) } });
}

/** ماسک نمایشی یک مقدار — محتوای خام هرگز برگردانده نمی‌شود */
export function maskCredential(value: string | undefined | null): string {
  if (!value) return "";
  if (value.length <= 8) return `${value.slice(0, 2)}••••`;
  return `${value.slice(0, 5)}••••${value.slice(-4)}`;
}

/** ساختار «فقط وضعیت و ماسک» برای UI ادمین — بدون هیچ مقدار خام */
export function maskedCredentialView(creds: GatewayCredentials): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of SENSITIVE_FIELDS) {
    const value = ((creds as unknown) as Record<string, unknown>)[field];
    if (typeof value === "string" && value) {
      out[field] = maskCredential(value);
    }
  }
  return out;
}

/**
 * مهاجرت امن همه درگاه‌ها: plaintext → AES-256-GCM.
 * idempotent؛ گزارش میدهد چه چیزی مهاجرت شد. بدون از دست رفتن تنظیمات.
 */
export async function migrateGatewayCredentials(): Promise<
  { id: string; migrated: string[]; skipped: string[] }[]
> {
  const report: { id: string; migrated: string[]; skipped: string[] }[] = [];
  for (const id of PAYMENT_GATEWAY_IDS) {
    const row = await db.setting.findUnique({ where: { key: gatewaySettingKey(id) } });
    if (!row) {
      report.push({ id, migrated: [], skipped: [] });
      continue;
    }
    const { creds, legacyFields } = parseCredentials(row.value);
    if (legacyFields.length === 0) {
      report.push({ id, migrated: [], skipped: ["از قبل رمزنگاری‌شده"] });
      continue;
    }
    await writeGatewayCredentials(id, creds, { keepMode: true });
    report.push({ id, migrated: legacyFields, skipped: [] });
  }
  return report;
}
