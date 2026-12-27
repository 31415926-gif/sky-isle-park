# -*- coding: utf-8 -*-
"""Process CC0 assets (Poly Haven textures + HDRI) into base64 embeds for the single-file park.
Outputs assets.js: window.__ASSETS = { textures: {key: b64}, hdr: b64|null }
Licenses: Poly Haven assets are CC0 (public domain)."""
import base64, io, os
import numpy as np
from PIL import Image

SRC = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(SRC, '..', 'assets.js')

def enc(img, q):
    buf = io.BytesIO()
    img.save(buf, 'JPEG', quality=q, optimize=True, progressive=True)
    return base64.b64encode(buf.getvalue()).decode('ascii')

def set_tex(name, diff_path, nor_path, rough_path, diff_q=80, side_q=74, side_max=512):
    d = Image.open(diff_path).convert('RGB')
    out = {}
    out[name + '_d'] = enc(d, diff_q)
    if nor_path and os.path.exists(nor_path):
        n = Image.open(nor_path).convert('RGB')
        n.thumbnail((side_max, side_max), Image.LANCZOS)
        out[name + '_n'] = enc(n, side_q)
    if rough_path and os.path.exists(rough_path):
        r = Image.open(rough_path).convert('L').convert('RGB')
        r.thumbnail((side_max, side_max), Image.LANCZOS)
        out[name + '_r'] = enc(r, side_q)
    return out

def read_hdr(path):
    """Radiance HDR -> float32 (H, W, 3). Port of three.js RGBELoader parse() (RLE + flat)."""
    import re
    with open(path, 'rb') as f:
        data = f.read()
    pos = 0
    def line():
        nonlocal pos
        e = data.find(b'\n', pos)
        if e < 0:
            raise ValueError('no header end')
        s = data[pos:e].decode('latin1')
        pos = e + 1
        return s
    # header: until FORMAT and dimensions both parsed (binary starts right after)
    fmt = dims = False
    h = w = None
    while True:
        s = line()
        if s.startswith('#'):
            continue
        m = re.match(r'^\s*FORMAT=(\S+)\s*$', s)
        if m:
            fmt = True
        m = re.match(r'^\s*-Y\s+(\d+)\s+\+X\s+(\d+)\s*$', s)
        if m:
            h, w = int(m.group(1)), int(m.group(2))
            dims = True
        if fmt and dims:
            break
    assert fmt and dims and h and w
    # RLE or flat?
    if w < 8 or w > 0x7fff or data[pos] != 2 or data[pos + 1] != 2 or (data[pos + 2] & 0x80):
        flat = data[pos:pos + 4 * w * h]
        rgba = np.frombuffer(flat, np.uint8).reshape(h, w, 4).transpose(0, 2, 1)
    else:
        assert ((data[pos + 2] << 8) | data[pos + 3]) == w, 'wrong scanline width'
        out = np.zeros((h, 4 * w), np.uint8)
        for y in range(h):
            # scanline marker: 02 02 hi lo
            assert data[pos] == 2 and data[pos + 1] == 2, 'bad scanline marker row %d' % y
            pos += 2
            sw = (data[pos] << 8) | data[pos + 1]
            pos += 2
            assert sw == w, 'bad scanline width row %d' % y
            ptr = 0
            row = out[y]
            while ptr < 4 * w:
                count = data[pos]; pos += 1
                run = count > 128
                if run:
                    count -= 128
                assert count != 0 and ptr + count <= 4 * w, 'bad scanline data'
                if run:
                    v = data[pos]; pos += 1
                    row[ptr:ptr + count] = v
                    ptr += count
                else:
                    row[ptr:ptr + count] = np.frombuffer(data[pos:pos + count], dtype=np.uint8)
                    ptr += count
                    pos += count
        rgba = out.reshape(h, 4, w)  # per-row layout: [R(w) G(w) B(w) E(w)]
    e = rgba[:, 3, :].astype(np.float32)
    scale = np.power(2.0, e - 128.0) / 255.0
    img = np.empty((h, w, 3), np.float32)
    for c in range(3):
        img[:, :, c] = rgba[:, c, :].astype(np.float32) * scale
    return img

def main():
    tex = {}
    tex.update(set_tex('grass', os.path.join(SRC, 'grass_ground_diff.jpg'),
                       os.path.join(SRC, 'grass_ground_nor_gl.jpg'),
                       os.path.join(SRC, 'grass_ground_rough.jpg')))
    tex.update(set_tex('forest', os.path.join(SRC, 'forest_ground_04_diff.jpg'),
                       os.path.join(SRC, 'forest_ground_04_nor_gl.jpg'),
                       os.path.join(SRC, 'forest_ground_04_rough.jpg')))
    tex.update(set_tex('rock', os.path.join(SRC, 'rock_face_03_diff.jpg'),
                       os.path.join(SRC, 'rock_face_03_nor_gl.jpg'),
                       os.path.join(SRC, 'rock_face_03_rough.jpg')))
    tex.update(set_tex('planks', os.path.join(SRC, 'worn_planks_diff.jpg'),
                       os.path.join(SRC, 'worn_planks_nor_gl.jpg'),
                       os.path.join(SRC, 'worn_planks_rough.jpg')))
    hdr_b64 = None
    hdr_path = os.path.join(SRC, 'sky_puresky_1k.hdr')
    if os.path.exists(hdr_path):
        img = read_hdr(hdr_path)
        print('hdr shape', img.shape, 'median', float(np.median(img)), 'max', float(img.max()))
        expo = 1.5
        x = img * expo
        tm = np.clip(x / (1.0 + x), 0, 1) ** (1 / 2.2)
        im = Image.fromarray((tm * 255).astype(np.uint8), 'RGB')
        im.thumbnail((2048, 1024), Image.LANCZOS)
        hdr_b64 = enc(im, 85)
        print('hdr b64 MB %.2f' % (len(hdr_b64) / 1048576.0))
    chars = {}
    soldier_path = os.path.join(SRC, 'pkgtest', 'Soldier.glb')
    if os.path.exists(soldier_path):
        with open(soldier_path, 'rb') as f:
            chars['soldier'] = base64.b64encode(f.read()).decode('ascii')
        print('soldier b64 MB %.2f' % (len(chars['soldier']) / 1048576.0))
    total = sum(len(v) for v in tex.values()) + (len(hdr_b64) if hdr_b64 else 0) + sum(len(v) for v in chars.values())
    print('base64 total MB: %.2f' % (total / 1048576.0))
    import json
    js = ('/* Assets: Poly Haven textures + HDRI (CC0) + Mixamo "Vanguard" character via three.js examples (Mixamo EULA). Generated by process_assets.py */\n'
          'window.__ASSETS = ' + json.dumps({'textures': tex, 'hdr': hdr_b64, 'characters': chars}, separators=(',', ':')) + ';\n')
    with open(OUT, 'w', encoding='ascii') as f:
        f.write(js)
    print('wrote', OUT, os.path.getsize(OUT), 'bytes')

if __name__ == '__main__':
    main()