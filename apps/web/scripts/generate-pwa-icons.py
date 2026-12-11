#!/usr/bin/env python3
"""Gera ícones PWA e splashes iOS a partir de um master quadrado (≥1024px).

Uso:
  python3 apps/web/scripts/generate-pwa-icons.py /caminho/master.png
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public'
SPLASH_DIR = OUT / 'splashes'
BG = (241, 245, 249)
# Matte usado só se o master não tiver um azul próprio na área opaca.
THEME = (11, 122, 255)

SPLASHES = [
    ('apple-splash-1290x2796.png', 1290, 2796, 430, 932, 3),
    ('apple-splash-1179x2556.png', 1179, 2556, 393, 852, 3),
    ('apple-splash-1170x2532.png', 1170, 2532, 390, 844, 3),
    ('apple-splash-1284x2778.png', 1284, 2778, 428, 926, 3),
    ('apple-splash-1125x2436.png', 1125, 2436, 375, 812, 3),
    ('apple-splash-1242x2688.png', 1242, 2688, 414, 896, 3),
    ('apple-splash-828x1792.png', 828, 1792, 414, 896, 2),
    ('apple-splash-750x1334.png', 750, 1334, 375, 667, 2),
    ('apple-splash-2048x2732.png', 2048, 2732, 1024, 1366, 2),
    ('apple-splash-1668x2388.png', 1668, 2388, 834, 1194, 2),
]


def round_mask(size: int, radius_ratio: float = 0.22) -> Image.Image:
    m = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(m)
    r = int(size * radius_ratio)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=r, fill=255)
    return m


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit('Informe o PNG/JPG master (≥1024px).')
    master_path = Path(sys.argv[1])
    source = Image.open(master_path).convert('RGBA')
    # Cantos transparentes do ícone arredondado não podem virar preto no RGB.
    sample = source.getpixel((source.size[0] // 2, max(source.size[1] // 8, 1)))
    theme = sample[:3] if sample[3] > 200 else THEME
    flat = Image.new('RGBA', source.size, (*theme, 255))
    flat.alpha_composite(source)
    master_rgb = flat.convert('RGB')
    SPLASH_DIR.mkdir(parents=True, exist_ok=True)

    def icon(size: int) -> Image.Image:
        return master_rgb.resize((size, size), Image.Resampling.LANCZOS).convert('RGBA')

    def maskable(size: int) -> Image.Image:
        canvas = Image.new('RGBA', (size, size), (*theme, 255))
        content = int(size * 0.72)
        flat = Image.new('RGB', (content, content), THEME)
        flat.paste(master_rgb.resize((content, content), Image.Resampling.LANCZOS), (0, 0))
        off = (size - content) // 2
        canvas.paste(flat, (off, off))
        return canvas

    icon(512).convert('RGB').save(OUT / 'icon-512.png', optimize=True)
    icon(192).convert('RGB').save(OUT / 'icon-192.png', optimize=True)
    icon(180).convert('RGB').save(OUT / 'apple-touch-icon.png', optimize=True)
    icon(32).convert('RGB').save(OUT / 'favicon-32.png', optimize=True)
    icon(1024).convert('RGB').save(OUT / 'icon-1024.png', optimize=True)
    maskable(512).convert('RGB').save(OUT / 'icon-maskable-512.png', optimize=True)
    icon(512).convert('RGB').save(ROOT / 'src/app/icon.png', optimize=True)
    icon(256).save(
        ROOT / 'src/app/favicon.ico',
        format='ICO',
        sizes=[(16, 16), (32, 32), (48, 48)],
    )

    meta = []
    for name, w, h, dw, dh, dpr in SPLASHES:
        img = Image.new('RGB', (w, h), BG)
        mark = max(int(min(w, h) * 0.22), 180)
        rgba = icon(mark)
        rgba.putalpha(round_mask(mark))
        composed = Image.new('RGBA', (w, h), (*BG, 255))
        composed.paste(rgba, ((w - mark) // 2, (h - mark) // 2), rgba)
        composed.convert('RGB').save(SPLASH_DIR / name, optimize=True)
        meta.append(
            {
                'href': f'/splashes/{name}',
                'media': (
                    f'(device-width: {dw}px) and (device-height: {dh}px) '
                    f'and (-webkit-device-pixel-ratio: {dpr})'
                ),
            }
        )

    (ROOT / 'src/lib/pwa-apple-splashes.json').write_text(json.dumps(meta, indent=2) + '\n')
    print('OK — ícones e splashes gerados em', OUT)


if __name__ == '__main__':
    main()
