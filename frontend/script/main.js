const API = '';

// ── Helpers ──────────────────────────────────────────────────────────────
function fmt(n, d = 2) {
    if (n == null || isNaN(n)) return '--';
    return Number(n).toLocaleString('en-US', {minimumFractionDigits:d, maximumFractionDigits:d});
}
function fmtBig(n) {
    if (!n) return '--';
    if (n >= 1e12) return (n/1e12).toFixed(2)+'T';
    if (n >= 1e9)  return (n/1e9).toFixed(2)+'B';
    if (n >= 1e6)  return (n/1e6).toFixed(2)+'M';
    return n.toLocaleString();
}
function fmtPct(v) { return (v != null && !isNaN(v)) ? (v*100).toFixed(1)+'%' : '--'; }
function fmtN(v)   { return (v != null && !isNaN(v)) ? Number(v).toFixed(2) : '--'; }
function changeHTML(pct) {
    if (pct == null) return '<span style="color:#484f58">--</span>';
    const cls = pct >= 0 ? 'positive' : 'negative';
    return `<span class="${cls}">${pct>=0?'▲':'▼'} ${Math.abs(pct).toFixed(2)}%</span>`;
}
function timeAgo(dateStr) {
    if (!dateStr) return '';
    const s = (Date.now() - new Date(dateStr).getTime()) / 1000;
    if (s < 60) return 'ahora';
    if (s < 3600) return Math.floor(s/60)+'m';
    if (s < 86400) return Math.floor(s/3600)+'h';
    return Math.floor(s/86400)+'d';
}
async function fetchJSON(ep) {
    try { const r = await fetch(API+ep); if (!r.ok) throw new Error(r.status); return await r.json(); }
    catch(e) { console.warn('Fetch failed:', ep, e); return null; }
}

// ── Template loading ──────────────────────────────────────────────────
async function loadTemplates() {
    const names = ['market', 'charts', 'news', 'analysis'];
    const wrapper = document.getElementById('pages-wrapper');
    for (const name of names) {
        const res = await fetch(`/static/templates/${name}.html`);
        if (res.ok) wrapper.insertAdjacentHTML('beforeend', await res.text());
    }
}

