#!/usr/bin/env python3
"""NASdrive 的主机首页背景图（pic0 / pic1）。

    python3 packaging/art/background.py g [--size 3840x2160] [--covers 目录] --out 路径.png

主机首页会在图上盖自己的渐变、压暗和控件，所以这里只做「安静、右侧有主视觉、
左侧留白」的底图。字体和界面里的标记一致：三个圆角硬盘位 + 状态灯。

带封面的方案（d / f / g）从 --covers 目录读游戏封面，默认指到 ps5-manager 刮削
下来的缓存。封面是第三方版权素材，不随本仓库分发，换机器跑要自己指个目录。

出图之后还得转成 BC7 DDS 主机才认：3840×2160 的 BC7 每面 8,294,400 字节，前面加
148 字节的 DX10 头（dxgiFormat 98）就是 pic0.dds。头可以照抄现有文件的，只换后面
那块数据；压缩用 bc7enc_rdo 的 bc7enc_compress_block，注意它返回 false 只是表示
「没走 alpha 路径」，块已经写好了。

目前装进 app/sce_sys 的是 g（三个盘位当三个窗口），d / f 是留着的备选。
"""
import argparse
import glob
import os

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

# 界面里的品牌色（app/ui/colors.js）
INK = (242, 242, 243)
LAMP = (165, 243, 252)

# app/ui/Logo.jsx 的几何：32 单位网格上的三个硬盘位
BAYS = (5.0, 13.4, 21.8)
BAY_X, BAY_W, BAY_H, BAY_R = 5.8, 20.4, 5.2, 2.1
LAMP_X, LAMP_R, LAMPS = 23.0, 1.25, (7.6, 16.0, 24.4)


def vertical(size, top, bottom):
    width, height = size
    ramp = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
    rows = np.array(top, dtype=np.float32) + (np.array(bottom, dtype=np.float32) - np.array(top, dtype=np.float32)) * ramp
    return Image.fromarray(np.repeat(rows[:, None, :], width, axis=1).astype(np.uint8), "RGB")


def radial(size, center, radius, colour, strength):
    """一团柔光：二次衰减，避免出现可见的圆边。"""
    width, height = size
    ys, xs = np.mgrid[0:height, 0:width].astype(np.float32)
    distance = np.sqrt((xs - center[0]) ** 2 + (ys - center[1]) ** 2) / radius
    falloff = np.clip(1.0 - distance, 0.0, 1.0) ** 2 * strength
    layer = np.zeros((height, width, 3), dtype=np.float32)
    for channel in range(3):
        layer[:, :, channel] = falloff * colour[channel]
    return layer


def mark_layer(size, box_height, center, stroke, opacity, lamps, lamp_glow):
    """把标记画成一层透明图。先按 4 倍画再缩，PIL 的圆角矩形本身没有抗锯齿。"""
    scale = box_height / 32.0
    factor = 4
    side = int(32 * scale * factor)
    canvas = Image.new("L", (side, side), 0)
    draw = ImageDraw.Draw(canvas)
    for bay in BAYS:
        draw.rounded_rectangle(
            [BAY_X * scale * factor, bay * scale * factor,
             (BAY_X + BAY_W) * scale * factor, (bay + BAY_H) * scale * factor],
            radius=BAY_R * scale * factor,
            outline=255,
            width=max(1, int(round(stroke * factor))),
        )
    body = canvas.resize((int(32 * scale), int(32 * scale)), Image.LANCZOS)
    body = body.point(lambda value: int(value * opacity))

    glow = body.filter(ImageFilter.GaussianBlur(stroke * 4)).point(lambda value: int(value * 0.55))
    merged = Image.new("L", body.size, 0)
    merged.paste(glow, (0, 0))
    merged.paste(body, (0, 0), body)

    layer = Image.new("RGBA", (size[0], size[1]), (0, 0, 0, 0))
    alpha = Image.new("L", size, 0)
    alpha.paste(merged, (int(center[0] - merged.width / 2), int(center[1] - merged.height / 2)))
    layer.paste(Image.new("RGB", size, INK), (0, 0), alpha)

    if lamps:
        dots = Image.new("L", (side, side), 0)
        pen = ImageDraw.Draw(dots)
        for cy in LAMPS:
            cx, cy_px, r = LAMP_X * scale * factor, cy * scale * factor, LAMP_R * scale * factor
            pen.ellipse([cx - r, cy_px - r, cx + r, cy_px + r], fill=255)
        dots = dots.resize((int(32 * scale), int(32 * scale)), Image.LANCZOS)
        halo = dots.filter(ImageFilter.GaussianBlur(lamp_glow)).point(lambda value: int(value * 0.9))
        dots = dots.point(lambda value: int(value * 0.95))
        for source in (halo, dots):
            mask = Image.new("L", size, 0)
            mask.paste(source, (int(center[0] - source.width / 2), int(center[1] - source.height / 2)))
            layer.paste(Image.new("RGB", size, LAMP), (0, 0), mask)
    return layer


