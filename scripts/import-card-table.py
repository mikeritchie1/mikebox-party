"""Extract the supplied StS_BG_assets sheets into Card Table's WebP deck.

Run from the repository with Python and Pillow installed:
    python scripts/import-card-table.py
"""

import json
import re
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "StS_BG_assets"
OUTPUT = ROOT / "public" / "games" / "card-table"
SMALL_CARD_SETS = {"Potions", "Relics_Boss", "Relics_Common"}
SINGLE_CARDS = {"Ascension_Reference", "Kindling", "Reference", "Status_Dazed", "Status_Slime_Burn"}


def slices(name, image):
    if name in SMALL_CARD_SETS:
        width, height = 525, 750
    elif name.startswith(("Cards_", "Curse", "Elites_", "Enemies_", "Events", "Summons_", "Neows_Blessing")):
        width, height = 744, 1039
    elif name in SINGLE_CARDS or re.fullmatch(r"Boss_Act\d_(?!Summon_).+", name):
        yield None, image
        return
    else:
        return

    columns, extra_width = divmod(image.width, width)
    rows, extra_height = divmod(image.height, height)
    if extra_width or extra_height > 1 or not rows or not columns:
        raise ValueError(f"Unexpected grid for {name} ({image.width} × {image.height})")

    for row in range(rows):
        for column in range(columns):
            left, top = column * width, row * height
            card = image.crop((left, top, left + width, top + height))
            # Empty slots on these exports are solid black or transparent.
            sample = card.convert("RGBA").resize((24, 24))
            if any(a > 120 and max(r, g, b) > 15 for r, g, b, a in sample.get_flattened_data()):
                yield row * columns + column + 1, card


def name_for(stem):
    label = stem.removeprefix("Cards_").replace("_", " ")
    label = re.sub(r"Act(\d)", r"Act \1", label)
    label = re.sub(r"\bUpgrade$", "Upgraded", label)
    return label.replace("Neows", "Neow's")


def make_cover():
    cover = Image.new("RGBA", (1254, 1254), "#171d29")
    featured = [
        ("cards-ironclad-09", (50, 310), 19),
        ("cards-silent-06", (745, 301), -19),
        ("cards-defect-04", (393, 152), -4),
    ]
    for card_id, position, angle in featured:
        with Image.open(OUTPUT / "cards" / f"{card_id}.webp") as source:
            card = source.convert("RGBA").resize((440, 615), Image.Resampling.LANCZOS)
            cover.alpha_composite(card.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True), position)
    cover.convert("RGB").save(ROOT / "public" / "images" / "games" / "card-table.webp", quality=88)


def main():
    sheets = sorted(SOURCE.glob("*.png"))
    if not sheets:
        raise FileNotFoundError(f"No card sheets found in {SOURCE}")

    (OUTPUT / "cards").mkdir(parents=True, exist_ok=True)
    deck = []
    for source in sheets:
        stem = source.stem
        if stem.endswith("_Back"):
            continue
        with Image.open(source) as image:
            for slot, card in slices(stem, image):
                slug = stem.lower().replace("_", "-")
                card_id = slug if slot is None else f"{slug}-{slot:02}"
                label = name_for(stem)
                if slot is not None:
                    label = f"{label} · {slot}"
                card.thumbnail((940, 880), Image.Resampling.LANCZOS)
                card.save(OUTPUT / "cards" / f"{card_id}.webp", quality=86, method=4)
                deck.append({"id": card_id, "label": label, "width": card.width, "height": card.height})

    (OUTPUT / "deck.json").write_text(
        "[\n" + ",\n".join(json.dumps(card, ensure_ascii=False) for card in deck) + "\n]\n", encoding="utf-8"
    )
    make_cover()
    print(f"Imported {len(deck)} cards.")


if __name__ == "__main__":
    main()
