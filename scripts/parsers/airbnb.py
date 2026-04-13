import json
import re
from collections import deque
from typing import Any

from bs4 import BeautifulSoup

_PARKING_KW = re.compile(
    r"\b(parking|garage|carport|driveway|street parking|valet|self-?park)\b",
    re.I,
)
_PET_KW = re.compile(
    r"\b(pets?|dogs?|cats?|pet[- ]friendly|no pets|pets? (?:not )?allowed|service animals?)\b",
    re.I,
)


def _walk_json(obj: Any, visitor: Any) -> None:
    if isinstance(obj, dict):
        visitor(obj)
        for v in obj.values():
            _walk_json(v, visitor)
    elif isinstance(obj, list):
        for item in obj:
            _walk_json(item, visitor)


def _collect_jsonld(soup: BeautifulSoup) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for tag in soup.find_all("script", type=lambda t: t and "ld+json" in str(t).lower()):
        raw = (tag.string or tag.get_text() or "").strip()
        if not raw:
            continue
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            continue
        if isinstance(data, list):
            out.extend(d for d in data if isinstance(d, dict))
        elif isinstance(data, dict):
            out.append(data)
    return out


def _meta(soup: BeautifulSoup, prop: str | None = None, name: str | None = None) -> str | None:
    if prop:
        tag = soup.find("meta", property=prop)
        if tag and tag.get("content"):
            return str(tag["content"]).strip()
    if name:
        tag = soup.find("meta", attrs={"name": name})
        if tag and tag.get("content"):
            return str(tag["content"]).strip()
    return None


def _all_meta_contents(soup: BeautifulSoup, prop: str) -> list[str]:
    out: list[str] = []
    for tag in soup.find_all("meta", property=prop):
        c = tag.get("content")
        if c:
            s = str(c).strip()
            if s and s not in out:
                out.append(s)
    return out


def _ld_images(block: dict[str, Any], bucket: list[str]) -> None:
    if "image" not in block:
        return
    img = block["image"]
    if isinstance(img, str) and img.startswith("http"):
        if img not in bucket:
            bucket.append(img)
    elif isinstance(img, dict) and img.get("url"):
        u = str(img["url"])
        if u.startswith("http") and u not in bucket:
            bucket.append(u)
    elif isinstance(img, list):
        for x in img:
            if isinstance(x, str) and x.startswith("http") and x not in bucket:
                bucket.append(x)
            elif isinstance(x, dict) and x.get("url"):
                u = str(x["url"])
                if u.startswith("http") and u not in bucket:
                    bucket.append(u)


def _infer_parking_pet(description: str | None) -> tuple[str | None, str | None]:
    if not description:
        return None, None
    parking = pet = None
    if (m := _PARKING_KW.search(description)):
        parking = description[max(0, m.start() - 40) : m.end() + 80].strip()
    if (m := _PET_KW.search(description)):
        pet = description[max(0, m.start() - 40) : m.end() + 80].strip()
    return parking, pet


def _extract_next_data(html: str) -> dict[str, Any] | None:
    m = re.search(
        r'<script[^>]+id="__NEXT_DATA__"[^>]*>([^<]+)</script>',
        html,
        re.I,
    )
    if not m:
        return None
    try:
        return json.loads(m.group(1))
    except json.JSONDecodeError:
        return None


def _dig(d: Any, *keys: str) -> Any:
    cur = d
    for k in keys:
        if not isinstance(cur, dict) or k not in cur:
            return None
        cur = cur[k]
    return cur


def _bfs_find(
    root: Any,
    predicate: Any,
    limit: int = 1,
) -> list[Any]:
    found: list[Any] = []
    q: deque[Any] = deque([root])
    seen: set[int] = set()
    while q and len(found) < limit:
        cur = q.popleft()
        oid = id(cur)
        if oid in seen:
            continue
        seen.add(oid)
        if predicate(cur):
            found.append(cur)
            if len(found) >= limit:
                break
        if isinstance(cur, dict):
            q.extend(cur.values())
        elif isinstance(cur, list):
            q.extend(cur)
    return found


