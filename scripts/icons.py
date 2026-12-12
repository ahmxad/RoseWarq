#!/usr/bin/env python3
# Makes every app icon from build/logo.png. Needs Pillow (python3 -m pip install pillow).
# Usage: python3 scripts/icons.py
import io
import struct
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent
logo = Image.open(root / 'build/logo.png').convert('RGBA')

# Trim the empty border, then center on a square with a small margin, so the icon fills its tile.
logo = logo.crop(logo.getbbox())
side = round(max(logo.size) / 0.88)
square = Image.new('RGBA', (side, side))
square.paste(logo, ((side - logo.width) // 2, (side - logo.height) // 2))
# 512px: enough for docks and launchers; 1024px would double the macOS icon's size.
big = square.resize((512, 512), Image.LANCZOS)

big.save(root / 'build/icon.png', optimize=True)  # Linux packages
big.save(root / 'build/icon.ico', sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])  # Windows

# macOS: written by hand because Pillow always adds a 1024px image (+700 KB).
# icns = 'icns' + total length, then per size: type code + length + PNG bytes.
chunks = b''
for code, size in ((b'ic11', 32), (b'ic12', 64), (b'ic07', 128), (b'ic08', 256), (b'ic09', 512)):
    out = io.BytesIO()
    big.resize((size, size), Image.LANCZOS).save(out, 'PNG', optimize=True)
    chunks += code + struct.pack('>I', 8 + out.tell()) + out.getvalue()
(root / 'build/icon.icns').write_bytes(b'icns' + struct.pack('>I', 8 + len(chunks)) + chunks)

# Window icon (Linux taskbar); packaged with the app, so kept small.
big.resize((256, 256), Image.LANCZOS).save(root / 'resources/icon.png', optimize=True)
# Welcome screen and favicon; shown at 52px, so 128px is sharp on 2x screens.
big.resize((128, 128), Image.LANCZOS).save(
    root / 'src/renderer/src/assets/logo.png', optimize=True
)
