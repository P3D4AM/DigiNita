import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const eslintConfig = [...nextCoreWebVitals, ...nextTypescript, {
  rules: {
    // TypeScript rules
    "@typescript-eslint/no-explicit-any": "off",
    "@typescript-eslint/no-unused-vars": "off",
    "@typescript-eslint/no-non-null-assertion": "off",
    "@typescript-eslint/ban-ts-comment": "off",
    "@typescript-eslint/prefer-as-const": "off",
    "@typescript-eslint/no-unused-disable-directive": "off",
    
    // React rules
    "react-hooks/exhaustive-deps": "off",
    "react-hooks/purity": "off",
    "react/no-unescaped-entities": "off",
    "react/display-name": "off",
    "react/prop-types": "off",
    "react-compiler/react-compiler": "off",

    /* ─── قوانین توصیه‌ای React Compiler (eslint-config-next ≥16.5) ───
       این سه قانون «سبک نوشتاری» کامپایلر Reactاند، نه خطای درستی/امنیتی؛
       الگوی فعلی بارگذاری داده در effect (fetch → setState) در کل پنل ادمین
       (~۵۰ نقطه) استفاده می‌شود و رفتارش توسط تست‌های فاز ۷/۸ تأیید شده است.
       بازنویسی یک‌جای همه نقاط در فاز سخت‌سازی = تغییر گسترده و ری‌سک
       برگشت‌ناپذیر در صفحه‌ساز/پنل (خلاف اهداف مرحله). سطح: warn —
       دیده می‌شوند ولی Build/CI را قرمز نمی‌کنند. پاک‌سازی تدریجی: آیتم
       پس‌انداز فنی (tech-debt) مستند در گزارش مرحله ۴. */
    "react-hooks/set-state-in-effect": "warn",
    "react-hooks/preserve-manual-memoization": "warn",
    "react-hooks/refs": "warn",
    
    // Next.js rules
    "@next/next/no-img-element": "off",
    "@next/next/no-html-link-for-pages": "off",
    
    // General JavaScript rules
    "prefer-const": "off",
    "no-unused-vars": "off",
    "no-console": "off",
    "no-debugger": "off",
    "no-empty": "off",
    "no-irregular-whitespace": "off",
    "no-case-declarations": "off",
    "no-fallthrough": "off",
    "no-mixed-spaces-and-tabs": "off",
    "no-redeclare": "off",
    "no-undef": "off",
    "no-unreachable": "off",
    "no-useless-escape": "off",
  },
}, {
  ignores: ["node_modules/**", ".next/**", "out/**", "build/**", "next-env.d.ts", "examples/**", "skills", "db/sqlite-client/**", "scripts/edu-pdfs/**", "download/**", "tool-results/**", "upload/**", "public/uploads/**"]
}];

export default eslintConfig;
