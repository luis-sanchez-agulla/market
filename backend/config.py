# ─── Market Dashboard Configuration ───

# NewsAPI key — get a free one at https://newsapi.org/register
NEWS_API_KEY = "20e70864c20c4b569224f4fa6b8d2dd9"

# ─── Tickers ───
INDICES = {
    "^GSPC": "S&P 500",
    "^IXIC": "NASDAQ",
    "^IBEX": "IBEX 35",
    "^GDAXI": "DAX",
    "^N225": "Nikkei 225",
    "^FTSE": "FTSE 100",
}

CRYPTO_IDS = {
    "bitcoin": {"symbol": "BTC", "name": "Bitcoin"},
    "ethereum": {"symbol": "ETH", "name": "Ethereum"},
    "solana": {"symbol": "SOL", "name": "Solana"},
    "binancecoin": {"symbol": "BNB", "name": "BNB"},
    "ripple": {"symbol": "XRP", "name": "XRP"},
}

FOREX_PAIRS = {
    "EURUSD=X": "EUR/USD",
    "GBPUSD=X": "GBP/USD",
    "JPY=X": "USD/JPY",
    "CHF=X": "USD/CHF",
    "AUDUSD=X": "AUD/USD",
}

COMMODITIES = {
    "GC=F": "Gold",
    "SI=F": "Silver",
    "CL=F": "WTI Oil",
    "BZ=F": "Brent Oil",
    "NG=F": "Natural Gas",
}

# ─── RSS feeds (fallback when NewsAPI key is empty) — Spanish sources ───
RSS_FEEDS = [
    "https://news.google.com/rss/topics/CAAqKggKIiRDQkFTRlFvSUwyMHZNRGx6TVdZU0JXVnpMVFF4R2dKRlV5Z0FQAQ?hl=es&gl=ES&ceid=ES:es",
    "https://e00-expansion.uecdn.es/rss/mercados.xml",
    "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/economia/portada",
    "https://www.eleconomista.es/rss/rss-mercados.php",
    "https://www.investing.com/rss/news_301.rss",
]

# ─── Refresh interval (seconds) ───
REFRESH_INTERVAL = 300  # 5 minutes

# ─── Server ───
HOST = "0.0.0.0"
PORT = 8000
