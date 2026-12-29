#!/usr/bin/env python3
# ================================================================
#  lint-workflow-encoding.py — نگهبان انکودینگ اسکریپت‌های PowerShell 5.1
#
#  مسئله (درس ران‌های CI):
#    GitHub Actions اسکریپت run: را به‌صورت UTF-8 «بدون BOM» می‌نویسد؛
#    PowerShell 5.1 فایل بدون BOM را CP1252 می‌خواند. اگر بایتِ UTF-8ِ
#    یک کاراکتر تایپوگرافیک با نقل‌قول‌های هوشمند CP1252 (0x91 ’ / 0x92 '
#    / 0x93 “ / 0x94 ”) برخورد کند، رشته زودتر بسته می‌شود و «کل استپ»
#    با ParserError می‌میرد — مثلاً → (E2 86 92) بایتی 0x92 دارد.
#    برای نمونه: «failed migration → installer stops» در بلاک powershell
#    شکست ParseError داد و استپ بدون اجرا افتاد.
#
#  کار این لینت:
#    در همهٔ استپ‌های shell: powershell (یا پیش‌فرض در ویندوز)، خطوط
#    «کد» را (نه کامنت‌ها، نه محتوای here-string) از نظر بایت‌های
#    خطرناک 0x91-0x94 بررسی می‌کند؛ خطای واضح با شمارهٔ خط می‌دهد.
#
#  اجرا:  python3 scripts/ci/lint-workflow-encoding.py [workflow.yml ...]
#  خروج:  0 = سالم | 1 = کاراکتر خطرناک پیدا شد
# ================================================================
import re
import sys

try:
    import yaml
except ImportError:
    print("⛔ PyYAML نصب نیست (pip install pyyaml)", file=sys.stderr)
    sys.exit(2)

# بایت‌هایی که PS 5.1 در حالت CP1251/1252 به‌عنوان نقل‌قول هوشمند می‌شناسد
DANGEROUS_BYTES = {0x91, 0x92, 0x93, 0x94}
DANGEROUS_NAMES = {0x91: "‘ left-smart-quote", 0x92: "’ right-smart-quote",
                   0x93: "“ left-smart-dquote", 0x94: "” right-smart-dquote"}


def powershell_runs(path):
    """تولید (شمارهٔ خط شروع بلاک، متن اسکریپت) برای استپ‌های powershell"""
    with open(path, encoding="utf-8") as f:
        lines = f.readlines()

    # برای شماره‌گذاری دقیق، run-block ها را با شمارهٔ خط شروع پیدا می‌کنیم
    doc = yaml.safe_load("".join(lines))

    # نگاشت: متن run → شمارهٔ خطِ آن در فایل (اولین تطبیق)
    line_starts = {}
    for i, ln in enumerate(lines, 1):
        if re.match(r"^\s+run: \|", ln):
            line_starts.setdefault(i, None)

    steps = []
    for job in (doc.get("jobs") or {}).values():
        for step in job.get("steps") or []:
            shell = step.get("shell", "")
            runs = step.get("runs-on", "") or job.get("runs-on", "")
            # پیش‌فرض روی ویندوز powershell است؛ استپ صریح bash/pwsh مشکلی ندارد
            is_windows = "windows" in str(runs).lower() or runs == ""
            is_ps = shell == "powershell" or (shell == "" and is_windows and uses_default_shell(job))
            if not is_ps:
                continue
            run = step.get("run")
            if not run:
                continue
            steps.append((step.get("name", "?"), run))
    return steps


def uses_default_shell(job):
    """defaults.run.shell شغلی اگر powershell باشد"""
    d = ((job.get("defaults") or {}).get("run") or {})
    return str(d.get("shell", "")).lower() in ("powershell", "pwsh", "")


def check_script(name, script):
    """خطوط کد را بررسی می‌کند؛ کامنت و محتوای here-string رد می‌شود"""
    problems = []
    in_herestring = False  # @'...'@ یا @"..."@
    for no, line in enumerate(script.splitlines(), 1):
        stripped = line.strip()
        if in_herestring:
            # پایان here-string: نشانگر '@ یا "@ باید «اول خط» باشد
            # (ادامهٔ خط بعد از نشانگر، کد است — مثل '@ | Out-File ...)
            if stripped.startswith("'@"):
                in_herestring = False
                code_part = stripped[2:]
            elif stripped.startswith('"@'):
                in_herestring = False
                code_part = stripped[2:]
            else:
                continue
        else:
            # شروع here-string: خطی که با @' یا @" تمام می‌شود
            if stripped.endswith("@'") or stripped.endswith("@\""):
                in_herestring = True
                code_part = stripped[:-2]  # قسمت قبل از نشانگر، کد است
            else:
                code_part = line
            # کامنت کامل — توکنایزر از # به بعد نادیده می‌گیرد
            if code_part.strip().startswith("#"):
                continue
        # دنبالهٔ کامنتِ بعد از کد را هم نادیده می‌گیریم (تقریب امن:
        # # فقط بیرون رشته معتبر است؛ اگر داخل رشته باشد همان رشته خودش چک می‌شود)
        code_part = code_part.split(" #")[0] if " #" in code_part else code_part
        for ch in code_part:
            if ord(ch) <= 127:
                continue
            for b in ch.encode("utf-8"):
                if b in DANGEROUS_BYTES:
                    problems.append((no, ch, DANGEROUS_NAMES[b], line.rstrip()[:90]))
                    break
    return problems


def main():
    paths = sys.argv[1:]
    if not paths:
        paths = [".github/workflows/deployment-packages.yml"]
    total = 0
    for path in paths:
        try:
            steps = powershell_runs(path)
        except Exception as e:
            print(f"⛔ {path}: خطا در خواندن YAML: {e}", file=sys.stderr)
            sys.exit(2)
        for name, script in steps:
            for no, ch, why, ctx in check_script(name, script):
                total += 1
                print(f"⛔ [{path}] استپ «{name}» خط {no}: کاراکتر {ch!r} "
                      f"(در CP1252 → {why}) — برای PS 5.1 رشته را می‌شکند:")
                print(f"     {ctx}")
    if total == 0:
        print("OK — هیچ کاراکتر خطرناکی در استپ‌های powershell نیست")
        sys.exit(0)
    print(f"\n{total} خط خطرناک — قبل از merge اصلاح شوند (→ به -> و — به -)")
    sys.exit(1)


if __name__ == "__main__":
    main()
