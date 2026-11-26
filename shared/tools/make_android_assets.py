#!/usr/bin/env python3
"""
Regenerates the Android launcher icons, notification icon and splash screens of one app
from its logo.  Only needed when you change the logo — the results are already committed.

    python3 shared/tools/make_android_assets.py velo-msg web/mainimg.png assets/notification-logo.png
    python3 shared/tools/make_android_assets.py velo-bs  web/icon.png    assets/notification-logo.png

(3rd argument = the logo used for notifications: a white silhouette for the status bar + the full-colour
 logo as the large icon.  Leave it out to get a plain chat-bubble status-bar icon.)

Needs:  pip install pillow
"""
import os
import sys
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

BG_SPLASH = (5, 9, 20, 255)   # #050914  (the app's theme colour)

app, logo_rel = sys.argv[1], sys.argv[2]
notif_rel = sys.argv[3] if len(sys.argv) > 3 else None
root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
res = os.path.join(root, app, 'android', 'app', 'src', 'main', 'res')
src = Image.open(os.path.join(root, app, logo_rel)).convert('RGBA')


def tile_mask(im):
    """alpha of the logo tile: the logo's own transparency if it has one, otherwise everything that is not
    the light page background / shadow around it (white letters inside the tile are filled back in)"""
    a = im.getchannel('A')
    if a.getextrema()[0] < 200:
        return a.point(lambda v: 255 if v > 128 else 0)
    rgb = im.convert('RGB')
    px = rgb.load()
    w, h = rgb.size
    m = Image.new('L', (w, h), 0)
    mp = m.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if min(r, g, b) < 172 and b >= r:
                mp[x, y] = 255
    holes = ImageChops.invert(m)
    ImageDraw.floodfill(holes, (0, 0), 0)          # what is still 255 afterwards is enclosed by the tile = part of the tile
    return ImageChops.lighter(m, holes)


mask0 = tile_mask(src)
x0, y0, x1, y1 = mask0.getbbox()
side = min(x1 - x0, y1 - y0)
tile = src.crop((x0, y0, x0 + side, y0 + side))
tmask = mask0.crop((x0, y0, x0 + side, y0 + side)).filter(ImageFilter.GaussianBlur(max(1, side / 600)))
tile.putalpha(ImageChops.multiply(tile.getchannel('A'), tmask))
logo = tile                                                         # the full rounded-square logo, transparent corners
inner = logo                                                        # (used for sampling the background colours)
print(f'{app}: logo tile {side}px at ({x0},{y0})')


def corner_color(im, cx, cy, r):
    px = im.convert('RGB').crop((cx - r, cy - r, cx + r, cy + r)).resize((1, 1), Image.BOX)
    return px.getpixel((0, 0))


def smooth_field(im, size):
    """background = bilinear blend of the four corner colours of the logo (no wordmark in it)"""
    w, h = im.size
    r = max(4, int(w * 0.04))
    i = int(w * 0.10)
    tl = corner_color(im, i, i, r)
    tr = corner_color(im, w - i, i, r)
    bl = corner_color(im, i, h - i, r)
    br = corner_color(im, w - i, h - i, r)
    small = Image.new('RGB', (2, 2))
    small.putpixel((0, 0), tl); small.putpixel((1, 0), tr); small.putpixel((0, 1), bl); small.putpixel((1, 1), br)
    return small.resize((size, size), Image.BILINEAR).convert('RGBA')


def feathered(im, feather_frac=0.09):
    w, h = im.size
    f = max(2, int(w * feather_frac))
    mask = Image.new('L', (w, h), 0)
    ImageDraw.Draw(mask).rectangle((f, f, w - f, h - f), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(f / 2.2))
    out = im.copy()
    out.putalpha(ImageChops.multiply(out.getchannel('A'), mask))
    return out


