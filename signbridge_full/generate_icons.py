"""
SignBridge — Icon Generator
Creates placeholder PNG icons for the Chrome extension.
Run once before loading the extension:  python generate_icons.py
"""

import os, struct, zlib

def make_png(size, r, g, b):
    """Minimal valid PNG with a solid color — no external libs needed."""
    def u32(n): return struct.pack(">I", n)
    def chunk(tag, data):
        c = zlib.crc32(tag + data) & 0xFFFFFFFF
        return u32(len(data)) + tag + data + u32(c)

    # IHDR
    ihdr = chunk(b"IHDR", u32(size) + u32(size) + bytes([8,2,0,0,0]))
    # IDAT — raw pixel rows
    raw = b"".join(b"\x00" + bytes([r,g,b]*size) for _ in range(size))
    idat = chunk(b"IDAT", zlib.compress(raw))
    iend = chunk(b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + ihdr + idat + iend

out_dir = os.path.join("extension", "icons")
os.makedirs(out_dir, exist_ok=True)

for sz in [16, 48, 128]:
    data = make_png(sz, 30, 174, 120)   # teal green colour
    path = os.path.join(out_dir, f"icon{sz}.png")
    with open(path, "wb") as f:
        f.write(data)
    print(f"Created {path}  ({sz}x{sz})")

print("\nIcons generated. You can replace them with proper artwork later.")
