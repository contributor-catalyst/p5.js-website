from __future__ import annotations

import shutil
from pathlib import Path

from bs4 import BeautifulSoup, Tag

PROJECT_ROOT = Path(__file__).resolve().parent.parent
SOURCE_ROOT = PROJECT_ROOT / "dist" / "reference"
OUTPUT_ROOT = PROJECT_ROOT / "current-working-prototype" / "extracted-reference"


def find_documentation_content(soup: BeautifulSoup) -> Tag | None:
    content = soup.find("main", id="main-content")

    if content is None:
        content = soup.find("main")

    return content


def create_offline_page(
    original_soup: BeautifulSoup,
    main_content: Tag,
    page_title: str,
) -> str:
    output_soup = BeautifulSoup(
        """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title></title>
</head>
<body>
<main id="main-content"></main>
</body>
</html>
""",
        "html.parser",
    )

    title_tag = output_soup.find("title")

    if title_tag is not None:
        title_tag.string = page_title

    output_main = output_soup.find("main", id="main-content")

    if output_main is None:
        raise RuntimeError("Could not create output main element.")

    for child in list(main_content.children):
        output_main.append(child)

    original_head = original_soup.find("head")

    if original_head is not None:
        output_head = output_soup.find("head")

        if output_head is not None:
            for stylesheet in original_head.find_all(
                "link",
                rel=lambda value: value and "stylesheet" in value,
            ):
                output_head.append(stylesheet)

    return str(output_soup)


def extract_page(source_file: Path) -> bool:
    html = source_file.read_text(encoding="utf-8")
    soup = BeautifulSoup(html, "html.parser")

    main_content = find_documentation_content(soup)

    if main_content is None:
        print(f"Skipped: {source_file}")
        return False

    title = "p5.js Offline Reference"

    if soup.title and soup.title.string:
        title = soup.title.string.strip()

    relative_path = source_file.relative_to(SOURCE_ROOT)
    output_file = OUTPUT_ROOT / relative_path

    output_file.parent.mkdir(parents=True, exist_ok=True)

    extracted_html = create_offline_page(
        original_soup=soup,
        main_content=main_content,
        page_title=title,
    )

    output_file.write_text(extracted_html, encoding="utf-8")

    print(f"Extracted: {relative_path}")

    return True


def copy_reference_assets():
    asset_directories = [
        "_astro",
        "assets",
        "fonts",
        "images",
        "search-indices",
    ]

    for directory_name in asset_directories:
        source = PROJECT_ROOT / "dist" / directory_name
        destination = OUTPUT_ROOT / directory_name

        if not source.exists():
            continue

        shutil.copytree(source, destination, dirs_exist_ok=True)


def main():
    if not SOURCE_ROOT.exists():
        raise FileNotFoundError(
            "dist/reference does not exist. Run the Astro build first."
        )

    if OUTPUT_ROOT.exists():
        shutil.rmtree(OUTPUT_ROOT)

    OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)

    html_files = sorted(SOURCE_ROOT.rglob("*.html"))

    extracted_count = 0
    skipped_count = 0

    for source_file in html_files:
        if extract_page(source_file):
            extracted_count += 1
        else:
            skipped_count += 1

    copy_reference_assets()

    print()
    print("Extraction complete.")
    print(f"Extracted pages: {extracted_count}")
    print(f"Skipped pages: {skipped_count}")
    print(f"Output folder: {OUTPUT_ROOT}")


if __name__ == "__main__":
    main()