import crypto from "crypto";

/* ================================================================
   SecretBox — رمزنگاری در سکون (Encryption at Rest)
   برای رازهایی که برای «امضا/فراخوانی» به مقدار خام نیاز دارند
   (مثل credentials درگاه) و بنابراین هش مناسب نیستند.

   الگوریتم: AES-256-GCM
   قالب:  enc:v1:<iv_b64>:<tag_b64>:<ciphertext_b64>
   سازگاری: مقادیر بدون پیشوند enc:v1: plaintext قدیمی فرض
   می‌شوند (مهاجرت تنبل در نقطه خواندن/نوشتن).

   ─── فاز ۷ — کلید مستقل و پایدار ─────────────────────────────
   • ENCRYPTION_KEY (حداقل ۳۲ کاراکتر) کلید اصلی و «مستقل» است؛
     در Production اجباری و fail-fast است (اعتبارسنجی در
     instrumentation.ts).
   • JWT_SECRET دیگر جایگزین دائمی کلید نیست؛ فقط به‌عنوان
     «فال‌بک فقط-خواندنی برای مهاجرت نصب‌های قدیمی» استفاده
     می‌شود (نوشتن همیشه با کلید اصلی) و در dev برای راحتی.
   • Key Rotation: ENCRYPTION_KEY_OLD (اختیاری) کلید قبلی را برای
     رمزگشایی نگه می‌دارد؛ نوشتن با کلید جدید (چرخش تنبل).
   • شکست رمزگشایی → مقدار خالی (""), بدون افشا/کرش/بازنویسی
     plaintext — گزارش خرابی با فیلد corrupt در لایه credentials.
   • کیفیت کلید اعتبارسنجی می‌شود (طول/یکنواختی/الگوهای ضعیف).
   ================================================================ */

const PREFIX = "enc:v1:";
const ALGO = "aes-256-gcm";
const MIN_KEY_LEN = 32;

/** هش کلید متنی → کلید ۳۲ بایتی AES */
function hashKey(material: string): Buffer {
  return crypto.createHash("sha256").update(material).digest();
}

/** کلید مشتق HKDF از JWT_SECRET — فقط برای سازگاری نصب‌های قدیمی */
function legacyJwtDerivedKey(jwtSecret: string): Buffer {
  const derived = crypto.hkdfSync("sha256", jwtSecret, "digistore-salt-v1", "digistore:secretbox:v1", 32);
  return Buffer.from(derived as unknown as Uint8Array);
}

/** اعتبارسنجی کیفیت کلید متنی — خطای صریح با دلیل */
function validateKeyMaterial(name: string, material: string): void {
  const value = material;
  if (value.length < MIN_KEY_LEN) {
    throw new Error(
      `${name} باید حداقل ${MIN_KEY_LEN} کاراکتر باشد (الان ${value.length}) — با «openssl rand -hex 32» بسازید`,
    );
  }
  if (/^(.)\1+$/.test(value)) {
    throw new Error(`${name} یکنواخت است (همه کاراکترها یکی) — کلید ضعیف پذیرفته نمی‌شود`);
  }
  if (/^(changeme|change-me|placeholder|test|secret|password|0+|x+)/i.test(value) && value.length < 48) {
    throw new Error(`${name} مقدار ضعیف/پیش‌فرض است — کلید واقعی تصادفی تنظیم کنید`);
  }
  const distinct = new Set(value).size;
  if (distinct < 8) {
    throw new Error(`${name} تنوع کاراکتری خیلی کم دارد (${distinct} کاراکتر متمایز) — کلید ضعیف`);
  }
}

interface KeyMaterial {
  /** کلید نوشتن/رمزنگاری (فعلی) */
  current: Buffer | null;
  /** کلیدهای خواندن (Rotation/Legacy) — به‌ترتیب اولویت */
  readFallbacks: Buffer[];
  source: "env" | "env+rotation" | "derived" | "none";
}

/* کش حساس به تغییر env — تست‌ها/چرخش بدون ری‌استارت مؤثرند */
let keyCache: { sig: string; keys: KeyMaterial } | null = null;

