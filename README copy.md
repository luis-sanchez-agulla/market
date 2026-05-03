# Market Dashboard

Real-time financial market dashboard with stock indices, crypto, forex, commodities, and news.

## Setup

### Prerequisites
- Python 3.10 or higher ([download](https://python.org))
- Windows 10/11

### Quick Start

1. **Double-click `start.bat`** — it handles everything:
   - Creates a virtual environment
   - Installs dependencies
   - Starts the server
   - Opens the dashboard in your browser

2. The dashboard will open at **http://localhost:8000**

### Optional: NewsAPI Key

By default the dashboard uses RSS feeds for news. For better news coverage:

1. Get a free API key at [newsapi.org](https://newsapi.org/register)
2. Open `backend/config.py`
3. Set `NEWS_API_KEY = "your-key-here"`
4. Restart the server

## Architecture

```
market-dashboard/
├── backend/
│   ├── app.py          # FastAPI server + routes
│   ├── config.py       # Configuration (tickers, API keys)
│   ├── database.py     # SQLite cache layer
│   └── fetchers.py     # Data fetchers (yfinance, CoinGecko, NewsAPI/RSS)
├── frontend/
│   └── index.html      # Single-page dashboard
├── start.bat           # Windows launcher
├── requirements.txt    # Python dependencies
└── README.md
```

## API Endpoints

| Endpoint | Description |
|---|---|
| `GET /api/indices` | S&P 500, NASDAQ, IBEX 35, DAX, Nikkei 225, FTSE 100 |
| `GET /api/crypto` | BTC, ETH, SOL, BNB, XRP |
| `GET /api/forex` | EUR/USD, GBP/USD, USD/JPY, USD/CHF, AUD/USD |
| `GET /api/commodities` | Gold, Silver, WTI Oil, Brent Oil, Natural Gas |
| `GET /api/news` | Latest 20 financial news articles |
| `GET /api/analyst/{ticker}` | Analyst recommendations for any ticker |
| `GET /api/market-status` | US market open/closed status |
| `GET /health` | Service health check |

## Data Sources

- **Stocks/Forex/Commodities**: Yahoo Finance via yfinance
- **Crypto**: CoinGecko public API (no key needed)
- **News**: NewsAPI (with key) or Yahoo Finance/Google News RSS (fallback)

## Configuration

Edit `backend/config.py` to:
- Add/remove tickers to track
- Change the refresh interval (default: 5 minutes)
- Set your NewsAPI key