def _find_reviews_list(obj: Any) -> list[dict[str, Any]]:
    hits = _bfs_find(
        obj,
        lambda o: isinstance(o, dict)
        and isinstance(o.get("reviews"), list)
        and bool(o["reviews"])
        and isinstance(o["reviews"][0], dict),
        limit=12,
    )
    for h in hits:
        lst = h["reviews"]
        if any(k in lst[0] for k in ("comments", "comment", "text", "publicReview")):
            return lst
    return []


def _pick_listing_blob(obj: Any) -> dict[str, Any] | None:
    cands = _bfs_find(
        obj,
        lambda o: isinstance(o, dict)
        and ("beds" in o or "bedrooms" in o)
        and ("baths" in o or "bathrooms" in o)
        and any(k in o for k in ("price", "name", "title", "p3SummaryTitle", "listingTitle")),
        limit=3,
    )
    for c in cands:
        if isinstance(c, dict):
            return c
    cands2 = _bfs_find(
        obj,
        lambda o: isinstance(o, dict) and "p3SummaryTitle" in o and "listingLat" in o,
        limit=1,
    )
    if cands2 and isinstance(cands2[0], dict):
        return cands2[0]
    return None


def _pick_host_blob(obj: Any) -> dict[str, Any] | None:
    for keys in (
        frozenset({"name", "isSuperhost"}),
        frozenset({"smartName", "isSuperhost"}),
        frozenset({"firstName", "isSuperhost"}),
        frozenset({"name", "memberSince"}),
        frozenset({"name", "responseRate"}),
    ):
        hits = _bfs_find(
            obj,
            lambda o, k=keys: isinstance(o, dict) and k.issubset(o.keys()),
            limit=1,
        )
        if hits and isinstance(hits[0], dict):
            return hits[0]
    return None


def _normalize_review_row(r: dict[str, Any]) -> dict[str, Any] | None:
    text = r.get("comments") or r.get("comment") or r.get("text") or r.get("publicReview")
    if not text:
        return None
    author = r.get("reviewerName") or r.get("author")
    rev = r.get("reviewer")
    if not author and isinstance(rev, dict):
        author = rev.get("firstName") or rev.get("smartName") or rev.get("name")
    dt = r.get("createdAt") or r.get("localizedDate") or r.get("created_at")
    rating = r.get("rating")
    try:
        rating_f = float(rating) if rating is not None else None
    except (TypeError, ValueError):
        rating_f = None
    return {
        "author": str(author) if author else "",
        "date": str(dt) if dt else "",
        "rating": rating_f,
        "text": str(text)[:2000],
    }


def _jsonld_price_and_rating(ld: list[dict[str, Any]]) -> tuple[float | None, dict[str, Any] | None]:
    price_amount: float | None = None
    agg: dict[str, Any] | None = None

    def offers_price(block: dict[str, Any]) -> float | None:
        offers = block.get("offers")
        candidates: list[Any] = []
        if isinstance(offers, dict):
            candidates.append(offers)
        elif isinstance(offers, list):
            candidates.extend(offers)
        for o in candidates:
            if not isinstance(o, dict):
                continue
            for k in ("price", "lowPrice", "highPrice"):
                v = o.get(k)
                if v is None:
                    continue
                try:
                    return float(str(v).replace(",", ""))
                except (TypeError, ValueError):
                    pass
        return None

    for block in ld:
        ap = offers_price(block)
        if ap is not None and price_amount is None:
            price_amount = ap
        ar = block.get("aggregateRating")
        if isinstance(ar, dict) and ar.get("ratingValue") is not None:
            agg = ar
    return price_amount, agg


def _parse_srcset(srcset: str | None) -> list[str]:
    if not srcset:
        return []
    urls: list[str] = []
    for part in srcset.split(","):
        p = part.strip().split()
        if p and p[0].startswith("http"):
            u = p[0]
            if u not in urls:
                urls.append(u)
    return urls


