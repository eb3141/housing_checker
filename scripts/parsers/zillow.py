import json
import re
from typing import Any

from bs4 import BeautifulSoup

from parsers.airbnb import (
    _all_meta_contents,
    _bfs_find,
    _collect_jsonld,
    _infer_parking_pet,
    _meta,
    _walk_json,
)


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


def _is_rental_home_blob(o: Any) -> bool:
    if not isinstance(o, dict):
        return False
    if "zpid" not in o:
        return False
    if any(
        k in o
        for k in (
            "unformattedPrice",
            "price",
            "monthlyHoaFee",
            "resoFacts",
            "hdpUrl",
            "listingSubType",
            "homeStatus",
        )
    ):
        return True
    hs = o.get("homeStatus")
    if isinstance(hs, str) and "rent" in hs.lower():
        return True
    return False


def _find_rental_payload(next_data: dict[str, Any]) -> dict[str, Any] | None:
    props = _dig(next_data, "props", "pageProps")
    if isinstance(props, dict):
        for key in ("componentProps", "gdpClientCache", "initialData"):
            block = props.get(key)
            if isinstance(block, dict):
                for gdp_key, gdp_val in block.items():
                    if "zpid" in str(gdp_key) and isinstance(gdp_val, dict):
                        return gdp_val
        gp = props.get("gdpClientCache")
        if isinstance(gp, dict) and gp:
            first = next(iter(gp.values()), None)
            if isinstance(first, dict):
                return first

    hits = _bfs_find(next_data, _is_rental_home_blob, limit=5)
    for h in hits:
        if isinstance(h, dict):
            return h
    return None


def _full_address_from_meta(soup: BeautifulSoup) -> str | None:
    line1 = _meta(soup, property="og:street-address")
    locality = _meta(soup, property="og:locality")
    region = _meta(soup, property="og:region")
    postal = _meta(soup, property="og:postal-code") or _meta(soup, property="postal-code")
    parts = [p for p in (line1, locality, region, postal) if p]
    if parts:
        return ", ".join(parts)
    return None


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


def _ld_float_price(val: Any) -> float | None:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip()
    if not s:
        return None
    m = re.search(r"([\d,]+(?:\.\d{2})?)", s.replace(",", ""))
    if not m:
        return None
    try:
        return float(m.group(1).replace(",", ""))
    except ValueError:
        return None


_RES_LIKE = frozenset(
    {
        "Apartment",
        "SingleFamilyResidence",
        "House",
        "RentAction",
        "Residence",
        "Product",
        "Place",
        "Accommodation",
        "LodgingBusiness",
    }
)


