#!/usr/bin/env python3
"""Generate OG banner (1200x630) + favicon for DigiStore SEO."""
from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
BG1 = (239, 64, 86)    # #ef4056 digi red
BG2 = (255, 122, 138)  # lighter

img = Image.new("RGB", (W, H), BG1)
d = ImageDraw.Draw(img)

# diagonal gradient background
for y in range(H):
    t = y / H
    r = int(BG1[0] + (BG2[0] - BG1[0]) * t)
    g = int(BG1[1] + (BG2[1] - BG1[1]) * t)
    b = int(BG1[2] + (BG2[2] - BG1[2]) * t)
    d.line([(0, y), (W, y)], fill=(r, g, b))

# decorative circles
for (cx, cy, rad, alpha) in [(1050, 90, 180, 30), (140, 560, 220, 25), (1120, 520, 130, 35)]:
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=(255, 255, 255, alpha))
    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
d = ImageDraw.Draw(img)

FONT_DIR = "/home/z/my-project/scripts/edu-pdfs/fonts"
title_f = ImageFont.truetype(f"{FONT_DIR}/Vazirmatn-Black.woff2", 110)
sub_f = ImageFont.truetype(f"{FONT_DIR}/Vazirmatn-Medium.woff2", 46)

# white cart icon (simple glyph)
cx, cy = 600, 235
d.rounded_rectangle([cx - 55, cy - 45, cx + 55, cy + 45], radius=24, fill=(255, 255, 255))
# cart body
d.line([(cx - 22, cy - 12), (cx - 10, cy + 16), (cx + 16, cy + 16), (cx + 26, cy - 12), (cx - 22, cy - 12)], fill=BG1, width=7, joint="curve")
d.ellipse([cx - 10, cy + 22, cx - 2, cy + 30], fill=BG1)
d.ellipse([cx + 10, cy + 22, cx + 18, cy + 30], fill=BG1)

# title (RTL centered)
title = "دیجی‌استور"
tw = d.textlength(title, font=title_f)
d.text(((W - tw) / 2, 320), title, font=title_f, fill=(255, 255, 255))

sub = "فروشگاه اینترنتی خرید آنلاین کالای اصل"
sw = d.textlength(sub, font=sub_f)
d.text(((W - sw) / 2, 470), sub, font=sub_f, fill=(255, 235, 238))

img.save("/home/z/my-project/public/og-image.jpg", quality=90)
print("og-image.jpg saved:", img.size)

# ===== favicon 64x64 PNG (Next convention: src/app/icon.png) =====
fav = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
fd = ImageDraw.Draw(fav)
fd.rounded_rectangle([2, 2, 62, 62], radius=16, fill=BG1)
# mini cart
fd.line([(18, 24), (24, 40), (40, 40), (46, 24), (18, 24)], fill=(255, 255, 255), width=5, joint="curve")
fd.ellipse([22, 44, 29, 51], fill=(255, 255, 255))
fd.ellipse([36, 44, 43, 51], fill=(255, 255, 255))
fav.save("/home/z/my-project/src/app/icon.png")
print("icon.png saved")