// ── Clock ──────────────────────────────────────────────────────────────
function updateClock() {
    document.getElementById('clock').textContent =
        new Date().toLocaleDateString('es-ES', {weekday:'short',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
}

// ── Tab switching ─────────────────────────────────────────────────────
let chartsInited = false, analysisInited = false;
function switchTab(tab) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('tab-'+tab).classList.add('active');
    document.getElementById('tab-btn-'+tab).classList.add('active');
    if (tab === 'charts'   && !chartsInited)   { chartsInited   = true; initCharts(); }
    if (tab === 'analysis' && !analysisInited) { analysisInited = true; initAnalysis(); }
}

// ── Flash animation ───────────────────────────────────────────────────
const prevValues = {};
function flashCard(el, key, val) {
    const prev = prevValues[key]; prevValues[key] = val;
    if (prev == null || prev === val) return;
    el.classList.remove('flash-green','flash-red'); void el.offsetWidth;
    el.classList.add(val > prev ? 'flash-green' : 'flash-red');
}

// ── Market render ─────────────────────────────────────────────────────
function renderCards(id, items, staleId, stale) {
    const grid = document.getElementById(id);
    const se = document.getElementById(staleId);
    if (se) se.style.display = stale ? 'inline' : 'none';
    if (!items?.length) return;
    grid.innerHTML = items.map(item => {
        const key = id+'_'+(item.ticker||item.symbol||item.id);
        return `<div class="card" data-key="${key}">
            <div class="card-name">${item.name}</div>
            <div class="card-ticker">${item.ticker||item.symbol||''}</div>
            <div class="card-price">${fmt(item.price)}</div>
            <div class="card-change">${changeHTML(item.change_pct)}</div>
            ${item.volume?`<div class="card-meta">Vol: ${fmtBig(item.volume)}</div>`:''}
            ${item.market_cap?`<div class="card-meta">MCap: ${fmtBig(item.market_cap)}</div>`:''}
        </div>`;
    }).join('');
    items.forEach(item => {
        const key = id+'_'+(item.ticker||item.symbol||item.id);
        const el = grid.querySelector(`[data-key="${key}"]`);
        if (el) flashCard(el, key, item.price);
    });
}
function renderForex(items, stale) {
    const se = document.getElementById('forexStale');
    if (se) se.style.display = stale ? 'inline' : 'none';
    if (!items?.length) return;
    document.getElementById('forexBody').innerHTML = items.map(i =>
        `<tr><td class="forex-pair">${i.name}</td><td class="forex-rate">${fmt(i.price,4)}</td><td>${changeHTML(i.change_pct)}</td></tr>`
    ).join('');
}
function renderNews(items) {
    if (!items?.length) return;
    document.getElementById('newsGrid').innerHTML = items.map(i =>
        `<a class="news-card" href="${i.url}" target="_blank" rel="noopener">
            <div class="news-title">${i.title}</div>
            ${i.summary?`<div class="news-summary">${i.summary}</div>`:''}
            <div class="news-meta"><span class="news-source">${i.source}</span><span>${timeAgo(i.publishedAt)}</span></div>
        </a>`
    ).join('');
}
async function refreshAll() {
    const [idx, cry, fx, com, news, st] = await Promise.all([
        fetchJSON('/api/indices'), fetchJSON('/api/crypto'),
        fetchJSON('/api/forex'),   fetchJSON('/api/commodities'),
        fetchJSON('/api/news'),    fetchJSON('/api/market-status'),
    ]);
    if (idx)  renderCards('indicesGrid',    idx.items,  'indicesStale',    idx.stale);
    if (cry)  renderCards('cryptoGrid',     cry.items,  'cryptoStale',     cry.stale);
    if (fx)   renderForex(fx.items, fx.stale);
    if (com)  renderCards('commoditiesGrid',com.items,  'commoditiesStale',com.stale);
    if (news) renderNews(news.items);
    if (st) {
        const b = document.getElementById('marketBadge');
        b.textContent = st.is_open ? 'OPEN' : 'CLOSED';
        b.className = 'badge '+(st.is_open ? 'badge-open' : 'badge-closed');
    }
    document.getElementById('lastUpdated').textContent = new Date().toLocaleTimeString();
}

// ── Grid Layout: ceil(√n) cols × ceil(n/cols) rows ───────────────────
function gridLayout(n) {
    const cols = Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    return { cols, rows };
}

// ═══════════════════════════════════════════════════════════════════════
// CHARTS
// ═══════════════════════════════════════════════════════════════════════
let chartIdSeq = 0;
let chartPanels = [];
const CHART_DEFAULTS = ['SPY','QQQ','AAPL','MSFT','AMZN','NVDA','META','TSLA','BTC-USD','ETH-USD','GC=F','CL=F'];

function initCharts() {
    chartPanels = [{ id: chartIdSeq++, ticker: 'SPY' }];
    applyChartGrid();
    renderChartPanels();
}

function applyChartGrid() {
    const n = chartPanels.length;
    const { cols, rows } = gridLayout(n);
    const g = document.getElementById('chartsPanels');
    g.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    g.style.gridTemplateRows    = `repeat(${rows}, 1fr)`;
    document.getElementById('chartCount').textContent = n;
}

function addChartPanel() {
    const ticker = CHART_DEFAULTS[chartPanels.length % CHART_DEFAULTS.length];
    chartPanels.push({ id: chartIdSeq++, ticker });
    applyChartGrid();
    renderChartPanels();
}

function removeChartPanel() {
    if (chartPanels.length <= 1) return;
    chartPanels.pop();
    applyChartGrid();
    renderChartPanels();
}

function closeChartPanel(id) {
    if (chartPanels.length <= 1) return;
    chartPanels = chartPanels.filter(p => p.id !== id);
    applyChartGrid();
    renderChartPanels();
}

function renderChartPanels() {
    const multi = chartPanels.length > 1;
    document.getElementById('chartsPanels').innerHTML = chartPanels.map(p => `
        <div class="chart-panel" id="chart-panel-${p.id}">
            <div class="chart-panel-header">
                <input type="text" class="panel-input" id="chart-ticker-${p.id}"
                       value="${p.ticker}" placeholder="Ticker..."
                       onkeydown="if(event.key==='Enter') loadPanelChart(${p.id})">
                <button class="panel-btn" onclick="loadPanelChart(${p.id})">Cargar</button>
                <button class="panel-btn" onclick="showPanelAnalyst(${p.id})">Analistas</button>
                ${multi ? `<button class="panel-close" onclick="closeChartPanel(${p.id})" title="Cerrar panel">×</button>` : ''}
            </div>
            <div class="chart-panel-body" id="chart-body-${p.id}"></div>
        </div>`).join('');
    chartPanels.forEach(p => loadPanelChart(p.id));
}

// Convierte tickers de Yahoo Finance al formato que entiende TradingView
function toTVTicker(raw) {
    const t = raw.trim().toUpperCase();
    const map = {
        '^GSPC':'SP:SPX',    '^IXIC':'NASDAQ:NDX', '^DJI':'DJ:DJI',
        '^IBEX':'BME:IBC',   '^GDAXI':'XETR:DAX',  '^N225':'TVC:NI225',
        '^FTSE':'TVC:UKX',   '^CAC':'EURONEXT:PX1', '^AEX':'EURONEXT:AEX',
        '^HSI':'HSI:HSI',    '^AXJO':'ASX:XJO',     '^VIX':'TVC:VIX',
        'GC=F':'COMEX:GC1!', 'SI=F':'COMEX:SI1!',
        'CL=F':'NYMEX:CL1!', 'BZ=F':'TVC:UKOIL',
        'NG=F':'NYMEX:NG1!', 'HG=F':'COMEX:HG1!',
        'PL=F':'NYMEX:PL1!', 'PA=F':'NYMEX:PA1!',
        'ZC=F':'CBOT:ZC1!',  'ZW=F':'CBOT:ZW1!',
        'JPY=X':'FX:USDJPY', 'CHF=X':'FX:USDCHF',
        'AUDUSD=X':'FX:AUDUSD', 'NZDUSD=X':'FX:NZDUSD',
    };
    if (map[t]) return map[t];
    if (t.endsWith('=X')) return 'FX:' + t.slice(0, -2);
    if (t.endsWith('=F')) return t.slice(0, -2) + '1!';
    if (t.startsWith('^')) return t.slice(1);
    return t;
}

function loadPanelChart(id) {
    const input = document.getElementById(`chart-ticker-${id}`);
    if (!input) return;
    const rawTicker = input.value.trim().toUpperCase() || 'SPY';
    const tvTicker  = toTVTicker(rawTicker);
    const panel = chartPanels.find(p => p.id === id);
    if (panel) panel.ticker = rawTicker;
    const body = document.getElementById(`chart-body-${id}`);
    if (!body) return;
    body.innerHTML = '';
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.async = true;
    script.innerHTML = JSON.stringify({
        autosize: true,
        symbol: tvTicker,
        interval: "D",
        timezone: "exchange",
        theme: "dark",
        style: "1",
        locale: "es",
        backgroundColor: "#161b22",
        gridColor: "#21262d",
        hide_top_toolbar: false,
        hide_legend: false,
        save_image: false,
        calendar: false,
        support_host: "https://www.tradingview.com"
    });
    const wrap = document.createElement('div');
    wrap.className = 'tradingview-widget-container';
    wrap.style.cssText = 'height:100%;width:100%';
    const inner = document.createElement('div');
    inner.className = 'tradingview-widget-container__widget';
    inner.style.cssText = 'height:100%;width:100%';
    wrap.appendChild(inner);
    wrap.appendChild(script);
    body.appendChild(wrap);
}

// ── Analyst Modal ─────────────────────────────────────────────────────
async function showPanelAnalyst(id) {
    const ticker = (document.getElementById(`chart-ticker-${id}`)?.value || 'SPY').trim().toUpperCase();
    document.getElementById('analystTitle').textContent = 'Analyst: '+ticker;
    document.getElementById('analystContent').innerHTML = '<p style="color:#8b949e">Cargando...</p>';
    document.getElementById('analystModal').classList.add('active');
    const data = await fetchJSON('/api/analyst/'+ticker);
    if (!data) { document.getElementById('analystContent').innerHTML = '<p style="color:#f85149">Error cargando datos</p>'; return; }
    const t = data.target || {};
    const rc = (t.recommendation||'').includes('buy') ? 'rec-buy' : (t.recommendation||'').includes('sell') ? 'rec-sell' : 'rec-hold';
    let html = `
        <div class="analyst-row"><span class="analyst-label">Recomendación</span><span class="rec-badge ${rc}">${t.recommendation||'N/A'}</span></div>
        <div class="analyst-row"><span class="analyst-label">Precio actual</span><span class="analyst-value">${fmt(t.current_price)}</span></div>
        <div class="analyst-row"><span class="analyst-label">Target medio</span><span class="analyst-value">${fmt(t.target_mean)}</span></div>
        <div class="analyst-row"><span class="analyst-label">Target mediana</span><span class="analyst-value">${fmt(t.target_median)}</span></div>
        <div class="analyst-row"><span class="analyst-label">Target alto</span><span class="analyst-value positive">${fmt(t.target_high)}</span></div>
        <div class="analyst-row"><span class="analyst-label">Target bajo</span><span class="analyst-value negative">${fmt(t.target_low)}</span></div>
        <div class="analyst-row"><span class="analyst-label">Analistas</span><span class="analyst-value">${t.number_of_analysts||0}</span></div>`;
    if (data.recommendations?.length) {
        html += '<div style="margin-top:12px;font-size:12px;color:#8b949e;font-weight:600">Ratings recientes</div>';
        data.recommendations.forEach(r => {
            html += `<div class="analyst-row"><span class="analyst-label">${r.firm}</span><span class="analyst-value">${r.grade||r.action||'--'}</span></div>`;
        });
    }
    document.getElementById('analystContent').innerHTML = html;
}
function closeAnalyst() { document.getElementById('analystModal').classList.remove('active'); }

// ═══════════════════════════════════════════════════════════════════════
// ANALYSIS
// ═══════════════════════════════════════════════════════════════════════
let analysisIdSeq = 0;
let analysisPanels = [];

function initAnalysis() {
    analysisPanels = [{ id: analysisIdSeq++, ticker: '', data: null }];
    applyAnalysisGrid();
    renderAnalysisPanels();
}

function applyAnalysisGrid() {
    const n = analysisPanels.length;
    const { cols, rows } = gridLayout(n);
    const g = document.getElementById('analysisPanels');
    g.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    g.style.gridTemplateRows    = `repeat(${rows}, 1fr)`;
    document.getElementById('analysisCount').textContent = n;
}

function addAnalysisPanel() {
    analysisPanels.push({ id: analysisIdSeq++, ticker: '', data: null });
    applyAnalysisGrid();
    renderAnalysisPanels();
}

function removeAnalysisPanel() {
    if (analysisPanels.length <= 1) return;
    analysisPanels.pop();
    applyAnalysisGrid();
    renderAnalysisPanels();
}

function closeAnalysisPanel(id) {
    if (analysisPanels.length <= 1) return;
    analysisPanels = analysisPanels.filter(p => p.id !== id);
    applyAnalysisGrid();
    renderAnalysisPanels();
}

function renderAnalysisPanels() {
    const multi = analysisPanels.length > 1;
    document.getElementById('analysisPanels').innerHTML = analysisPanels.map(p => `
        <div class="analysis-panel" id="analysis-panel-${p.id}">
            <div class="analysis-panel-header">
                <input type="text" class="panel-input" id="analysis-ticker-${p.id}"
                       value="${p.ticker}" placeholder="Ticker (ej: AAPL)..."
                       onkeydown="if(event.key==='Enter') loadAnalysis(${p.id})"
                       style="width:170px">
                <button class="panel-btn" onclick="loadAnalysis(${p.id})">Analizar</button>
                ${multi ? `<button class="panel-close" onclick="closeAnalysisPanel(${p.id})" title="Cerrar panel">×</button>` : ''}
            </div>
            <div class="analysis-panel-body" id="analysis-body-${p.id}">
                ${p.data ? buildAnalysisHTML(p.data)
                         : '<div class="analysis-empty">Introduce un ticker y pulsa Analizar</div>'}
            </div>
        </div>`).join('');
}

async function loadAnalysis(id) {
    const input  = document.getElementById(`analysis-ticker-${id}`);
    const ticker = (input?.value || '').trim().toUpperCase();
    if (!ticker) { input?.focus(); return; }
    const body = document.getElementById(`analysis-body-${id}`);
    body.innerHTML = `<div class="analysis-empty">Cargando ${ticker}…</div>`;
    const data = await fetchJSON('/api/fundamentals/'+ticker);
    if (!data) {
        body.innerHTML = `<div class="analysis-empty analysis-error">Sin conexión con el servidor</div>`;
        return;
    }
    if (data.error) {
        body.innerHTML = `<div class="analysis-empty analysis-error">Error: ${data.error}</div>`;
        return;
    }
    const panel = analysisPanels.find(p => p.id === id);
    if (panel) { panel.ticker = ticker; panel.data = data; }
    body.innerHTML = buildAnalysisHTML(data);
}

function mc(label, value) {
    const cls = value === '--' ? 'missing' : '';
    return `<div class="metric-card"><div class="metric-label">${label}</div><div class="metric-value ${cls}">${value}</div></div>`;
}

function buildAnalysisHTML(d) {
    return `
        <div class="analysis-company">
            <div class="analysis-header-row">
                <span class="analysis-ticker-badge">${d.ticker}</span>
                <span class="analysis-company-name">${d.name||d.ticker}</span>
            </div>
            ${d.sector && d.sector!=='N/A' ? `<div class="analysis-company-meta">${d.sector} · ${d.industry||''}</div>` : ''}
            ${d.price ? `<div class="analysis-price-row">$${fmtN(d.price)} &nbsp;·&nbsp; MCap: ${fmtBig(d.market_cap)}</div>` : ''}
        </div>

        <div class="metrics-group">
            <div class="metrics-group-title">Rentabilidad</div>
            <div class="metrics-grid">
                ${mc('ROE', fmtPct(d.roe))}
                ${mc('ROA', fmtPct(d.roa))}
                ${mc('Margen Bruto', fmtPct(d.gross_margin))}
                ${mc('Margen Op.', fmtPct(d.operating_margin))}
                ${mc('Margen Neto', fmtPct(d.profit_margin))}
            </div>
        </div>

        <div class="metrics-group">
            <div class="metrics-group-title">Valoración</div>
            <div class="metrics-grid">
                ${mc('P/E', fmtN(d.pe))}
                ${mc('P/E Fwd', fmtN(d.forward_pe))}
                ${mc('P/B', fmtN(d.pb))}
                ${mc('EV/EBITDA', fmtN(d.ev_ebitda))}
            </div>
        </div>

        <div class="metrics-group">
            <div class="metrics-group-title">Crecimiento</div>
            <div class="metrics-grid">
                ${mc('Revenue Growth', fmtPct(d.revenue_growth))}
                ${mc('Earnings Growth', fmtPct(d.earnings_growth))}
            </div>
        </div>

        <div class="metrics-group">
            <div class="metrics-group-title">Salud Financiera</div>
            <div class="metrics-grid">
                ${mc('Deuda/Equity', fmtN(d.debt_to_equity))}
                ${mc('Ratio Corriente', fmtN(d.current_ratio))}
                ${mc('Ratio Rápido', fmtN(d.quick_ratio))}
            </div>
        </div>

        <div class="metrics-group">
            <div class="metrics-group-title">Resultados</div>
            <div class="metrics-grid">
                ${mc('Revenue', fmtBig(d.revenue))}
                ${mc('EBITDA', fmtBig(d.ebitda))}
                ${mc('EPS', fmtN(d.eps))}
            </div>
        </div>`;
}

// ── Guide toggle ──────────────────────────────────────────────────────
function toggleGuide() {
    const guide = document.getElementById('analysisGuide');
    const btn   = document.getElementById('guideToggleBtn');
    guide.classList.toggle('collapsed');
    btn.textContent = guide.classList.contains('collapsed') ? '▼ Ver guía' : '▲ Ocultar guía';
}

// ── Section Config ────────────────────────────────────────────────────
const SECTION_META = {
    indices:     { title:'Configurar Índices',    hint:'Tickers Yahoo Finance. Ej: <strong>^GSPC</strong>, <strong>^IXIC</strong>, <strong>^IBEX</strong>, <strong>^GDAXI</strong>.', keyPlaceholder:'Ticker (ej: ^GSPC)', valuePlaceholder:'Nombre (ej: S&P 500)', keyTransform: v=>v.toUpperCase() },
    crypto:      { title:'Configurar Criptos',    hint:'IDs CoinGecko. Ej: <strong>bitcoin</strong>, <strong>ethereum</strong>. Busca en <a href="https://www.coingecko.com" target="_blank">coingecko.com</a>.', keyPlaceholder:'ID CoinGecko (ej: bitcoin)', valuePlaceholder:'Nombre (ej: Bitcoin)', keyTransform: v=>v.toLowerCase() },
    forex:       { title:'Configurar Forex',       hint:'Pares Yahoo Finance. Ej: <strong>EURUSD=X</strong>, <strong>GBPUSD=X</strong>, <strong>JPY=X</strong>.', keyPlaceholder:'Ticker (ej: EURUSD=X)', valuePlaceholder:'Nombre (ej: EUR/USD)', keyTransform: v=>v.toUpperCase() },
    commodities: { title:'Configurar Commodities', hint:'Futuros Yahoo Finance. Ej: <strong>GC=F</strong> (Oro), <strong>SI=F</strong> (Plata), <strong>CL=F</strong> (WTI).', keyPlaceholder:'Ticker (ej: GC=F)', valuePlaceholder:'Nombre (ej: Oro)', keyTransform: v=>v.toUpperCase() },
};
let cfgSection = '', cfgItems = {};

async function openSectionConfig(section) {
    cfgSection = section;
    const m = SECTION_META[section];
    document.getElementById('cfgTitle').textContent = m.title;
    document.getElementById('cfgHint').innerHTML    = m.hint;
    document.getElementById('cfgKey').placeholder   = m.keyPlaceholder;
    document.getElementById('cfgValue').placeholder = m.valuePlaceholder;
    document.getElementById('cfgKey').value = '';
    document.getElementById('cfgValue').value = '';
    document.getElementById('sectionConfigModal').classList.add('active');
    const data = await fetchJSON('/api/config/'+section);
    if (data) {
        cfgItems = {};
        for (const [k,v] of Object.entries(data.items))
            cfgItems[k] = (typeof v==='object'&&v) ? (v.name||v.symbol||k) : v;
    }
    renderCfgList();
}
function closeSectionConfig() { document.getElementById('sectionConfigModal').classList.remove('active'); }

function renderCfgList() {
    const entries = Object.entries(cfgItems);
    document.getElementById('cfgList').innerHTML = entries.length
        ? entries.map(([k,n]) => `<div class="config-item"><span class="config-item-ticker">${k}</span><span class="config-item-name">${n}</span><button class="config-item-del" onclick="removeCfgItem('${k.replace(/'/g,"\\'")}')">×</button></div>`).join('')
        : '<p style="color:#484f58;text-align:center;padding:12px">Sin elementos</p>';
}
function addCfgItem() {
    const ki = document.getElementById('cfgKey'), vi = document.getElementById('cfgValue');
    const k  = SECTION_META[cfgSection].keyTransform(ki.value.trim()), n = vi.value.trim();
    if (!k) { ki.focus(); return; } if (!n) { vi.focus(); return; }
    cfgItems[k] = n; ki.value=''; vi.value=''; ki.focus(); renderCfgList();
}
function removeCfgItem(k) { delete cfgItems[k]; renderCfgList(); }

async function saveSectionConfig() {
    if (!Object.keys(cfgItems).length) return;
    await fetch(API+'/api/config/'+cfgSection, {method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cfgItems})});
    closeSectionConfig(); setTimeout(refreshAll, 2000);
}
async function resetSectionConfig() {
    const r = await fetch(API+'/api/config/'+cfgSection, {method:'DELETE'});
    if (r.ok) {
        const data = await r.json(); cfgItems={};
        for (const [k,v] of Object.entries(data.items)) cfgItems[k]=(typeof v==='object'&&v)?(v.name||v.symbol||k):v;
        renderCfgList(); setTimeout(refreshAll,2000);
    }
}

// ── Init ──────────────────────────────────────────────────────────────
async function init() {
    updateClock();
    setInterval(updateClock, 1000);

    await loadTemplates();

    document.getElementById('analystModal').addEventListener('click', e => {
        if (e.target === e.currentTarget) closeAnalyst();
    });
    document.getElementById('sectionConfigModal').addEventListener('click', e => {
        if (e.target === e.currentTarget) closeSectionConfig();
    });
    document.getElementById('cfgKey').addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); document.getElementById('cfgValue').focus(); }
    });
    document.getElementById('cfgValue').addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); addCfgItem(); }
    });

    refreshAll();
    setInterval(refreshAll, 30000);
}

document.addEventListener('DOMContentLoaded', init);