def _jsonld_monthly_and_core(ld: list[dict[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "monthly": None,
        "address": None,
        "description": None,
        "title": None,
        "beds": None,
        "baths": None,
        "sqft": None,
        "images": [],
    }
    images: list[str] = out["images"]

    def pull_address(block: dict[str, Any]) -> None:
        addr = block.get("address")
        obj = block.get("object")
        if addr is None and isinstance(obj, dict):
            addr = obj.get("address")
        if isinstance(addr, dict) and not out["address"]:
            out["address"] = ", ".join(
                str(addr.get(k, ""))
                for k in ("streetAddress", "addressLocality", "addressRegion", "postalCode")
                if addr.get(k)
            ).strip(", ")
        elif isinstance(addr, str) and addr.strip() and not out["address"]:
            out["address"] = addr.strip()

    def pull_images(block: dict[str, Any]) -> None:
        for k in ("image", "images", "photo", "photos"):
            v = block.get(k)
            if isinstance(v, str) and v.startswith("http") and v not in images:
                images.append(v)
            elif isinstance(v, list):
                for x in v:
                    if isinstance(x, str) and x.startswith("http") and x not in images:
                        images.append(x)
                    elif isinstance(x, dict):
                        u = x.get("url")
                        if isinstance(u, str) and u.startswith("http") and u not in images:
                            images.append(u)

    for block in ld:
        t = block.get("@type")
        types = [str(x) for x in (t if isinstance(t, list) else [t] if t else [])]
        typed = any(x in _RES_LIKE for x in types)

        if typed:
            pull_address(block)
            pull_images(block)
            if not out["description"] and block.get("description"):
                out["description"] = str(block["description"])
            if not out["title"] and block.get("name"):
                out["title"] = str(block["name"])

        offers = block.get("offers")
        olist: list[Any] = []
        if isinstance(offers, dict):
            olist.append(offers)
        elif isinstance(offers, list):
            olist.extend(offers)
        for o in olist:
            if not isinstance(o, dict):
                continue
            price_spec = o.get("priceSpecification") or o.get("price")
            candidates: list[Any] = []
            if isinstance(price_spec, dict):
                candidates.append(price_spec)
            elif isinstance(price_spec, list):
                candidates.extend(price_spec)
            for ps in candidates:
                if not isinstance(ps, dict):
                    continue
                unit = str(ps.get("unitCode") or ps.get("unitText") or "").lower()
                if "mon" in unit or "month" in unit or not unit:
                    p = _ld_float_price(ps.get("price") or ps.get("value"))
                    if p is not None and out["monthly"] is None:
                        out["monthly"] = p
            p = _ld_float_price(o.get("price") or o.get("lowPrice") or o.get("highPrice"))
            if p is not None and out["monthly"] is None:
                if any(x in types for x in ("RentAction", "Offer", "AggregateOffer")):
                    out["monthly"] = p

        pr = block.get("price") or block.get("rent")
        if isinstance(pr, (int, float)) and out["monthly"] is None:
            out["monthly"] = float(pr)
        elif isinstance(pr, str) and out["monthly"] is None:
            pf = _ld_float_price(pr)
            if pf is not None:
                out["monthly"] = pf

        psr = block.get("priceRange")
        if isinstance(psr, str) and out["monthly"] is None:
            m = re.search(r"\$\s*([\d,]+(?:\.\d{2})?)", psr)
            if m:
                out["monthly"] = _ld_float_price(m.group(1))

        if typed:
            for k in ("numberOfRooms", "numberOfBedrooms"):
                v = block.get(k)
                if v is not None and out["beds"] is None:
                    f = _ld_float_price(v)
                    if f is not None:
                        out["beds"] = f
            nb = block.get("numberOfBathroomsTotal") or block.get("numberOfBathrooms")
            if nb is not None and out["baths"] is None:
                f = _ld_float_price(nb)
                if f is not None:
                    out["baths"] = f
            la = block.get("floorSize")
            if isinstance(la, dict):
                la = la.get("value")
            if la is not None and out["sqft"] is None:
                try:
                    out["sqft"] = int(float(str(la).replace(",", "")))
                except (TypeError, ValueError):
                    pass

    return out


async def parse_zillow(page) -> dict:
    html = await page.content()
    html_str = html.decode("utf-8", errors="replace") if isinstance(html, bytes) else str(html)
    soup = BeautifulSoup(html_str, "lxml")
    text_blob = soup.get_text("\n", strip=True)

    ld = _collect_jsonld(soup)
    ld_core = _jsonld_monthly_and_core(ld)

    title = ld_core["title"]
    description = ld_core["description"]
    address = ld_core["address"]
    monthly: float | None = ld_core["monthly"]
    beds = ld_core["beds"]
    baths = ld_core["baths"]
    sqft: int | None = ld_core["sqft"]
    images: list[str] = list(ld_core["images"])

    if not title:
        title = _meta(soup, property="og:title") or _meta(soup, name="title")
    if not description:
        description = _meta(soup, property="og:description") or _meta(soup, name="description") or None

    meta_addr = _full_address_from_meta(soup)
    if not address and meta_addr:
        address = meta_addr
    if not address:
        og_title = _meta(soup, property="og:title")
        if og_title and "|" in og_title:
            address = og_title.split("|")[-1].strip()

    for u in _all_meta_contents(soup, "og:image"):
        if u not in images:
            images.append(u)

    next_data = _extract_next_data(html_str)
    payload = _find_rental_payload(next_data) if next_data else None

    def visit_img(node: dict[str, Any]) -> None:
        for k in ("image", "images", "photo", "photos"):
            v = node.get(k)
            if isinstance(v, str) and v.startswith("http") and v not in images:
                images.append(v)
            elif isinstance(v, list):
                for x in v:
                    if isinstance(x, str) and x.startswith("http") and x not in images:
                        images.append(x)
                    elif isinstance(x, dict):
                        u = x.get("url")
                        if isinstance(u, str) and u.startswith("http") and u not in images:
                            images.append(u)
                        ms = x.get("mixedSources")
                        if isinstance(ms, dict):
                            u2 = ms.get("url")
                            if isinstance(u2, str) and u2.startswith("http") and u2 not in images:
                                images.append(u2)

    for block in ld:
        _walk_json(block, visit_img)

    if payload:
        _walk_json(payload, visit_img)

    for img in soup.find_all("img", src=True):
        src = str(img["src"])
        if "photos.zillowstatic" in src or "zillow" in src.lower():
            if src.startswith("http") and src not in images:
                images.append(src)
        for su in _parse_srcset(img.get("srcset")):
            low = su.lower()
            if ("zillow" in low or "zillowstatic" in low) and su not in images:
                images.append(su)

    currency = "USD"
    if monthly is None and (pa := _meta(soup, property="og:price:amount")):
        try:
            monthly = float(pa)
        except ValueError:
            pass

    amenities: list[str] = []
    lease_terms: str | None = None

    if payload:
        if monthly is None:
            for key in ("unformattedPrice", "price", "monthlyHoaFee"):
                v = payload.get(key)
                if isinstance(v, (int, float)):
                    monthly = float(v)
                    break
                if isinstance(v, str) and re.search(r"\d", v):
                    m = re.search(r"([\d,]+)", v)
                    if m:
                        try:
                            monthly = float(m.group(1).replace(",", ""))
                            break
                        except ValueError:
                            pass
        for _, raw in (("bedrooms", payload.get("bedrooms")), ("beds", payload.get("beds"))):
            if beds is None and raw is not None:
                try:
                    beds = float(raw)
                    break
                except (TypeError, ValueError):
                    pass
        for _, raw in (("bathrooms", payload.get("bathrooms")), ("baths", payload.get("baths"))):
            if baths is None and raw is not None:
                try:
                    baths = float(raw)
                    break
                except (TypeError, ValueError):
                    pass
        sf = payload.get("livingArea") or payload.get("area")
        if sqft is None and sf is not None:
            try:
                sqft = int(float(sf))
            except (TypeError, ValueError):
                sqft = None
        if not description:
            description = payload.get("description") or None
        res = payload.get("resoFacts") or {}
        if isinstance(res, dict):
            list_keys = (
                "interiorFeatures",
                "appliances",
                "communityFeatures",
                "exteriorFeatures",
                "flooring",
                "cooling",
                "heating",
                "laundryFeatures",
                "parkingFeatures",
                "accessibilityFeatures",
            )
            for lk in list_keys:
                for a in res.get(lk) or []:
                    if isinstance(a, str) and a not in amenities:
                        amenities.append(a)
            lt = res.get("leaseTerm")
            if lt:
                lease_terms = str(lt) if not isinstance(lt, list) else ", ".join(map(str, lt))
            av = res.get("availabilityDate") or res.get("onMarketDate")
            if av and lease_terms:
                lease_terms = f"{lease_terms}; available: {av}"
            elif av:
                lease_terms = f"available: {av}"

    if beds is None and (m := re.search(r"(\d+(?:\.\d+)?)\s*(?:bd|bed|bedroom)\b", text_blob, re.I)):
        try:
            beds = float(m.group(1))
        except ValueError:
            pass
    if baths is None and (m := re.search(r"(\d+(?:\.\d+)?)\s*(?:ba|bath|bathroom)\b", text_blob, re.I)):
        try:
            baths = float(m.group(1))
        except ValueError:
            pass
    if sqft is None and (m := re.search(r"([\d,]+)\s*sq\.?\s*ft", text_blob, re.I)):
        try:
            sqft = int(m.group(1).replace(",", ""))
        except ValueError:
            pass
    if monthly is None:
        for pat in (
            r"\$\s*([\d,]+(?:\.\d{2})?)\s*/\s*mo\b",
            r"\$\s*([\d,]+(?:\.\d{2})?)\s+per\s+month",
            r"\brent\b[^$]{0,40}\$\s*([\d,]+(?:\.\d{2})?)",
        ):
            if m := re.search(pat, text_blob, re.I):
                try:
                    monthly = float(m.group(1).replace(",", ""))
                    break
                except ValueError:
                    pass

    policy_parts = [description or "", title or "", "\n".join(amenities)]
    if payload and isinstance(payload.get("resoFacts"), dict):
        rf = payload["resoFacts"]
        for k in ("parkingFeatures", "petFeatures", "otherFacts", "atAGlanceFacts"):
            v = rf.get(k)
            if isinstance(v, list):
                policy_parts.append("\n".join(str(x) for x in v if x))
            elif isinstance(v, str) and v.strip():
                policy_parts.append(v)
    policy_blob = "\n".join(str(p) for p in policy_parts if str(p).strip())
    parking, pet_policy = _infer_parking_pet(policy_blob or None)
    if payload and isinstance(payload.get("resoFacts"), dict):
        pf = payload["resoFacts"].get("parkingFeatures")
        if isinstance(pf, list) and pf and not parking:
            parking = ", ".join(str(x) for x in pf[:5])

    return {
        "source": "zillow",
        "title": title,
        "price": {"amount": monthly, "currency": currency, "period": "month"},
        "address": address,
        "description": description,
        "images": images[:50],
        "beds": beds,
        "baths": baths,
        "sqft": sqft,
        "amenities": amenities,
        "parking": parking,
        "petPolicy": pet_policy,
        "leaseTerms": lease_terms,
        "host": {},
        "reviewSummary": {},
    }
