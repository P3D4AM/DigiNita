/* بررسی نحوی فایل‌های تبدیل‌شده با withApi — بدون اجرای tsc کامل */
import ts from "typescript";
import fs from "fs";

const FILES = process.argv.slice(2);
let bad = 0;
for (const f of FILES) {
  const src = fs.readFileSync(f, "utf8");
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  // خطاهای پارس (نه خطاهای تایپ) — parseDiagnostics در API عمومی تایپ نشده،
  // ولی روی SourceFile همیشه موجود است
  const diags = (sf as { parseDiagnostics?: readonly ts.Diagnostic[] }).parseDiagnostics ?? [];
  const errs = diags.filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errs.length) {
    bad++;
    console.log(`✗ ${f}:`);
    for (const e of errs.slice(0, 5)) {
      const pos = sf.getLineAndCharacterOfPosition(e.start || 0);
      console.log(`   خط ${pos.line + 1}: ${ts.flattenDiagnosticMessageText(e.messageText, " ")}`);
    }
  } else {
    console.log(`✓ ${f}`);
  }
}
process.exit(bad ? 1 : 0);
