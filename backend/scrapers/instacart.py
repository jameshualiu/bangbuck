import asyncio
import logging
import re
import urllib.parse
from playwright.async_api import async_playwright
from playwright_stealth import Stealth
from .base import ProductResult

logger = logging.getLogger(__name__)

DEFAULT_SLUGS = ["safeway", "kroger", "whole-foods", "aldi", "target"]

# Instacart store slug → retailer's own site-search URL. Products from stores
# not listed here get url=None, and the frontend falls back to a Google search.
RETAILER_SEARCH_URLS = {
    "safeway": "https://www.safeway.com/shop/search-results.html?q={q}",
    "kroger": "https://www.kroger.com/search?query={q}",
    "whole-foods": "https://www.wholefoodsmarket.com/search?text={q}",
    "aldi": "https://www.aldi.us/results?q={q}",
    "target": "https://www.target.com/s?searchTerm={q}",
    "total-wine-more": "https://www.totalwine.com/search/all?text={q}",
    "costco": "https://www.costco.com/CatalogSearch?dept=All&keyword={q}",
    "sprouts": "https://shop.sprouts.com/search?search_term={q}",
}


def _retailer_search_url(slug: str, query: str) -> str | None:
    template = RETAILER_SEARCH_URLS.get(slug)
    if not template:
        return None
    return template.format(q=urllib.parse.quote_plus(query))


class InstacartScraper:
    def search(self, query: str, zip_code: str, slugs: list[str] | None = None) -> list[ProductResult]:
        return asyncio.run(self._search_async(query, zip_code, slugs or DEFAULT_SLUGS))

    async def _search_async(self, query: str, zip_code: str, slugs: list[str]) -> list[ProductResult]:
        sem = asyncio.Semaphore(3)

        async def bounded_search(slug: str) -> list[ProductResult]:
            async with sem:
                try:
                    return await self._search_store(query, zip_code, slug)
                except Exception as e:
                    logger.warning(f"Skipping {slug} due to error: {e}")
                    return []

        nested = await asyncio.gather(*[bounded_search(s) for s in slugs])
        results = [item for sublist in nested for item in sublist]
        logger.info(f"Total products found: {len(results)}")
        return results

    async def _search_store(self, query: str, zip_code: str, slug: str) -> list[ProductResult]:
        results: list[ProductResult] = []
        response_tasks: set[asyncio.Task] = set()

        async def process_response(response):
            try:
                body = await response.json()
                items = body.get("data", {}).get("items", [])
                for item in items:
                    product = _parse_item(item, slug, query)
                    if product and _is_relevant(product.product_name, query):
                        results.append(product)
            except Exception as e:
                logger.error(f"Failed to parse Items for {slug}: {e}")

        def handle_response(response):
            if response.status != 200 or "instacart.com" not in response.url:
                return
            if "operationName=Items" not in response.url:
                return
            task = asyncio.ensure_future(process_response(response))
            response_tasks.add(task)
            task.add_done_callback(response_tasks.discard)

        try:
            async with async_playwright() as p:
                browser = await p.chromium.launch(headless=True)
                context = await browser.new_context(
                    user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
                )
                await context.add_cookies([
                    {"name": "postal_code", "value": zip_code, "domain": ".instacart.com", "path": "/", "sameSite": "Lax"},
                ])
                page = await context.new_page()
                await Stealth().apply_stealth_async(page)
                page.on("response", handle_response)

                storefront_url = f"https://www.instacart.com/store/{slug}/"
                logger.info(f"Searching {slug}: {storefront_url} (query={query!r})")
                try:
                    await page.goto(storefront_url, wait_until="domcontentloaded", timeout=30000)
                    await asyncio.sleep(3)
                    # Dismiss any auth/login modal that blocks interaction
                    try:
                        modal = page.locator(".ReactModal__Overlay, .AuthModal__Overlay, [aria-modal='true']").first
                        if await modal.is_visible():
                            await page.keyboard.press("Escape")
                            await asyncio.sleep(0.5)
                    except Exception:
                        pass
                    # Type into the search box so React owns the query in state
                    search_input = page.locator("#search-bar-input, input[type='search'], input[placeholder*='earch']").first
                    await search_input.wait_for(state="visible", timeout=8000)
                    await page.evaluate("document.querySelector('#search-bar-input, input[type=\"search\"]').focus()")
                    await search_input.fill(query)
                    await search_input.press("Enter")
                    await asyncio.sleep(6)
                except Exception as e:
                    logger.warning(f"Failed to load/search {slug}: {e}")

                if response_tasks:
                    await asyncio.gather(*response_tasks, return_exceptions=True)
                await browser.close()
        except Exception as e:
            logger.error(f"Browser error for {slug}: {e}")

        logger.info(f"  {slug}: {len(results)} products")
        return results


def _parse_item(item: dict, slug: str, query: str = "") -> ProductResult | None:
    name = item.get("name", "")
    if not name:
        return None

    # Price lives at price.viewSection.itemCard (as of 2026-06)
    item_card = item.get("price", {}).get("viewSection", {}).get("itemCard", {})
    price_str = item_card.get("priceString", "")
    per_unit_str = item_card.get("pricingUnitString", "")  # e.g. "$4.09 / lb"

    try:
        # priceString can be "$8.70" or "$34.36 /pkg (est.)" — take the first token
        price = float(re.sub(r"[^\d.]", "", price_str.split()[0])) if price_str else 0.0
    except (ValueError, IndexError):
        price = 0.0

    if price <= 0:
        return None

    # Check availability
    if not item.get("availability", {}).get("available", True):
        return None

    size = item.get("size", "")

    price_per_unit, unit = _extract_unit_price(price, size, per_unit_str)

    return ProductResult(
        store_name=slug.replace("-", " ").title(),
        product_name=name,
        price=price,
        price_per_unit=price_per_unit,
        unit=unit,
        url=_retailer_search_url(slug, query),
    )


def _is_relevant(product_name: str, query: str) -> bool:
    """Return True if the product name contains at least one meaningful word from the query."""
    stopwords = {"and", "or", "the", "a", "an", "in", "of", "with", "for"}
    query_words = [w for w in re.split(r'\s+', query.lower()) if len(w) > 2 and w not in stopwords]
    name_lower = product_name.lower()
    return any(word in name_lower for word in query_words)


def _extract_unit_price(price: float, size: str, per_unit_str: str) -> tuple[float, str]:
    """Extract price-per-unit and unit label. Falls back to total price if unknown."""
    # Try parsing per_unit_str like "$4.49/lb" or "$0.32/oz"
    if per_unit_str:
        match = re.search(r'\$?([\d.]+)\s*/\s*(\w+)', per_unit_str)
        if match:
            return float(match.group(1)), match.group(2)

    # Try inferring unit from size field like "2 lb", "16 oz", "1 each"
    if size:
        size_lower = size.lower()
        for unit in ["lb", "oz", "kg", "g", "ct", "ea", "each", "fl oz"]:
            if unit in size_lower:
                match = re.search(r'([\d.]+)\s*' + re.escape(unit), size_lower)
                if match:
                    qty = float(match.group(1))
                    if qty > 0:
                        return round(price / qty, 4), unit

    return price, "ea"
