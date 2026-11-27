"""Génère les 6 visuels de démonstration du portfolio F&A Design."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).parent
PALETTES = [
    ((38, 32, 26), (201, 173, 120), "Identité visuelle"),
    ((25, 32, 42), (174, 189, 204), "Design web"),
    ((48, 34, 30), (214, 191, 176), "Print & affiche"),
    ((32, 37, 27), (196, 204, 176), "Réseaux sociaux"),
    ((35, 28, 42), (215, 201, 226), "Branding"),
    ((40, 34, 20), (232, 218, 168), "Projet personnalisé"),
]

W, H = 1200, 900


def font(size, bold=False):
    candidates = [
        "C:/Windows/Fonts/georgiab.ttf" if bold else "C:/Windows/Fonts/georgia.ttf",
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


for index, (dark, light, label) in enumerate(PALETTES, start=1):
    img = Image.new("RGB", (W, H))
    draw = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        color = tuple(int(dark[c] * (1 - t) + light[c] * t) for c in range(3))
        draw.line((0, y, W, y), fill=color)

    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    o = ImageDraw.Draw(overlay)
    o.ellipse((W - 420, -180, W + 220, 460), fill=(255, 255, 255, 26))
    o.ellipse((-180, H - 380, 360, H + 180), fill=(255, 255, 255, 18))
    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    draw = ImageDraw.Draw(img)

    draw.rounded_rectangle((90, 90, 250, 152), radius=30, fill=(255, 255, 255, 40))
    draw.text((112, 103), "F&A", font=font(34, True), fill=(255, 255, 255))
    draw.text((90, H - 250), label.upper(), font=font(30), fill=(255, 255, 255))
    draw.text((86, H - 180), "F&A Design", font=font(76, True), fill=(255, 255, 255))
    draw.text((90, H - 85), "PORTFOLIO — APERÇU DE PROJET", font=font(24), fill=(255, 255, 255))

    out = HERE / f"projet-{index}.jpg"
    img.save(out, "JPEG", quality=86, optimize=True)
    print(out.name)