def left_fade(size, start, end):
    """左侧压暗，给标题和 Play 按钮让位。"""
    width, height = size
    xs = np.linspace(0.0, 1.0, width, dtype=np.float32)
    ramp = np.clip((xs - start) / max(1e-6, end - start), 0.0, 1.0)[None, :]
    gain = 0.62 + 0.38 * ramp
    return np.repeat(gain[:, :, None], height, axis=0)


def grain(size, amount=1.6):
    width, height = size
    return np.random.default_rng(7).normal(0.0, amount, (height, width, 1)).astype(np.float32)


def finish(base, extra_layers, fade, noise=1.6):
    width, height = base.size
    pixels = np.asarray(base, dtype=np.float32).copy()
    for layer in extra_layers:
        pixels += layer
    pixels *= fade
    pixels += grain((width, height), noise)
    return Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8), "RGB")


def variant_a(size):
    """水印式：标记放大放右侧，冷色光晕托底。最接近主机默认背景的构图。"""
    width, height = size
    base = vertical(size, (8, 9, 11), (13, 15, 18))
    glow = radial(size, (width * 0.665, height * 0.47), width * 0.40, (30, 50, 58), 1.0)
    mark = mark_layer(size, height * 0.47, (width * 0.705, height * 0.475), stroke=height * 0.0068, opacity=0.72, lamps=True, lamp_glow=height * 0.012)
    image = finish(base, [glow], left_fade(size, 0.06, 0.46))
    image = Image.alpha_composite(image.convert("RGBA"), mark).convert("RGB")
    return image


def variant_b(size):
    """机架式：三条光带从右侧伸进来，像硬盘位的状态灯。"""
    width, height = size
    base = vertical(size, (7, 8, 10), (11, 13, 16))
    glow = radial(size, (width * 0.78, height * 0.52), width * 0.45, (20, 38, 46), 0.7)
    image = finish(base, [glow], left_fade(size, 0.02, 0.52), noise=1.4).convert("RGBA")

    bars = Image.new("RGBA", size, (0, 0, 0, 0))
    pen = ImageDraw.Draw(bars)
    for index, centre in enumerate((0.385, 0.505, 0.625)):
        top = height * centre
        thick = height * 0.013
        left = width * (0.56 + 0.02 * index)
        pen.rounded_rectangle([left, top, width * 1.02, top + thick], radius=thick / 2,
                              fill=(226, 232, 236, 62))
        pen.ellipse([left - thick * 1.3, top - thick * 0.3, left + thick * 1.3, top + thick * 1.3],
                    fill=LAMP + (170,))
    bars = bars.filter(ImageFilter.GaussianBlur(height * 0.0012))
    image = Image.alpha_composite(image, bars)

    mark = mark_layer(size, height * 0.20, (width * 0.855, height * 0.855), stroke=height * 0.0055, opacity=0.52, lamps=False, lamp_glow=0)
    return Image.alpha_composite(image, mark).convert("RGB")


def variant_c(size):
    """极简：只有一片很淡的网格和一个小标记，几乎不参与画面。"""
    width, height = size
    base = vertical(size, (9, 10, 12), (14, 16, 19))
    glow = radial(size, (width * 0.62, height * 0.42), width * 0.55, (18, 30, 36), 0.55)
    image = finish(base, [glow], left_fade(size, 0.0, 0.62), noise=1.2).convert("RGBA")

    grid = Image.new("RGBA", size, (0, 0, 0, 0))
    pen = ImageDraw.Draw(grid)
    step = int(height * 0.055)
    for x in range(0, width, step):
        pen.line([(x, 0), (x, height)], fill=(255, 255, 255, 7))
    for y in range(0, height, step):
        pen.line([(0, y), (width, y)], fill=(255, 255, 255, 7))
    fade = Image.linear_gradient("L").rotate(90, expand=True).resize(size)
    grid.putalpha(Image.composite(grid.getchannel("A"), Image.new("L", size, 0), fade))
    image = Image.alpha_composite(image, grid)

    mark = mark_layer(size, height * 0.34, (width * 0.735, height * 0.47), stroke=height * 0.0058, opacity=0.55, lamps=True, lamp_glow=height * 0.010)
    return Image.alpha_composite(image, mark).convert("RGB")


# ---------------------------------------------------------------------------
# 带游戏封面的三个方向
# ---------------------------------------------------------------------------

# 封面来自 ps5-manager 刮削下来的缓存，--covers 可以指到别处。
COVERS_DEFAULT = "/Users/mac/Documents/PS5/ps5-manager/config/covers"


