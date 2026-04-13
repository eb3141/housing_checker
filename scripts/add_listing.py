import argparse
import asyncio
import json
import sys
import traceback
from pathlib import Path

_SCRIPTS_DIR = Path(__file__).resolve().parent
if str(_SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS_DIR))

import config  # noqa: E402
from enricher import enrich_listing  # noqa: E402
from scraper import _print_summary, scrape_listing  # noqa: E402


def _update_enriched_index(filename: str) -> None:
    base = config.RAW_LISTINGS_DIR / "enriched"
    index_path = base / "index.json"
    entries: list[str] = []
    if index_path.exists():
        try:
            entries = json.loads(index_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            entries = []
    if not isinstance(entries, list):
        entries = []
    if filename not in entries:
        entries.append(filename)
        entries.sort()
    index_path.write_text(json.dumps(entries, indent=2), encoding="utf-8")


async def _async_main(url: str) -> int:
    try:
        raw = await scrape_listing(url)
    except Exception as exc:
        print(f"Scrape failed: {exc}", file=sys.stderr)
        traceback.print_exc()
        return 1
    raw_path = config.RAW_LISTINGS_DIR / f"{raw['id']}.json"
    _print_summary(raw, raw_path)
    try:
        enriched = enrich_listing(raw)
    except Exception as exc:
        print(f"Enrich failed: {exc}", file=sys.stderr)
        traceback.print_exc()
        return 1

    out_dir = config.RAW_LISTINGS_DIR / "enriched"
    out_dir.mkdir(parents=True, exist_ok=True)
    fname = f"{raw['id']}.json"
    path = out_dir / fname
    path.write_text(json.dumps(enriched, indent=2, default=str), encoding="utf-8")
    _update_enriched_index(fname)
    print("Saved enriched:", path)
    return 0


def main() -> None:
    p = argparse.ArgumentParser(description="Scrape and enrich a listing URL.")
    p.add_argument("url", help="Listing page URL")
    args = p.parse_args()
    raise SystemExit(asyncio.run(_async_main(args.url)))


if __name__ == "__main__":
    main()