def adaptive_layers(size, fg_scale=0.70):
    bg = smooth_field(inner, size)
    fg = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    fsz = int(size * fg_scale)
    piece = logo.resize((fsz, fsz), Image.LANCZOS)
    fg.alpha_composite(piece, ((size - fsz) // 2, (size - fsz) // 2))
    return bg, fg


def mask_rounded(im, radius_frac):
    s = im.size[0]
    m = Image.new('L', (s * 4, s * 4), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, s * 4 - 1, s * 4 - 1), radius=int(s * 4 * radius_frac), fill=255)
    m = m.resize((s, s), Image.LANCZOS)
    out = im.copy(); out.putalpha(m); return out


def mask_circle(im):
    s = im.size[0]
    m = Image.new('L', (s * 4, s * 4), 0)
    ImageDraw.Draw(m).ellipse((0, 0, s * 4 - 1, s * 4 - 1), fill=255)
    m = m.resize((s, s), Image.LANCZOS)
    out = im.copy(); out.putalpha(m); return out


def save(im, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, optimize=True)


# ------------------------------------------------------------ launcher icons
ADAPTIVE = {'mdpi': 108, 'hdpi': 162, 'xhdpi': 216, 'xxhdpi': 324, 'xxxhdpi': 432}
LEGACY = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for dens, asz in ADAPTIVE.items():
    d = os.path.join(res, f'mipmap-{dens}')
    bg, fg = adaptive_layers(asz)
    save(bg.convert('RGB'), os.path.join(d, 'ic_launcher_background.png'))
    save(fg, os.path.join(d, 'ic_launcher_foreground.png'))
    # legacy (API 24-25): the visible 72dp of the adaptive icon, as rounded square + circle
    big_bg, big_fg = adaptive_layers(432)
    comp = big_bg.copy(); comp.alpha_composite(big_fg)
    c = comp.crop((72, 72, 360, 360))                         # centre 288px = 72dp
    lsz = LEGACY[dens]
    c = c.resize((lsz, lsz), Image.LANCZOS)
    save(mask_rounded(c, 0.18), os.path.join(d, 'ic_launcher.png'))
    save(mask_circle(c), os.path.join(d, 'ic_launcher_round.png'))

for name in ('ic_launcher.xml', 'ic_launcher_round.xml'):
    with open(os.path.join(res, 'mipmap-anydpi-v26', name), 'w') as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n'
                '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
                '    <background android:drawable="@mipmap/ic_launcher_background"/>\n'
                '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
                '</adaptive-icon>\n')

# ------------------------------------------------------------ notification icon (white silhouette)
def v_icon(px):
    S = px * 8
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # chat bubble with a "V" cut out of it
    d.rounded_rectangle((S * 0.08, S * 0.10, S * 0.92, S * 0.76), radius=S * 0.18, fill=(255, 255, 255, 255))
    d.polygon([(S * 0.22, S * 0.74), (S * 0.22, S * 0.94), (S * 0.46, S * 0.74)], fill=(255, 255, 255, 255))
    cut = Image.new('L', (S, S), 0)
    cd = ImageDraw.Draw(cut)
    w = S * 0.085
    cd.line([(S * 0.27, S * 0.26), (S * 0.5, S * 0.60)], fill=255, width=int(w))
    cd.line([(S * 0.73, S * 0.26), (S * 0.5, S * 0.60)], fill=255, width=int(w))
    for p in ((S * 0.27, S * 0.26), (S * 0.73, S * 0.26), (S * 0.5, S * 0.60)):
        cd.ellipse((p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2), fill=255)
    a = ImageChops.subtract(im.getchannel('A'), cut)
    im.putalpha(a)
    return im.resize((px, px), Image.LANCZOS)

NOTIF_SMALL = {'mdpi': 24, 'hdpi': 36, 'xhdpi': 48, 'xxhdpi': 72, 'xxxhdpi': 96}
NOTIF_LARGE = {'mdpi': 64, 'hdpi': 96, 'xhdpi': 128, 'xxhdpi': 192, 'xxxhdpi': 256}