def _ld_apply_listing_blocks(
    ld: list[dict[str, Any]],
) -> dict[str, Any]:
    title = description = address = None
    amenities: list[str] = []
    beds = baths = None
    images: list[str] = []

    for block in ld:
        t = block.get("@type")
        types = [str(x) for x in (t if isinstance(t, list) else [t] if t else [])]
        if not any(
            x in ("VacationRental", "LodgingBusiness", "Product", "Apartment", "Accommodation", "HotelRoom")
            for x in types
        ):
            continue
        addr = block.get("address")
        if isinstance(addr, dict) and not address:
            address = ", ".join(
                str(addr.get(k, ""))
                for k in ("streetAddress", "addressLocality", "addressRegion", "postalCode")
                if addr.get(k)
            ).strip(", ")
        elif isinstance(addr, str) and addr.strip() and not address:
            address = addr.strip()
        if not description and block.get("description"):
            description = str(block["description"])
        if not title and block.get("name"):
            title = str(block["name"])
        feats = block.get("amenityFeature")
        if isinstance(feats, list):
            for feat in feats:
                if isinstance(feat, dict) and feat.get("name"):
                    n = str(feat["name"])
                    if n not in amenities:
                        amenities.append(n)
        n = block.get("numberOfRooms")
        if n is not None and beds is None:
            try:
                beds = float(n)
            except (TypeError, ValueError):
                pass
        _ld_images(block, images)

    return {
        "title": title,
        "description": description,
        "address": address,
        "amenities": amenities,
        "beds": beds,
        "baths": baths,
        "images": images,
    }


