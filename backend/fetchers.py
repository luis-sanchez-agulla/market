"""Data fetchers for market data, crypto, forex, commodities, and news."""

import asyncio
import logging
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import feedparser
import httpx
import yfinance as yf

from .config import (
    COMMODITIES,
    CRYPTO_IDS,
    FOREX_PAIRS,
    INDICES,
    NEWS_API_KEY,
    RSS_FEEDS,
)
import aiosqlite

from .database import DB_PATH, get_cache, get_config, set_cache

logger = logging.getLogger("market-dashboard")
_executor = ThreadPoolExecutor(max_workers=4)
_yf_lock = __import__("threading").Lock()  # serialise yfinance calls to avoid 429

YF_QUOTE_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=2d&interval=1d"
YF_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
}

# ── helpers ──────────────────────────────────────────────────────────────

async def _yahoo_quote(symbol: str, client: httpx.AsyncClient) -> dict | None:
    """Fetch a single quote from Yahoo Finance v8 chart API."""
    try:
        url = YF_QUOTE_URL.format(symbol=symbol)
        resp = await client.get(url, headers=YF_HEADERS)
        resp.raise_for_status()
        data = resp.json()
        result = data["chart"]["result"][0]
        meta = result["meta"]
        price = meta.get("regularMarketPrice", 0)
        prev = meta.get("chartPreviousClose") or meta.get("previousClose") or price
        change_pct = ((price - prev) / prev * 100) if prev else 0
        volume = meta.get("regularMarketVolume", 0)
        return {
            "price": round(price, 4),
            "prev_close": round(prev, 4),
            "change_pct": round(change_pct, 2),
            "volume": volume or 0,
        }
    except Exception as e:
        logger.warning("Yahoo quote failed for %s: %s", symbol, e)
        return None


async def _fetch_yahoo_batch(tickers: dict[str, str]) -> list[dict]:
    """Fetch quotes for multiple tickers via Yahoo Finance."""
    results = []
    async with httpx.AsyncClient(timeout=15) as client:
        tasks = {symbol: _yahoo_quote(symbol, client) for symbol in tickers}
        responses = await asyncio.gather(*tasks.values(), return_exceptions=True)
        for (symbol, name), resp in zip(tickers.items(), responses):
            if isinstance(resp, Exception) or resp is None:
                continue
            results.append({
                "ticker": symbol,
                "name": name,
                "price": resp["price"],
                "change_pct": resp["change_pct"],
                "volume": resp["volume"],
            })
    return results


async def _cached(key: str, fetcher, max_age: float = 600):
    """Return cached data if fresh enough, otherwise fetch, cache, and return."""
    cached = await get_cache(key)
    if cached and (time.time() - cached["updated_at"]) < max_age:
        return {"items": cached["data"], "stale": False, "updated_at": cached["updated_at"]}
    try:
        fresh = await fetcher()
        if fresh:
            await set_cache(key, fresh)
            return {"items": fresh, "stale": False, "updated_at": time.time()}
    except Exception as e:
        logger.error("Fetch error for %s: %s", key, e)
    # fallback to stale cache
    if cached:
        return {"items": cached["data"], "stale": True, "updated_at": cached["updated_at"]}
    return {"items": [], "stale": True, "updated_at": 0}


# ── helpers: cache invalidation ──────────────────────────────────────────

async def _invalidate_cache_if_changed(cache_key: str, wanted_keys: set, id_field: str = "ticker"):
    """Delete cached data if the tracked tickers/ids have changed."""
    cached = await get_cache(cache_key)
    if cached and cached["data"]:
        cached_keys = {item[id_field] for item in cached["data"]}
        if cached_keys != wanted_keys:
            async with aiosqlite.connect(DB_PATH) as db:
                await db.execute("DELETE FROM cache WHERE key = ?", (cache_key,))
                await db.commit()


async def _get_custom_or_default(config_key: str, defaults: dict) -> dict:
    """Return user-configured dict, falling back to defaults."""
    custom = await get_config(config_key)
    if custom:
        return custom
    return dict(defaults)


# ── public fetchers ──────────────────────────────────────────────────────

async def fetch_indices():
    tickers = await _get_custom_or_default("indices", INDICES)
    await _invalidate_cache_if_changed("indices", set(tickers.keys()))
    return await _cached("indices", lambda: _fetch_yahoo_batch(tickers))


