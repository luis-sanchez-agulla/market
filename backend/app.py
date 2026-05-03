"""Market Dashboard — FastAPI application."""

import asyncio
import logging
import os

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from .config import COMMODITIES, CRYPTO_IDS, FOREX_PAIRS, INDICES, REFRESH_INTERVAL
from .database import DB_PATH, get_config, init_db, set_config
from .fetchers import (
    fetch_analyst,
    fetch_commodities,
    fetch_crypto,
    fetch_forex,
    fetch_fundamentals,
    fetch_indices,
    fetch_news,
    get_market_status,
    refresh_all,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(name)s] %(message)s")
logger = logging.getLogger("market-dashboard")

app = FastAPI(title="Market Dashboard", version="1.0.0")

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve frontend
FRONTEND_DIR = os.path.join(os.path.dirname(__file__), "..", "frontend")

scheduler = AsyncIOScheduler()


@app.on_event("startup")
async def startup():
    await init_db()
    asyncio.create_task(refresh_all())
    scheduler.add_job(refresh_all, "interval", seconds=REFRESH_INTERVAL, id="refresh_all")
    scheduler.start()
    logger.info("Scheduler started (refresh every %ds)", REFRESH_INTERVAL)


@app.on_event("shutdown")
async def shutdown():
    scheduler.shutdown(wait=False)


# ── API endpoints ────────────────────────────────────────────────────────

@app.get("/api/indices")
async def api_indices():
    return await fetch_indices()


@app.get("/api/crypto")
async def api_crypto():
    return await fetch_crypto()


@app.get("/api/forex")
async def api_forex():
    return await fetch_forex()


@app.get("/api/commodities")
async def api_commodities():
    return await fetch_commodities()


@app.get("/api/news")
async def api_news():
    return await fetch_news()


@app.get("/api/analyst/{ticker}")
async def api_analyst(ticker: str):
    try:
        return await fetch_analyst(ticker)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/market-status")
async def api_market_status():
    return get_market_status()


@app.get("/api/fundamentals/{ticker}")
async def api_fundamentals(ticker: str):
    try:
        return await fetch_fundamentals(ticker)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/health")
async def health():
    return {"status": "ok", "service": "market-dashboard"}


# ── Section config (custom tickers) ──────────────────────────────────────

SECTION_DEFAULTS = {
    "indices": dict(INDICES),
    "crypto": dict(CRYPTO_IDS),
    "forex": dict(FOREX_PAIRS),
    "commodities": dict(COMMODITIES),
}

SECTION_FETCHERS = {
    "indices": fetch_indices,
    "crypto": fetch_crypto,
    "forex": fetch_forex,
    "commodities": fetch_commodities,
}


@app.get("/api/config/{section}")
async def get_section_config(section: str):
    if section not in SECTION_DEFAULTS:
        raise HTTPException(status_code=404, detail=f"Unknown section: {section}")
    custom = await get_config(section)
    if custom:
        return {"items": custom, "is_custom": True}
    return {"items": SECTION_DEFAULTS[section], "is_custom": False}


@app.put("/api/config/{section}")
async def set_section_config(section: str, request: Request):
    if section not in SECTION_DEFAULTS:
        raise HTTPException(status_code=404, detail=f"Unknown section: {section}")
    body = await request.json()
    items = body.get("items")
    if not isinstance(items, dict) or len(items) == 0:
        raise HTTPException(status_code=400, detail="items must be a non-empty dict")
    await set_config(section, items)
    asyncio.create_task(SECTION_FETCHERS[section]())
    return {"status": "ok", "items": items}


@app.delete("/api/config/{section}")
async def reset_section_config(section: str):
    if section not in SECTION_DEFAULTS:
        raise HTTPException(status_code=404, detail=f"Unknown section: {section}")
    import aiosqlite
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("DELETE FROM config WHERE key = ?", (section,))
        await db.commit()
    asyncio.create_task(SECTION_FETCHERS[section]())
    return {"status": "ok", "items": SECTION_DEFAULTS[section]}


# ── Frontend serving ─────────────────────────────────────────────────────

@app.get("/")
async def serve_index():
    index_path = os.path.join(FRONTEND_DIR, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path, media_type="text/html")
    return HTMLResponse("<h1>Frontend not found</h1>", status_code=404)


# Serve any static files from the frontend directory
app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")