async def parse_airbnb(page) -> dict:
    html = await page.content()
    html_str = html.decode("utf-8", errors="replace") if isinstance(html, bytes) else str(html)
    soup = BeautifulSoup(html_str, "lxml")
    text_blob = soup.get_text("\n", strip=True)

    ld = _collect_jsonld(soup)
    ld_fields = _ld_apply_listing_blocks(ld)
    ld_price, ld_agg = _jsonld_price_and_rating(ld)

    title = ld_fields["title"]
    description = ld_fields["description"]
    address = ld_fields["address"]
    amenities: list[str] = list(ld_fields["amenities"])
    beds = ld_fields["beds"]
    baths = ld_fields["baths"]
    images: list[str] = list(ld_fields["images"])

    for block in ld:
        feats = block.get("amenityFeature")
        if isinstance(feats, list):
            for feat in feats:
                if isinstance(feat, dict) and feat.get("name"):
                    n = str(feat["name"])
                    if n not in amenities:
                        amenities.append(n)
        n = block.get("numberOfRooms")
        if n is not None and beds is None:
            try:
                beds = float(n)
            except (TypeError, ValueError):
                pass
        _ld_images(block, images)

    if not title:
        title = _meta(soup, property="og:title") or _meta(soup, name="title")
    if not description:
        description = _meta(soup, property="og:description") or _meta(soup, name="description") or None

    meta_parts = [
        _meta(soup, property="og:street-address"),
        _meta(soup, property="og:locality"),
        _meta(soup, property="og:region"),
        _meta(soup, property="og:postal-code") or _meta(soup, property="postal-code"),
        _meta(soup, property="og:country-name"),
    ]
    meta_addr = ", ".join(p for p in meta_parts if p)
    if not address and meta_addr:
        address = meta_addr

    for u in _all_meta_contents(soup, "og:image"):
        if u not in images:
            images.append(u)

    next_data = _extract_next_data(html_str)
    listing_blob = _pick_listing_blob(next_data) if next_data else None
    host_blob = _pick_host_blob(next_data) if next_data else None

    for img in soup.find_all("img", src=True):
        src = str(img["src"])
        if src.startswith("http") and ("muscache" in src or "pictures" in src):
            if src not in images:
                images.append(src)
        for su in _parse_srcset(img.get("srcset")):
            if ("muscache" in su or "pictures" in su) and su not in images:
                images.append(su)

    price_amount: float | None = ld_price
    currency = "USD"
    if pa := _meta(soup, property="og:price:amount"):
        try:
            price_amount = float(pa)
        except ValueError:
            pass
    if pc := _meta(soup, property="og:price:currency"):
        currency = pc

    if isinstance(listing_blob, dict):
        if price_amount is None and listing_blob.get("price") is not None:
            p = listing_blob["price"]
            try:
                price_amount = float(p)
            except (TypeError, ValueError):
                if isinstance(p, dict):
                    for k in ("amount", "total", "value"):
                        v = p.get(k)
                        if v is not None:
                            try:
                                price_amount = float(v)
                                break
                            except (TypeError, ValueError):
                                pass
        if not description and listing_blob.get("description"):
            description = str(listing_blob["description"])
        if isinstance(listing_blob.get("amenities"), list):
            for a in listing_blob["amenities"]:
                if isinstance(a, str) and a not in amenities:
                    amenities.append(a)
                elif isinstance(a, dict):
                    t = a.get("title") or a.get("name")
                    if t and str(t) not in amenities:
                        amenities.append(str(t))
        for bk in ("beds", "bedrooms"):
            if beds is None and listing_blob.get(bk) is not None:
                try:
                    beds = float(listing_blob[bk])
                    break
                except (TypeError, ValueError):
                    pass
        for bk in ("baths", "bathrooms"):
            if baths is None and listing_blob.get(bk) is not None:
                try:
                    baths = float(listing_blob[bk])
                    break
                except (TypeError, ValueError):
                    pass

    for path in (
        ("props", "pageProps", "listingInfo", "listing"),
        ("props", "pageProps", "bootstrapData", "listing"),
    ):
        q = _dig(next_data, *path) if next_data else None
        if isinstance(q, dict):
            if price_amount is None and q.get("price") is not None:
                try:
                    price_amount = float(q["price"])
                except (TypeError, ValueError):
                    pass
            if not description and q.get("description"):
                description = str(q["description"])
            if isinstance(q.get("amenities"), list):
                for a in q["amenities"]:
                    if isinstance(a, str) and a not in amenities:
                        amenities.append(a)
                    elif isinstance(a, dict) and (t := a.get("title")):
                        t = str(t)
                        if t not in amenities:
                            amenities.append(t)
            if beds is None and q.get("beds") is not None:
                try:
                    beds = float(q["beds"])
                except (TypeError, ValueError):
                    pass
            if baths is None and q.get("baths") is not None:
                try:
                    baths = float(q["baths"])
                except (TypeError, ValueError):
                    pass

    if beds is None and (m := re.search(r"(\d+(?:\.\d+)?)\s*(?:bed|bedroom|br)\b", text_blob, re.I)):
        try:
            beds = float(m.group(1))
        except ValueError:
            pass
    if baths is None and (m := re.search(r"(\d+(?:\.\d+)?)\s*(?:bath|bathroom|ba)\b", text_blob, re.I)):
        try:
            baths = float(m.group(1))
        except ValueError:
            pass

    if price_amount is None and (
        m := re.search(r"\$\s*([\d,]+(?:\.\d{2})?)\s*(?:per\s*)?night", text_blob, re.I)
    ):
        try:
            price_amount = float(m.group(1).replace(",", ""))
        except ValueError:
            pass

    policy_blob = "\n".join(
        str(x) for x in [description or "", title or "", "\n".join(amenities)] if str(x).strip()
    )
    parking, pet_policy = _infer_parking_pet(policy_blob or None)

    host: dict[str, Any] = {
        "name": None,
        "memberSince": None,
        "isSuperhost": None,
        "identityVerified": None,
        "responseRate": None,
        "totalReviews": None,
    }

    if isinstance(host_blob, dict):
        host["name"] = host_blob.get("name") or host_blob.get("smartName") or host_blob.get("firstName")
        host["memberSince"] = host_blob.get("memberSince") or host_blob.get("createdAt")
        host["isSuperhost"] = host_blob.get("isSuperhost")
        host["identityVerified"] = host_blob.get("identityVerified") or host_blob.get("identity_verified")
        host["responseRate"] = host_blob.get("responseRate") or host_blob.get("response_rate")
        tr = host_blob.get("revieweeCount") or host_blob.get("reviewCount") or host_blob.get("reviewsCount")
        if tr is not None:
            try:
                host["totalReviews"] = int(float(str(tr).replace(",", "")))
            except (TypeError, ValueError):
                host["totalReviews"] = tr

    if next_data:
        h = _dig(next_data, "props", "pageProps", "listingInfo", "listing", "primaryHost")
        if not isinstance(h, dict):
            h = _dig(next_data, "props", "pageProps", "bootstrapData", "listing", "user")
        if isinstance(h, dict):
            host["name"] = host["name"] or h.get("name") or h.get("smartName")
            host["memberSince"] = host["memberSince"] or h.get("memberSince") or h.get("createdAt")
            host["isSuperhost"] = (
                host["isSuperhost"] if host["isSuperhost"] is not None else h.get("isSuperhost")
            )
            host["identityVerified"] = (
                host["identityVerified"]
                if host["identityVerified"] is not None
                else h.get("identityVerified")
            )
            host["responseRate"] = host["responseRate"] or h.get("responseRate") or h.get("response_rate")
            if host["totalReviews"] is None:
                tr = h.get("revieweeCount") or h.get("reviewCount")
                if tr is not None:
                    try:
                        host["totalReviews"] = int(float(str(tr).replace(",", "")))
                    except (TypeError, ValueError):
                        host["totalReviews"] = tr

    if host["name"] is None and (hm := re.search(r"Hosted by\s+([^\n]+)", text_blob, re.I)):
        host["name"] = hm.group(1).strip()[:120]

    review_summary: dict[str, Any] = {
        "overallRating": None,
        "totalReviews": None,
        "categoryBreakdown": [],
        "recentExcerpts": [],
    }

    if isinstance(ld_agg, dict):
        rv = ld_agg.get("ratingValue")
        if rv is not None:
            try:
                review_summary["overallRating"] = float(str(rv).replace(",", ""))
            except (TypeError, ValueError):
                pass
        rc = ld_agg.get("reviewCount") or ld_agg.get("ratingCount")
        if rc is not None:
            try:
                review_summary["totalReviews"] = int(float(str(rc).replace(",", "")))
            except (TypeError, ValueError):
                review_summary["totalReviews"] = rc

    rev_meta = _dig(next_data, "props", "pageProps", "reviewsMetadata") if next_data else None
    if not isinstance(rev_meta, dict):
        hits = _bfs_find(
            next_data,
            lambda o: isinstance(o, dict) and ("ratingAverage" in o or "categoryRatings" in o),
            limit=1,
        )
        rev_meta = hits[0] if hits else None
    if isinstance(rev_meta, dict):
        if rev_meta.get("ratingAverage") is not None:
            try:
                review_summary["overallRating"] = float(rev_meta["ratingAverage"])
            except (TypeError, ValueError):
                pass
        tr = rev_meta.get("reviewCount") or rev_meta.get("reviewsCount")
        if tr is not None:
            try:
                review_summary["totalReviews"] = int(float(str(tr).replace(",", "")))
            except (TypeError, ValueError):
                review_summary["totalReviews"] = tr
        cats = rev_meta.get("categoryRatings") or rev_meta.get("category_ratings")
        if isinstance(cats, list):
            for c in cats[:20]:
                if not isinstance(c, dict):
                    continue
                label = c.get("label") or c.get("name") or c.get("category") or c.get("localizedTitle")
                rating = c.get("rating") or c.get("score") or c.get("localizedRating")
                rf: float | None = None
                if rating is not None:
                    try:
                        rf = float(str(rating).replace(",", ""))
                    except (TypeError, ValueError):
                        rf = None
                review_summary["categoryBreakdown"].append(
                    {"category": str(label) if label else "", "rating": rf if rf is not None else rating}
                )

    reviews_list = _dig(next_data, "props", "pageProps", "reviews") if next_data else None
    if not isinstance(reviews_list, list):
        reviews_list = _find_reviews_list(next_data) if next_data else []
    if isinstance(reviews_list, list):
        for r in reviews_list[:10]:
            if isinstance(r, dict) and (row := _normalize_review_row(r)):
                review_summary["recentExcerpts"].append(row)

    if review_summary["overallRating"] is None and (
        m := re.search(r"([\d.]+)\s*(?:out of|\/)\s*5", text_blob)
    ):
        try:
            review_summary["overallRating"] = float(m.group(1))
        except ValueError:
            pass

    if len(review_summary["recentExcerpts"]) < 10:
        for block in soup.find_all(True):
            tid = block.get("data-testid")
            if not tid or "review" not in str(tid).lower():
                continue
            t = block.get_text(" ", strip=True)
            if len(t) > 40:
                review_summary["recentExcerpts"].append(
                    {"author": "", "date": "", "rating": None, "text": t[:500]}
                )
            if len(review_summary["recentExcerpts"]) >= 10:
                break

    return {
        "source": "airbnb",
        "title": title,
        "price": {"amount": price_amount, "currency": currency, "period": "night"},
        "address": address,
        "description": description,
        "images": images[:50],
        "beds": beds,
        "baths": baths,
        "sqft": None,
        "amenities": amenities,
        "parking": parking,
        "petPolicy": pet_policy,
        "leaseTerms": None,
        "host": host,
        "reviewSummary": review_summary,
    }