async def fetch_crypto():
    crypto_ids = await _get_custom_or_default("crypto", CRYPTO_IDS)

    async def _fetch():
        ids = ",".join(crypto_ids.keys())
        url = f"https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids={ids}&order=market_cap_desc&sparkline=false"
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            data = resp.json()
        results = []
        for coin in data:
            meta = crypto_ids.get(coin["id"], {})
            # meta can be {"symbol": "BTC", "name": "Bitcoin"} or just a string name
            if isinstance(meta, str):
                symbol = coin["symbol"].upper()
                name = meta
            else:
                symbol = meta.get("symbol", coin["symbol"].upper())
                name = meta.get("name", coin["name"])
            results.append({
                "id": coin["id"],
                "symbol": symbol,
                "name": name,
                "price": round(coin["current_price"], 2),
                "change_pct": round(coin.get("price_change_percentage_24h", 0) or 0, 2),
                "market_cap": coin.get("market_cap", 0),
            })
        return results

    await _invalidate_cache_if_changed("crypto", set(crypto_ids.keys()), id_field="id")
    return await _cached("crypto", _fetch)


async def fetch_forex():
    tickers = await _get_custom_or_default("forex", FOREX_PAIRS)
    await _invalidate_cache_if_changed("forex", set(tickers.keys()))
    return await _cached("forex", lambda: _fetch_yahoo_batch(tickers))


async def fetch_commodities():
    tickers = await _get_custom_or_default("commodities", COMMODITIES)
    await _invalidate_cache_if_changed("commodities", set(tickers.keys()))
    return await _cached("commodities", lambda: _fetch_yahoo_batch(tickers))


async def fetch_news():
    async def _fetch():
        # Try NewsAPI first
        if NEWS_API_KEY:
            try:
                url = "https://newsapi.org/v2/top-headlines"
                params = {
                    "category": "business",
                    "language": "es",
                    "pageSize": 30,
                    "apiKey": NEWS_API_KEY,
                }
                async with httpx.AsyncClient(timeout=15) as client:
                    resp = await client.get(url, params=params)
                    resp.raise_for_status()
                    data = resp.json()
                articles = []
                for a in data.get("articles", []):
                    title = (a.get("title") or "").strip()
                    if not title or title == "[Removed]":
                        continue
                    articles.append({
                        "title": title,
                        "source": a.get("source", {}).get("name", "Desconocido"),
                        "url": a.get("url", ""),
                        "publishedAt": a.get("publishedAt", ""),
                        "summary": (a.get("description") or "").strip(),
                    })
                    if len(articles) >= 20:
                        break
                if articles:
                    return articles
            except Exception as e:
                logger.warning("NewsAPI failed, falling back to RSS: %s", e)

        # RSS fallback
        return await _fetch_rss()

    return await _cached("news", _fetch, max_age=300)


def _strip_html(text: str) -> str:
    """Remove HTML tags and decode entities."""
    clean = re.sub(r"<[^>]+>", "", text)
    clean = clean.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
    clean = clean.replace("&quot;", '"').replace("&#39;", "'").replace("&nbsp;", " ")
    return clean.strip()


async def _fetch_rss() -> list[dict]:
    loop = asyncio.get_event_loop()

    def _parse():
        articles = []
        seen_titles = set()
        for feed_url in RSS_FEEDS:
            try:
                feed = feedparser.parse(feed_url)
                source_name = _strip_html(feed.feed.get("title", "RSS"))
                for entry in feed.entries[:15]:
                    title = _strip_html(entry.get("title", ""))
                    if not title or title in seen_titles or title == "[Removed]":
                        continue
                    seen_titles.add(title)
                    raw_summary = _strip_html(entry.get("summary", ""))
                    summary = raw_summary[:200] if raw_summary else ""
                    published = entry.get("published", entry.get("updated", ""))
                    articles.append({
                        "title": title,
                        "source": source_name,
                        "url": entry.get("link", ""),
                        "publishedAt": published,
                        "summary": summary,
                    })
            except Exception as e:
                logger.warning("RSS parse error for %s: %s", feed_url, e)
        articles.sort(key=lambda x: x["publishedAt"], reverse=True)
        return articles[:20]

    return await loop.run_in_executor(_executor, _parse)


