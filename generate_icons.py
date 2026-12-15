"""Generate crisp PNG icons for Silent Voice PWA manifest using pure Python."""
import os
import struct
import zlib


def write_png(path: str, width: int, height: int, rgba_bytes: bytes) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), 9)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def make_icon(size: int) -> bytes:
    buf = bytearray(size * size * 4)
    cx, cy = size / 2.0, size / 2.0
    radius = size * 0.44
    for y in range(size):
        for x in range(size):
            idx = (y * size + x) * 4
            # Rounded square background: dark navy -> purple/blue gradient
            dx = abs(x - cx)
            dy = abs(y - cy)
            corner_r = size * 0.22
            box_half = size * 0.48
            in_bg = True
            if dx > box_half or dy > box_half:
                in_bg = False
            elif dx > box_half - corner_r and dy > box_half - corner_r:
                if (dx - (box_half - corner_r)) ** 2 + (dy - (box_half - corner_r)) ** 2 > corner_r ** 2:
                    in_bg = False

            if not in_bg:
                buf[idx : idx + 4] = b"\x00\x00\x00\x00"
                continue

            t = (x + y) / (2.0 * size)
            r = int(10 + 18 * t)
            g = int(18 + 14 * t)
            b = int(46 + 42 * t)

            dist = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            # Glowing ring + soundwave bars / hand emblem
            if abs(dist - radius * 0.72) < size * 0.032:
                mix = x / size
                r = int(56 * (1 - mix) + 168 * mix)
                g = int(189 * (1 - mix) + 85 * mix)
                b = int(248 * (1 - mix) + 247 * mix)
            # 3 central wave bars representing Silent Voice
            bar_w = size * 0.055
            bars = [(-0.18, 0.20), (0.0, 0.34), (0.18, 0.20)]
            for bx, bh in bars:
                if abs(x - (cx + bx * size)) < bar_w and abs(y - cy) < bh * size * 0.55:
                    r, g, b = 255, 255, 255

            buf[idx] = max(0, min(255, r))
            buf[idx + 1] = max(0, min(255, g))
            buf[idx + 2] = max(0, min(255, b))
            buf[idx + 3] = 255
    return bytes(buf)


if __name__ == "__main__":
    out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "icons")
    for sz in (192, 512):
        write_png(os.path.join(out_dir, f"icon-{sz}.png"), sz, sz, make_icon(sz))
    print("Generated PWA icons.")
