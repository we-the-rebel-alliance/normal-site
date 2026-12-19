"""Rebuild the Latin web fonts with fonttools 4.69.1 and brotli 1.2.1.
The complete families and their original OFL files stay in src/assets/fonts.
"""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

fonts = Path(__file__).resolve().parents[1] / "src/assets/fonts"
points = set(range(32, 256)) | set(map(ord, "ŒœŠšŸŽž€™–—‘’“”•…←↑→↓↗−"))
# Keep the original vertical bounds to avoid a shift during font swap.
points.update([0x01FA, 0x0347])
for stem in ["InterVariable", "OpenMono-Regular"]:
    font = TTFont(fonts / (stem + ".woff2"), recalcTimestamp=False)
    options = subset.Options()
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.name_legacy = True
    options.glyph_names = True
    processor = subset.Subsetter(options=options)
    processor.populate(unicodes=points)
    processor.subset(font)
    font.save(fonts / (stem + "-Latin.woff2"))
