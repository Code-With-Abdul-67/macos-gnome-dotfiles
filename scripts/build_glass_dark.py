#!/usr/bin/env python3
"""Build MacTahoe-GlassDark: dark liquid-glass tiles (silver glyph, near-clear
white veil, hairline rim) from MacTahoe-dark art.

Matches the reference dock: tile = backdrop + white ~8% at the top fading to ~3%
at the bottom, 1-2 px light rim, glyph = neutral silver keeping its shading.
"""
import subprocess, os, base64, sys
import numpy as np

SRC = 'MacTahoe-dark'
OUT = os.path.expanduser('~/.local/share/icons/MacTahoe-GlassDark')
WORK = os.path.expanduser('~/.cache/dock-glass/work')
NAMES = [
    'org.gnome.Nautilus', 'org.gnome.Settings', 'org.gnome.Software', 'Hermes',
    'dev.zed.Zed', 'antigravity', 'org.gnome.Shotwell', 'brave-browser',
    'google-chrome', 'firefox-esr', 'discord', 'syncthing', 'harmonoid',
    'com.obsproject.Studio', 'Zoom', 'org.gnome.TextEditor',
    'com.mitchellh.ghostty', 'keepassxc',
    'brave-jhoehdjifembimgdgchonpmlemchgebo-Default',
    'brave-cmkeicnnpadmcnekgckepgoicaenffko-Default',
]
# full-bleed artwork that already reads as a dark monochrome tile: keep as-is
AS_IS = {'Hermes', 'brave-jhoehdjifembimgdgchonpmlemchgebo-Default'}
SIZE = 512
VEIL_TOP = 0.085      # white alpha at the top of the tile
VEIL_BOTTOM = 0.030   # white alpha at the bottom
RIM_ALPHA = 0.20      # hairline rim, top
RIM_ALPHA_BOTTOM = 0.10
RIM_PX = 2            # erosion radius for the rim band
GLYPH_LO, GLYPH_HI = 150, 255

DEFAULT_STYLE = dict(veil_top=VEIL_TOP, veil_bottom=VEIL_BOTTOM,
                     rim_top=RIM_ALPHA, rim_bottom=RIM_ALPHA_BOTTOM,
                     veil_colour=(255, 255, 255),
                     glyph_lo=GLYPH_LO, glyph_hi=GLYPH_HI,
                     glyph='silver', glyph_tint=(255, 255, 255))

# Per-icon overrides. 'syncthing' = the light blue-white glass tile + blue logo
# that matches the Files icon in the colour dock.
STYLES = {
    'syncthing': dict(veil_top=0.44, veil_bottom=0.30,
                      rim_top=0.28, rim_bottom=0.12,
                      veil_colour=(228, 240, 255),
                      glyph_lo=60, glyph_hi=250,
                      glyph='bluewhite', glyph_tint=(62, 136, 214)),
}

os.makedirs(WORK, exist_ok=True)
os.makedirs(os.path.join(OUT, 'apps', 'scalable'), exist_ok=True)


def render(name, size, out):
    code = (
        "import gi,sys\n"
        "gi.require_version('Gtk','3.0')\n"
        "from gi.repository import Gtk\n"
        f"t=Gtk.IconTheme.new(); t.set_custom_theme({SRC!r})\n"
        f"i=t.lookup_icon({name!r},{size},0)\n"
        "if i is None: sys.exit(2)\n"
        f"i.load_icon().savev({out!r},'png',[],[])\n"
    )
    return subprocess.run(['/usr/bin/python3', '-c', code], capture_output=True)


def load_rgba(png):
    """Read a PNG as (H,W,4) RGBA int16 via GdkPixbuf (ImageMagick mangles
    grayscale/indexed sources into one channel)."""
    code = (
        "import gi,sys\n"
        "gi.require_version('GdkPixbuf','2.0')\n"
        "from gi.repository import GdkPixbuf,GLib\n"
        f"p=GdkPixbuf.Pixbuf.new_from_file({png!r})\n"
        "if not p.get_has_alpha(): p=p.add_alpha(True,0,0,0)\n"
        f"if p.get_width()!={SIZE} or p.get_height()!={SIZE}: "
        f"p=p.scale_simple({SIZE},{SIZE},GdkPixbuf.InterpType.BILINEAR)\n"
        f"p.savev({png.replace('-base.png','-norm.png')!r},'png',[],[])\n"
        f"sys.stdout.buffer.write(p.get_pixels())\n"
    )
    raw = subprocess.run(['/usr/bin/python3', '-c', code], capture_output=True, check=True).stdout
    h, w = SIZE, SIZE
    row = w * 4
    a = np.frombuffer(raw, dtype=np.uint8).reshape(h, row)[:, :row]
    return a.astype(np.int16).reshape(h, w, 4)