def notification_silhouette(path, threshold=62):
    """white-on-transparent version of a logo: the light parts of the mark (V, O, briefcase) become white,
    the dark tile becomes transparent.  The 'Velo' word under the mark is dropped (unreadable at 24dp)."""
    im = Image.open(path).convert('RGBA')
    alpha = np.asarray(im.getchannel('A'), dtype=np.float32) / 255
    rgb = np.asarray(im.convert('RGB'), dtype=np.float32)
    lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
    binary = Image.fromarray((((lum > threshold) & (alpha > 0.5)).astype('uint8')) * 255).filter(ImageFilter.MedianFilter(7))
    tile = Image.fromarray(((alpha > 0.5).astype('uint8')) * 255).filter(ImageFilter.MinFilter(9))   # ignore the tile's edge glow
    arr = np.minimum(np.asarray(binary), np.asarray(tile)).copy()
    rows = (arr > 127).sum(axis=1)
    y = int(arr.shape[0] * 0.39)
    while y < arr.shape[0] and rows[y] > 0:       # first empty row below the mark = start of the "Velo" word
        y += 1
    arr[y:, :] = 0
    mask = Image.fromarray(arr).filter(ImageFilter.GaussianBlur(1.2))
    box = mask.getbbox()
    white = Image.new('RGBA', mask.size, (255, 255, 255, 255)); white.putalpha(mask)
    crop = white.crop(box)
    side = max(crop.size)
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0)); sq.paste(crop, ((side - crop.size[0]) // 2, (side - crop.size[1]) // 2))
    pad = int(side * 0.06)
    out = Image.new('RGBA', (side + 2 * pad, side + 2 * pad), (0, 0, 0, 0)); out.paste(sq, (pad, pad))
    return out


if notif_rel:
    npath = os.path.join(root, app, notif_rel)
    sil = notification_silhouette(npath)
    big_logo = Image.open(npath).convert('RGBA')
    for dens, sz in NOTIF_SMALL.items():
        ic = sil.resize((sz, sz), Image.LANCZOS)
        save(ic, os.path.join(res, f'drawable-{dens}', 'ic_stat_velo.png'))
        save(ic, os.path.join(res, f'drawable-{dens}', 'ic_stat_onesignal_default.png'))
    for dens, sz in NOTIF_LARGE.items():
        lg_ic = big_logo.resize((sz, sz), Image.LANCZOS)
        save(lg_ic, os.path.join(res, f'drawable-{dens}', 'ic_notification_large.png'))
        save(lg_ic, os.path.join(res, f'drawable-{dens}', 'ic_onesignal_large_icon_default.png'))
    print('notification icons from', notif_rel)
else:
    for dens, sz in NOTIF_SMALL.items():
        ic = v_icon(sz)
        save(ic, os.path.join(res, f'drawable-{dens}', 'ic_stat_velo.png'))
        save(ic, os.path.join(res, f'drawable-{dens}', 'ic_stat_onesignal_default.png'))

# ------------------------------------------------------------ splash
# Android 12+ (system splash): rounded logo, transparent canvas
sp = Image.new('RGBA', (768, 768), (0, 0, 0, 0))
lg = logo.resize((440, 440), Image.LANCZOS)
sp.alpha_composite(lg, ((768 - 440) // 2, (768 - 440) // 2))
save(sp, os.path.join(res, 'drawable', 'splash_icon.png'))

# before Android 12 (Capacitor's drawable*/splash.png): dark page + logo
for dirpath, _, files in os.walk(res):
    if os.path.basename(dirpath).startswith('drawable') and 'splash.png' in files:
        p = os.path.join(dirpath, 'splash.png')
        w, h = Image.open(p).size
        canvas = Image.new('RGBA', (w, h), BG_SPLASH)
        s = int(min(w, h) * 0.34)
        canvas.alpha_composite(logo.resize((s, s), Image.LANCZOS), ((w - s) // 2, (h - s) // 2))
        save(canvas.convert('RGB'), p)

# preview sheet (not committed): icons side by side
prev = Image.new('RGBA', (3 * 440, 440), (40, 40, 48, 255))
b, f = adaptive_layers(432)
comp = b.copy(); comp.alpha_composite(f)
prev.alpha_composite(mask_circle(comp), (4, 4))
prev.alpha_composite(mask_rounded(comp, 0.2), (440 + 4, 4))
prev.alpha_composite(sp.resize((432, 432)), (880 + 4, 4))
prev.save(f'/tmp/{app}-icon-preview.png')
print('assets written to', res)
