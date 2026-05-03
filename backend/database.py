import aiosqlite
import json
import time
import os

DB_PATH = os.path.join(os.path.dirname(__file__), "..", "cache.db")


async def init_db():
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("""
            CREATE TABLE IF NOT EXISTS cache (
                key TEXT PRIMARY KEY,
                data TEXT NOT NULL,
                updated_at REAL NOT NULL
            )
        """)
        await db.execute("""
            CREATE TABLE IF NOT EXISTS config (
                key TEXT PRIMARY KEY,
                data TEXT NOT NULL
            )
        """)
        await db.commit()


async def get_config(key: str) -> dict | None:
    async with aiosqlite.connect(DB_PATH) as db:
        cursor = await db.execute("SELECT data FROM config WHERE key = ?", (key,))
        row = await cursor.fetchone()
        if row:
            return json.loads(row[0])
    return None


async def set_config(key: str, data: dict):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "INSERT OR REPLACE INTO config (key, data) VALUES (?, ?)",
            (key, json.dumps(data)),
        )
        await db.commit()


async def set_cache(key: str, data: dict):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "INSERT OR REPLACE INTO cache (key, data, updated_at) VALUES (?, ?, ?)",
            (key, json.dumps(data), time.time()),
        )
        await db.commit()


async def get_cache(key: str) -> dict | None:
    async with aiosqlite.connect(DB_PATH) as db:
        cursor = await db.execute(
            "SELECT data, updated_at FROM cache WHERE key = ?", (key,)
        )
        row = await cursor.fetchone()
        if row:
            return {"data": json.loads(row[0]), "updated_at": row[1]}
    return None