def save_rgba(arr, png):
    data = arr.astype(np.uint8).tobytes()
    code = (
        "import gi,sys\n"
        "gi.require_version('GdkPixbuf','2.0')\n"
        "from gi.repository import GdkPixbuf,GLib\n"
        f"d=sys.stdin.buffer.read()\n"
        f"b=GdkPixbuf.Pixbuf.new_from_bytes(GLib.Bytes.new(d),GdkPixbuf.Colorspace.RGB,True,8,{SIZE},{SIZE},{SIZE*4})\n"
        f"b.savev({png!r},'png',[],[])\n"
    )
    subprocess.run(['/usr/bin/python3', '-c', code], input=data, check=True)


def _dominant(colours):
    buckets = {}
    for c in colours:
        k = (c[0] >> 4, c[1] >> 4, c[2] >> 4)
        buckets.setdefault(k, []).append(c)
    best = max(buckets, key=lambda k: len(buckets[k]))
    centre = ((best[0] << 4) + 8, (best[1] << 4) + 8, (best[2] << 4) + 8)
    keep = [c for c in colours
            if max(abs(c[0] - centre[0]), abs(c[1] - centre[1]), abs(c[2] - centre[2])) <= 30]
    keep = keep or [centre]
    return np.array(keep, dtype=np.float32).mean(axis=0)


def plate_model(rgb, alpha):
    """Plate colour model taken from the icon's largest uniform colour region.

    A ring sample is fooled by glyphs that reach the tile edge (Ghostty's ghost),
    so: histogram the opaque pixels, take the most common colour bucket as the
    plate, then fit a top->bottom gradient from the pixels that belong to it.
    """
    solid = alpha >= 250
    if not solid.any():
        return None
    q = (rgb[solid] >> 4).astype(np.int32)
    keys = q[:, 0] * 256 + q[:, 1] * 16 + q[:, 2]
    counts = np.bincount(keys, minlength=4096)
    plate_key = int(counts.argmax())
    if counts[plate_key] < 0.04 * solid.sum():
        return None
    ys, xs = np.nonzero(solid)
    pix = rgb[solid].astype(np.float32)
    key_match = keys == plate_key
    if key_match.sum() < 50:
        return None
    yy = ys[key_match]
    lo, hi = np.percentile(yy, 15), np.percentile(yy, 85)
    top_px = pix[key_match][yy <= lo]
    bot_px = pix[key_match][yy >= hi]
    c_top = top_px.mean(axis=0) if len(top_px) else pix[key_match].mean(axis=0)
    c_bot = bot_px.mean(axis=0) if len(bot_px) else pix[key_match].mean(axis=0)
    return c_top, c_bot


def transform(rgb, alpha, model, style=None):
    h = w = SIZE
    st = dict(DEFAULT_STYLE)
    st.update(style or {})
    c_top, c_bot = model
    yy_f = (np.arange(h, dtype=np.float32) / (h - 1))[:, None, None]
    plate = c_top[None, None, :] + (c_bot - c_top)[None, None, :] * yy_f
    dist = np.abs(rgb - plate).max(axis=2)
    # f: 0 on the plate, 1 on the glyph (soft ramp keeps anti-aliasing sane)
    f = np.clip((dist - 18.0) / 38.0, 0.0, 1.0) ** 0.85

    yy = np.arange(h, dtype=np.float32)[:, None] / (h - 1)
    veil = st['veil_top'] + (st['veil_bottom'] - st['veil_top']) * yy    # tile alpha
    rim_a = st['rim_top'] + (st['rim_bottom'] - st['rim_top']) * yy
    vc = np.array(st['veil_colour'], dtype=np.float32)

    lum = (rgb[:, :, 0] * 299 + rgb[:, :, 1] * 587 + rgb[:, :, 2] * 114) / 1000.0
    t = np.clip(lum / 255.0, 0, 1) ** 0.85
    if st['glyph'] == 'bluewhite':
        # dark parts of the logo take the tint colour, bright parts stay white
        tint = np.array(st['glyph_tint'], dtype=np.float32)
        gcol = tint[None, None, :] + (255.0 - tint)[None, None, :] * t[:, :, None]
    else:
        v = st['glyph_lo'] + (st['glyph_hi'] - st['glyph_lo']) * t
        gcol = np.repeat(v[:, :, None], 3, axis=2)

    a_norm = alpha / 255.0
    out = np.zeros((h, w, 4), dtype=np.float32)
    plate_a = a_norm * veil
    glyph_a = a_norm * f
    out[:, :, :3] = vc[None, None, :] * (1 - f[:, :, None]) + gcol * f[:, :, None]
    out[:, :, 3] = np.where(f > 0.5, glyph_a, plate_a) * 255.0

    # hairline rim: band inside the alpha edge, composited over the plate
    solid = alpha > 180
    er = solid.copy()
    for dy in range(-RIM_PX, RIM_PX + 1):
        for dx in range(-RIM_PX, RIM_PX + 1):
            er &= np.roll(np.roll(solid, dy, axis=0), dx, axis=1)
    band = solid & ~er
    ra = (rim_a * band)[:, :, None]
    col = out[:, :, :3]
    alpha_out = out[:, :, 3:4] / 255.0
    new_a = ra + alpha_out * (1 - ra)
    with np.errstate(invalid='ignore', divide='ignore'):
        col = np.where(new_a > 0, (vc[None, None, :] * ra + col * alpha_out * (1 - ra)) / np.maximum(new_a, 1e-6), col)
    out[:, :, :3] = np.clip(col, 0, 255)
    out[:, :, 3] = np.clip(new_a[:, :, 0] * 255.0, 0, 255)
    return out


