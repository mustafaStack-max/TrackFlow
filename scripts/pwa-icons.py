#!/usr/bin/env python3
"""توليد أيقونات PWA (192/512 + maskable-512) بلوحة هوية TrackFlow.

المسار: SVG مصدر واحد (شعار قوس التدفق بلوحة الواجهة) ثم تحويل إلى PNG
عبر cairosvg إن توفر، وإلا فرشاة PIL مباشرة (بلا اعتماد خارجي).

المدخلات: لا شيء — يعمل من المستودع.
المخرجات: public/icons/icon-192.png, icon-512.png, maskable-512.png
"""
from pathlib import Path
import subprocess, shutil, sys

OUT = Path('public/icons')
OUT.mkdir(parents=True, exist_ok=True)

# شعار قوس التدفق: قوس صاعد + نقطة مسار — نفس حِبر الواجهة ولوحتها
BG_MAIN = None            # الشفاف للأساسية
BG_MASK  = '#dfe7e2'      # الحشوة الآمنة للـmaskable (الأمانة البصرية مع theme)
INK      = '#16241c'
ACCENT   = '#0f766e'
UP       = '#059669'

SVG = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <g fill="none" stroke-linecap="round">
    <path d="M 68 340 A 200 200 0 0 1 444 340" stroke="{INK}" stroke-width="34" opacity="0.92"/>
    <path d="M 148 340 A 120 120 0 0 1 364 340" stroke="{ACCENT}" stroke-width="30" opacity="0.85"/>
    <path d="M 228 340 A 40 40 0 0 1 284 340" stroke="{UP}" stroke-width="26" opacity="0.9"/>
    <circle cx="256" cy="392" r="20" fill="{INK}"/>
    <path d="M 256 392 L 256 254" stroke="{INK}" stroke-width="20" opacity="0.95"/>
    <path d="M 256 254 L 196 296" stroke="{UP}" stroke-width="18" opacity="0.9"/>
    <path d="M 256 254 L 316 296" stroke="{UP}" stroke-width="18" opacity="0.9"/>
    <circle cx="256" cy="254" r="26" fill="{UP}"/>
    <path d="M 160 96 h 192" stroke="{INK}" stroke-width="14" opacity="0.35"/>
    <path d="M 190 72 h 132" stroke="{INK}" stroke-width="10" opacity="0.22"/>
  </g>
</svg>'''

svg_path = OUT / 'source.svg'
svg_path.write_text(SVG, encoding='utf-8')

def via_cairosvg(size, maskable, name):
    try:
        import cairosvg
        bg = BG_MASK if maskable else 'transparent'
        cairosvg.svg2png(bytestring=SVG.encode(), write_to=str(OUT / name),
                         output_width=size, output_height=size,
                         background_color=bg if bg != 'transparent' else None)
        return True
    except Exception:
        return False

def via_rsvg(size, maskable, name):
    if not shutil.which('rsvg-convert'):
        return False
    tmp = OUT / 'tmp.svg'
    if maskable:
        inner = SVG.replace('<svg ', f'<svg width="{size}" height="{size}" ', 1)
        doc = f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}"><rect width="{size}" height="{size}" fill="{BG_MASK}"/>{inner[inner.index(">")+1:]}</svg>'
        tmp.write_text(doc, encoding='utf-8')
    else:
        tmp.write_text(SVG.replace('<svg ', f'<svg width="{size}" height="{size}" ', 1), encoding='utf-8')
    return subprocess.run(['rsvg-convert', '-o', str(OUT / name), str(tmp)],
                          capture_output=True).returncode == 0

def via_pil(size, maskable, name):
    """رسم نقطي مباشر — نفس الأشكال بخطوط PIL."""
    from PIL import Image, ImageDraw
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = size / 512.0
    if maskable:
        d.rectangle([0, 0, size, size], fill=BG_MASK)
    cx, cy = 256 * s, 340 * s
    r1, r2, r3 = 200 * s, 120 * s, 40 * s
    w1, w2, w3 = 34 * s, 30 * s, 26 * s
    box = [cx - r1, cy - r1, cx + r1, cy + r1]
    d.arc(box, 180, 360, fill=INK, width=max(1, int(w1)))
    box2 = [cx - r2, cy - r2, cx + r2, cy + r2]
    d.arc(box2, 180, 360, fill=ACCENT, width=max(1, int(w2)))
    box3 = [cx - r3, cy - r3, cx + r3, cy + r3]
    d.arc(box3, 180, 360, fill=UP, width=max(1, int(w3)))
    # نقطة الارتكاز والسهم الصاعد
    dot_r = 20 * s
    d.ellipse([cx - dot_r, 392 * s - dot_r, cx + dot_r, 392 * s + dot_r], fill=INK)
    lw = max(2, int(20 * s))
    d.line([(cx, 392 * s), (cx, 254 * s)], fill=INK, width=lw)
    d.line([(cx, 254 * s), (cx - 60 * s, 296 * s)], fill=UP, width=max(2, int(18 * s)))
    d.line([(cx, 254 * s), (cx + 60 * s, 296 * s)], fill=UP, width=max(2, int(18 * s)))
    head_r = 26 * s
    d.ellipse([cx - head_r, 254 * s - head_r, cx + head_r, 254 * s + head_r], fill=UP)
    img.save(OUT / name)
    return True

targets = [
    (192, False, 'icon-192.png'),
    (512, False, 'icon-512.png'),
    (512, True,  'maskable-512.png'),
]
for size, maskable, name in targets:
    ok = via_cairosvg(size, maskable, name) or via_rsvg(size, maskable, name)
    if not ok:
        ok = via_pil(size, maskable, name)
    p = OUT / name
    assert p.exists() and p.stat().st_size > 0, f'{name} failed'
    print(f'OK {name} ({p.stat().st_size} bytes)')
print('icons generated in', OUT.resolve())