async def fetch_analyst(ticker: str) -> dict:
    """Fetch analyst recommendations and price target for a ticker."""
    loop = asyncio.get_event_loop()

    def _fetch():
        t = yf.Ticker(ticker)
        info = t.info or {}

        target = {
            "current_price": info.get("currentPrice") or info.get("regularMarketPrice"),
            "target_high": info.get("targetHighPrice"),
            "target_low": info.get("targetLowPrice"),
            "target_mean": info.get("targetMeanPrice"),
            "target_median": info.get("targetMedianPrice"),
            "recommendation": info.get("recommendationKey", "N/A"),
            "number_of_analysts": info.get("numberOfAnalystOpinions", 0),
        }

        recs = []
        try:
            rec_df = t.recommendations
            if rec_df is not None and not rec_df.empty:
                for _, row in rec_df.tail(10).iterrows():
                    recs.append({
                        "firm": row.get("Firm", "Unknown"),
                        "grade": row.get("To Grade", row.get("toGrade", "")),
                        "action": row.get("Action", row.get("action", "")),
                    })
        except Exception:
            pass

        return {"ticker": ticker.upper(), "target": target, "recommendations": recs}

    return await loop.run_in_executor(_executor, _fetch)


def get_market_status() -> dict:
    """Check if the US stock market is currently open."""
    now = datetime.now(timezone.utc)
    weekday = now.weekday()
    hour_utc = now.hour + now.minute / 60.0
    # NYSE: Mon-Fri, 9:30-16:00 ET = 14:30-21:00 UTC (approx, ignoring DST)
    is_weekday = weekday < 5
    is_market_hours = 14.5 <= hour_utc <= 21.0
    is_open = is_weekday and is_market_hours
    return {
        "is_open": is_open,
        "current_time_utc": now.isoformat(),
        "note": "Approximate — does not account for holidays or DST shifts",
    }


async def fetch_fundamentals(ticker: str) -> dict:
    """Fetch fundamental data via yfinance (handles Yahoo Finance auth/consent internally)."""
    sym = ticker.upper()
    cached = await get_cache(f"fundamentals_{sym}")
    if cached and (time.time() - cached["updated_at"]) < 600:
        return cached["data"]

    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(_executor, _fetch_fundamentals_sync, sym)

    if "error" not in result:
        await set_cache(f"fundamentals_{sym}", result)

    return result


def _fetch_fundamentals_sync(ticker: str) -> dict:
    import time as _time
    for attempt in range(3):
        try:
            with _yf_lock:
                t = yf.Ticker(ticker)
                info = t.info or {}

            if len(info) < 5:
                return {"ticker": ticker, "error": "Ticker no encontrado o sin datos. Verifica el símbolo."}

            def g(k):
                return info.get(k)

            return {
                "ticker": ticker,
                "name": g("longName") or g("shortName") or ticker,
                "sector": g("sector") or "N/A",
                "industry": g("industry") or "N/A",
                "price": g("currentPrice") or g("regularMarketPrice"),
                "market_cap": g("marketCap"),
                "roe": g("returnOnEquity"),
                "roa": g("returnOnAssets"),
                "gross_margin": g("grossMargins"),
                "operating_margin": g("operatingMargins"),
                "profit_margin": g("profitMargins"),
                "pe": g("trailingPE"),
                "forward_pe": g("forwardPE"),
                "pb": g("priceToBook"),
                "ev_ebitda": g("enterpriseToEbitda"),
                "revenue_growth": g("revenueGrowth"),
                "earnings_growth": g("earningsGrowth"),
                "debt_to_equity": g("debtToEquity"),
                "current_ratio": g("currentRatio"),
                "quick_ratio": g("quickRatio"),
                "revenue": g("totalRevenue"),
                "ebitda": g("ebitda"),
                "eps": g("trailingEps"),
            }
        except Exception as e:
            err_str = str(e)
            is_rate_limit = "429" in err_str or "Too Many Requests" in err_str or "Expecting value" in err_str
            if is_rate_limit and attempt < 2:
                wait = 4 ** attempt  # 1s, 4s
                logger.warning("Fundamentals rate-limited for %s, retry %d in %ds", ticker, attempt + 1, wait)
                _time.sleep(wait)
                continue
            logger.warning("Fundamentals yfinance error for %s: %s", ticker, e)
            if is_rate_limit:
                return {"ticker": ticker, "error": "Yahoo Finance está limitando las solicitudes. Espera unos segundos e inténtalo de nuevo."}
            return {"ticker": ticker, "error": err_str}


async def refresh_all():
    """Background job: refresh all cached data."""
    logger.info("Refreshing all market data...")
    tasks = [fetch_indices(), fetch_crypto(), fetch_forex(), fetch_commodities(), fetch_news()]
    results = await asyncio.gather(*tasks, return_exceptions=True)
    for i, r in enumerate(results):
        if isinstance(r, Exception):
            logger.error("Refresh task %d failed: %s", i, r)
    logger.info("Refresh complete.")