def load_covers(path, cell, limit=None):
    """读封面并统一成 cell×cell。商店图都是方的，万一不是就居中裁方。"""
    files = sorted(glob.glob(os.path.join(path, "*.jpg"))) + sorted(glob.glob(os.path.join(path, "*.png")))
    if not files:
        raise SystemExit(f"没找到封面图：{path}")
    out = []
    for name in files[:limit]:
        image = Image.open(name).convert("RGB")
        side = min(image.size)
        image = image.crop(((image.width - side) // 2, (image.height - side) // 2,
                            (image.width + side) // 2, (image.height + side) // 2))
        out.append(image.resize((cell, cell), Image.LANCZOS))
    return out


def cover_wall(size, covers, cell, gap, angle, offset):
    """把封面铺成错缝网格，转一点角度，再裁成画面大小。"""
    width, height = size
    tiles = [cover.resize((cell, cell), Image.LANCZOS) for cover in covers]
    pad = int(max(width, height) * 0.55)
    canvas = Image.new("RGB", (width + 2 * pad, height + 2 * pad), (5, 6, 8))
    step = cell + gap
    for row in range((canvas.height // step) + 2):
        shift = step // 2 if row % 2 else 0
        for col in range((canvas.width // step) + 2):
            # 质数跳着取，相邻格子不会撞同一张封面
            canvas.paste(tiles[(row * 7 + col * 3) % len(tiles)], (col * step + shift, row * step))
    if angle:
        canvas = canvas.rotate(angle, resample=Image.BICUBIC, expand=True)
    left = (canvas.width - width) // 2 + int(offset[0] * width)
    top = (canvas.height - height) // 2 + int(offset[1] * height)
    return canvas.crop((left, top, left + width, top + height))


def left_mask(size, start, end):
    """从 start 到 end 由透明渐变到不透明，左侧留白靠它。"""
    width, height = size
    xs = np.clip((np.linspace(0.0, 1.0, width, dtype=np.float32) - start) / max(1e-6, end - start), 0.0, 1.0)
    xs = xs ** 1.35
    return Image.fromarray(np.repeat((xs * 255).astype(np.uint8)[None, :], height, axis=0), "L")


def edge_mask(size, inset):
    """四边压暗，让封面墙不至于硬切在画面边界上。"""
    width, height = size
    xs = np.clip(np.minimum(np.linspace(0, 1, width), np.linspace(1, 0, width)) / max(1e-6, inset), 0, 1)
    ys = np.clip(np.minimum(np.linspace(0, 1, height), np.linspace(1, 0, height)) / max(1e-6, inset), 0, 1)
    mask = np.minimum(xs[None, :], ys[:, None]) ** 0.6
    return Image.fromarray((mask * 255).astype(np.uint8), "L")


def darken(image, center, radius, amount):
    """在指定位置压一层软暗角，让压在上面的白线读得清。"""
    arr = np.asarray(image, dtype=np.float32) + radial(image.size, center, radius, (-amount, -amount, -amount), 1.0)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")


def variant_d(size, covers):
    """封面墙：模糊的封面铺满右侧，标记压在上面。"""
    width, height = size
    base = vertical(size, (7, 8, 10), (12, 14, 17))
    glow = radial(size, (width * 0.70, height * 0.45), width * 0.48, (26, 44, 52), 0.75)
    image = finish(base, [glow], np.ones((height, width, 1), np.float32), noise=1.4).convert("RGB")

    wall = cover_wall(size, covers, cell=int(height * 0.255), gap=int(height * 0.016), angle=-9, offset=(0.05, 0.0))
    wall = ImageEnhance.Color(wall).enhance(0.78)
    wall = ImageEnhance.Brightness(wall).enhance(0.40)
    wall = wall.filter(ImageFilter.GaussianBlur(height * 0.007))
    mask = Image.composite(left_mask(size, 0.08, 0.58), Image.new("L", size, 0), edge_mask(size, 0.16))
    image.paste(wall, (0, 0), mask)

    image = darken(image, (width * 0.70, height * 0.47), width * 0.20, 52)
    mark = mark_layer(size, height * 0.38, (width * 0.70, height * 0.47), stroke=height * 0.0062, opacity=0.92, lamps=True, lamp_glow=height * 0.012)
    return Image.alpha_composite(image.convert("RGBA"), mark).convert("RGB")


def variant_g(size, covers):
    """三个盘位是三个窗口：模糊的封面墙里，盘位内部是清楚的。"""
    width, height = size
    base = vertical(size, (7, 8, 10), (12, 14, 17))
    image = finish(base, [radial(size, (width * 0.70, height * 0.47), width * 0.50, (24, 40, 48), 0.8)],
                   np.ones((height, width, 1), np.float32), noise=1.3).convert("RGB")

    wall = cover_wall(size, covers, cell=int(height * 0.245), gap=int(height * 0.015), angle=-8, offset=(0.05, 0.0))
    sharp = ImageEnhance.Brightness(ImageEnhance.Color(wall).enhance(0.95)).enhance(0.82)
    blurred = ImageEnhance.Brightness(ImageEnhance.Color(wall).enhance(0.70)).enhance(0.32)
    blurred = blurred.filter(ImageFilter.GaussianBlur(height * 0.008))
    mask = Image.composite(left_mask(size, 0.06, 0.52), Image.new("L", size, 0), edge_mask(size, 0.14))
    image.paste(blurred, (0, 0), mask)

    # 盘位按 Logo.jsx 的 32 单位网格放大
    box = height * 0.86
    scale = box / 32.0
    cx, cy = width * 0.705, height * 0.475
    ox, oy = cx - 16 * scale, cy - 16 * scale
    for bay in BAYS:
        left, top = int(ox + BAY_X * scale), int(oy + bay * scale)
        right, bottom = int(ox + (BAY_X + BAY_W) * scale), int(oy + (bay + BAY_H) * scale)
        slot = Image.new("L", (right - left, bottom - top), 0)
        ImageDraw.Draw(slot).rounded_rectangle([0, 0, slot.width - 1, slot.height - 1],
                                               radius=int(BAY_R * scale), fill=255)
        region = sharp.crop((left, top, right, bottom))
        image.paste(ImageEnhance.Brightness(region).enhance(1.08), (left, top), slot)

    mark = mark_layer(size, box, (cx, cy), stroke=height * 0.0052, opacity=0.90, lamps=True, lamp_glow=height * 0.014)
    return Image.alpha_composite(image.convert("RGBA"), mark).convert("RGB")


def rounded(image, ratio=0.035):
    mask = Image.new("L", image.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, image.width - 1, image.height - 1],
                                           radius=int(image.width * ratio), fill=255)
    out = image.convert("RGBA")
    out.putalpha(mask)
    return out


def variant_f(size, covers):
    """三张封面斜叠在右侧，像摊在桌上的游戏盒。"""
    width, height = size
    base = vertical(size, (7, 8, 10), (12, 14, 17))
    image = finish(base, [radial(size, (width * 0.68, height * 0.48), width * 0.44, (30, 48, 56), 0.85)],
                   left_fade(size, 0.04, 0.52), noise=1.5).convert("RGBA")

    side = int(height * 0.58)
    picks = (3, 10, 17)
    layout = ((-11, 0.555, 0.505), (-3, 0.690, 0.470), (7, 0.825, 0.510))
    for pick, (angle, cx, cy) in zip(picks, layout):
        card = rounded(covers[pick % len(covers)].resize((side, side), Image.LANCZOS))
        card = card.rotate(angle, resample=Image.BICUBIC, expand=True)

        shadow = Image.new("RGBA", size, (0, 0, 0, 0))
        shadow.paste((0, 0, 0, 210), (int(cx * width - card.width / 2 + side * 0.03),
                                      int(cy * height - card.height / 2 + side * 0.05)), card.getchannel("A"))
        shadow = shadow.filter(ImageFilter.GaussianBlur(side * 0.05))
        image = Image.alpha_composite(image, shadow)

        card.paste(Image.new("RGB", card.size, (0, 0, 0)), (0, 0),
                   card.getchannel("A").point(lambda value: int(value * 0.34)))
        layer = Image.new("RGBA", size, (0, 0, 0, 0))
        layer.paste(card, (int(cx * width - card.width / 2), int(cy * height - card.height / 2)), card)
        image = Image.alpha_composite(image, layer)

    mark = mark_layer(size, height * 0.17, (width * 0.175, height * 0.435), stroke=height * 0.0042, opacity=0.66, lamps=True, lamp_glow=height * 0.009)
    return Image.alpha_composite(image, mark).convert("RGB")


VARIANTS = {"a": variant_a, "b": variant_b, "c": variant_c, "d": variant_d, "f": variant_f, "g": variant_g}
NEEDS_COVERS = {"d", "f", "g"}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("variant", choices=sorted(VARIANTS))
    parser.add_argument("--size", default="3840x2160")
    parser.add_argument("--covers", default=COVERS_DEFAULT)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    width, height = (int(part) for part in args.size.lower().split("x"))
    covers = load_covers(args.covers, 1024) if args.variant in NEEDS_COVERS else None
    image = VARIANTS[args.variant]((width, height), covers) if covers else VARIANTS[args.variant]((width, height))
    image.save(args.out)
    print(f"{args.out}: {image.size[0]}x{image.size[1]}")


if __name__ == "__main__":
    main()