function computeKeys(): KeyMaterial {
  const explicit = (process.env.ENCRYPTION_KEY || "").trim();
  const oldKey = (process.env.ENCRYPTION_KEY_OLD || "").trim();
  const jwtSecret = process.env.JWT_SECRET || "";
  const isProduction = process.env.NODE_ENV === "production";

  /* حالت ۱: ENCRYPTION_KEY مستقل — مسیر توصیه‌شده/الزامی Production */
  if (explicit) {
    validateKeyMaterial("ENCRYPTION_KEY", explicit);
    const current = hashKey(explicit);
    const readFallbacks: Buffer[] = [];
    if (oldKey) {
      validateKeyMaterial("ENCRYPTION_KEY_OLD", oldKey);
      readFallbacks.push(hashKey(oldKey));
    }
    /* فال‌بک فقط-خواندنِ مشتق JWT برای «مهاجرت نصب‌های قدیمی» —
       JWT_SECRET هرگز کلید نوشتن نیست (جایگزین دائمی ممنوع) */
    if (jwtSecret && hashKey(jwtSecret).toString("hex") !== current.toString("hex") && !readFallbacks.some((k) => k.equals(hashKey(jwtSecret)))) {
      readFallbacks.push(legacyJwtDerivedKey(jwtSecret));
    }
    return { current, readFallbacks, source: readFallbacks.length > 0 ? "env+rotation" : "env" };
  }

  /* حالت ۲: بدون ENCRYPTION_KEY — فقط dev (سازگاری)؛ در Production
     هیچ‌وقت رخ نمی‌دهد (instrumentation fail-fast) ولی این‌جا هم
     مسیر امن: کلید «نداریم» تا plaintext ذخیره نشود */
  if (!isProduction && jwtSecret) {
    return { current: legacyJwtDerivedKey(jwtSecret), readFallbacks: [], source: "derived" };
  }

  return { current: null, readFallbacks: [], source: "none" };
}

function keys(): KeyMaterial {
  const sig = [
    (process.env.ENCRYPTION_KEY || "").trim(),
    (process.env.ENCRYPTION_KEY_OLD || "").trim(),
    process.env.JWT_SECRET || "",
    process.env.NODE_ENV || "",
  ].join("¦");
  if (!keyCache || keyCache.sig !== sig) {
    keyCache = { sig, keys: computeKeys() };
  }
  return keyCache.keys;
}

/** (تست) بازنشانی کش کلید */
export function __resetKeyCacheForTests(): void {
  keyCache = null;
}

export function isEncrypted(value: string): boolean {
  return typeof value === "string" && value.startsWith(PREFIX);
}