def wrap_svg(png_path, svg_path):
    b64 = base64.b64encode(open(png_path, 'rb').read()).decode('ascii')
    with open(svg_path, 'w') as fh:
        fh.write('<svg xmlns="http://www.w3.org/2000/svg" '
                 'xmlns:xlink="http://www.w3.org/1999/xlink" width="64" height="64" '
                 'viewBox="0 0 512 512"><image xlink:href="data:image/png;base64,%s" '
                 'width="512" height="512"/></svg>' % b64)


def build(names=None, out_dir=None, write_index=True):
    names = names or NAMES
    out_dir = out_dir or OUT
    os.makedirs(os.path.join(out_dir, 'apps', 'scalable'), exist_ok=True)
    report = []
    for name in names:
        base = os.path.join(WORK, name + '-base.png')
        r = render(name, SIZE, base)
        if r.returncode != 0:
            report.append((name, 'RENDER-FAIL', r.stderr.decode()[-140:]))
            continue
        arr = load_rgba(base)
        rgb, alpha = arr[:, :, :3], arr[:, :, 3]
        if name in AS_IS:
            wrap_svg(base, os.path.join(out_dir, 'apps', 'scalable', name + '.svg'))
            report.append((name, 'COPY-AS-IS', ''))
            continue
        model = plate_model(rgb, alpha)
        if model is None:
            # full-bleed artwork (no plate ring to sample): keep the art, it already
            # reads as a dark monochrome tile
            wrap_svg(base, os.path.join(out_dir, 'apps', 'scalable', name + '.svg'))
            report.append((name, 'COPY-AS-IS', ''))
            continue
        out = transform(rgb, alpha, model, STYLES.get(name))
        outp = os.path.join(WORK, name + '-out.png')
        save_rgba(out, outp)
        wrap_svg(outp, os.path.join(out_dir, 'apps', 'scalable', name + '.svg'))
        report.append((name, 'GLASSDARK', 'top=%s bot=%s' % (model[0].round().tolist(), model[1].round().tolist())))

    if write_index:
      with open(os.path.join(out_dir, 'index.theme'), 'w') as f:
        f.write("""[Icon Theme]
    Name=MacTahoe-GlassDark
    Comment=MacTahoe dark icons on liquid-glass dark tiles
    Inherits=MacTahoe-dark,hicolor
    Example=user-home

    Directories=apps/scalable

    [apps/scalable]
    Size=64
    Context=Applications
    MinSize=16
    MaxSize=512
    Type=Scalable
    """)

    return report


if __name__ == '__main__':
    import sys as _sys
    _only = None
    _out = OUT
    _wi = True
    if '--only' in _sys.argv:
        _only = _sys.argv[_sys.argv.index('--only') + 1]
        _wi = False
    if '--out' in _sys.argv:
        _out = os.path.expanduser(_sys.argv[_sys.argv.index('--out') + 1])
        _wi = False
    _rep = build([_only] if _only else NAMES, _out, _wi)
    for _n, _s, _e in _rep:
        print('%-54s %-12s %s' % (_n, _s, _e))
    print('theme ->', _out)