/** رمزنگاری مقدار خام → رشته enc:v1:… — همیشه با کلید «فعلی» */
export function encryptSecret(plain: string): string {
  if (!plain || isEncrypted(plain)) return plain;
  const material = keys();
  if (!material.current) {
    throw new Error(
      "ENCRYPTION_KEY_MISSING — کلید رمزنگاری معتبر (ENCRYPTION_KEY) تنظیم نشده؛ " +
        (process.env.NODE_ENV === "production"
          ? "در Production این کلید الزامی است — plaintext ذخیره نمی‌شود"
          : "در dev می‌توانید موقتاً JWT_SECRET بگذارید (توصیه: کلید مستقل)"),
    );
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, material.current, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`;
}

/** رمزگشایی — مقادیر plaintext قدیمی بدون تغییر برمی‌گردند.
 *  کلید فعلی → کلیدهای چرخش/Legacy؛ شکست همه = "" (بدون افشا). */
export function decryptSecret(value: string): string {
  if (!value || !isEncrypted(value)) return value;
  const material = keys();
  const candidates: Buffer[] = [];
  if (material.current) candidates.push(material.current);
  candidates.push(...material.readFallbacks);

  const parts = value.split(":");
  const ivB64 = parts[2];
  const tagB64 = parts[3];
  const ctB64 = parts[4];
  for (const key of candidates) {
    try {
      const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(ivB64, "base64"));
      decipher.setAuthTag(Buffer.from(tagB64, "base64"));
      const pt = Buffer.concat([decipher.update(Buffer.from(ctB64, "base64")), decipher.final()]);
      return pt.toString("utf8");
    } catch {
      /* کلید بعدی */
    }
  }
  /* کلید عوض شده/داده خراب — راز قابل استفاده نیست؛ محتوا افشا نمی‌شود */
  return "";
}

/** ماسک نمایشی برای UI ادمین — مقدار خام آشکار نمی‌شود */
export function maskSecret(value: string): string {
  const plain = decryptSecret(value);
  if (!plain) return "••••••••";
  if (plain.length <= 8) return `${plain.slice(0, 2)}••••`;
  return `${plain.slice(0, 5)}••••${plain.slice(-4)}`;
}

/** وضعیت کلید رمزنگاری (برای گزارش/اعتبارسنجی بوت) */
export function encryptionKeySource(): "env" | "env+rotation" | "derived" | "none" {
  return keys().source;
}

/** تشخیص وضعیت برای نصب/ارتقا — پیام قابل اقدام برمی‌گرداند */
export function encryptionKeyDiagnostics(): {
  ok: boolean;
  source: ReturnType<typeof encryptionKeySource>;
  rotationReady: boolean;
  message: string;
} {
  const material = keys();
  const isProduction = process.env.NODE_ENV === "production";
  if (material.source === "none") {
    return {
      ok: false,
      source: "none",
      rotationReady: false,
      message: isProduction
        ? "ENCRYPTION_KEY اجباری است — با «openssl rand -hex 32» بسازید؛ برای حفظ داده‌های رمز شدهٔ قدیمی ابتدا scripts/migrate-secrets.ts را ببینید"
        : "ENCRYPTION_KEY تنظیم نشده (dev: از JWT_SECRET مشتق می‌شود) — برای Production کلید مستقل بسازید",
    };
  }
  if (material.source === "derived") {
    return {
      ok: true,
      source: "derived",
      rotationReady: false,
      message: "کلید از JWT_SECRET مشتق شده (فقط dev) — پیش از Production با ENCRYPTION_KEY مستقل + migrate-secrets ارتقا دهید",
    };
  }
  return {
    ok: true,
    source: material.source,
    rotationReady: material.source === "env+rotation",
    message: material.source === "env+rotation"
      ? "کلید مستقل فعال + پشتیبانی کلید قبلی (چرخش) — داده‌های قدیمی قابل خواندن‌اند"
      : "کلید مستقل فعال",
  };
}

/**
 * چرخش تنبل یک مقدار رمزنگاری‌شده (Key Rotation):
 *  - با کلید «فعلی» رمزگشایی می‌شود → تغییری لازم نیست (null)
 *  - فقط با کلید قبلی/Legacy رمزگشایی می‌شود → با کلید فعلی
 *    دوباره رمزنگاری و مقدار جدید برگردانده می‌شود
 *  - با هیچ کلیدی باز نمی‌شود → null (دست‌نخورده؛ گزارش خرابی
 *    با لایه credentials — plaintext بازنویسی نمی‌شود)
 */
export function rotateSecret(value: string): string | null {
  if (!value || !isEncrypted(value)) return null;
  const material = keys();
  if (!material.current) return null;
  const parts = value.split(":");
  const ivB64 = parts[2];
  const tagB64 = parts[3];
  const ctB64 = parts[4];
  const tryOpen = (key: Buffer): string | null => {
    try {
      const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(ivB64, "base64"));
      decipher.setAuthTag(Buffer.from(tagB64, "base64"));
      return Buffer.concat([decipher.update(Buffer.from(ctB64, "base64")), decipher.final()]).toString("utf8");
    } catch {
      return null;
    }
  };
  /* با کلید فعلی باز می‌شود؟ → تازه است */
  if (tryOpen(material.current) !== null) return null;
  /* با یکی از کلیدهای قبلی باز می‌شود → دوباره با فعلی رمزنگاری کن */
  for (const old of material.readFallbacks) {
    const plain = tryOpen(old);
    if (plain !== null) return encryptSecret(plain);
  }
  /* باز نمی‌شود — دست‌نخورده می‌ماند */
  return null;
}
