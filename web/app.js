const MARKETS = [
  ["BTCUSDT", "BTC", "Bitcoin"], ["ETHUSDT", "ETH", "Ethereum"],
  ["SOLUSDT", "SOL", "Solana"], ["BNBUSDT", "BNB", "BNB"],
  ["XRPUSDT", "XRP", "XRP"], ["ADAUSDT", "ADA", "Cardano"],
  ["DOGEUSDT", "DOGE", "Dogecoin"], ["LINKUSDT", "LINK", "Chainlink"],
  ["AVAXUSDT", "AVAX", "Avalanche"], ["DOTUSDT", "DOT", "Polkadot"],
];

const state = { symbol: "BTCUSDT", interval: "1h", candles: [], resizeObserver: null };
const $ = (id) => document.getElementById(id);

function formatPrice(value) {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: value < 1 ? 4 : 2,
    maximumFractionDigits: value < 1 ? 6 : 2,
  }).format(value);
}

function ema(values, period) {
  const alpha = 2 / (period + 1);
  const result = Array(values.length).fill(null);
  let average = values[0];
  result[0] = average;
  for (let i = 1; i < values.length; i += 1) {
    average = values[i] * alpha + average * (1 - alpha);
    result[i] = average;
  }
  return result;
}

function calculateRsi(values, period = 14) {
  if (values.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i += 1) {
    const change = values[i] - values[i - 1];
    gains += Math.max(change, 0);
    losses += Math.max(-change, 0);
  }
  let averageGain = gains / period;
  let averageLoss = losses / period;
  for (let i = period + 1; i < values.length; i += 1) {
    const change = values[i] - values[i - 1];
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
  }
  if (averageLoss === 0) return 100;
  return 100 - 100 / (1 + averageGain / averageLoss);
}

function candleInterval(interval) {
  return ({ "15m": "15 minutes", "1h": "1 hour", "4h": "4 hours", "1d": "1 day" })[interval];
}

async function fetchCandles(symbol, interval) {
  const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=100`;
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Market data unavailable (HTTP ${response.status})`);
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length < 55) {
    throw new Error("Insufficient candles returned for EMA 50 calculation.");
  }
  return rows.map((row) => ({
    time: Number(row[0]),
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
    closeTime: Number(row[6]),
  }));
}

async function fetchTicker(symbol) {
  const url = `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(symbol)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error("Unable to load 24-hour market data.");
  return response.json();
}

function updateSignal(candles, ticker) {
  const closes = candles.map((candle) => candle.close);
  const fast = ema(closes, 20);
  const slow = ema(closes, 50);
  const last = candles.length - 1;
  const rsi = calculateRsi(closes);
  const bullish = fast[last - 1] <= slow[last - 1] && fast[last] > slow[last] && rsi !== null && rsi < 72;
  const bearish = fast[last - 1] >= slow[last - 1] && fast[last] < slow[last] && rsi !== null && rsi > 28;
  const action = bullish ? "BUY" : bearish ? "SELL" : "WAIT";
  const recent = candles.slice(-14);
  const range = Math.max(...recent.map((c) => c.high)) - Math.min(...recent.map((c) => c.low));
  const price = closes[last];
  const direction = fast[last] >= slow[last] ? 1 : -1;
  const stop = action === "BUY" ? price - range : action === "SELL" ? price + range : price - direction * range;
  const target = action === "BUY" ? price + range * 2 : action === "SELL" ? price - range * 2 : price + direction * range;

  $("price").textContent = formatPrice(price);
  $("price-updated").textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  $("signal").innerHTML = `<span class="${action === "BUY" ? "positive" : action === "SELL" ? "negative" : "neutral"}">${action}</span>`;
  $("signal-reason").textContent = bullish ? "EMA 20 crossed above EMA 50" : bearish ? "EMA 20 crossed below EMA 50" : "No confirmed EMA crossover";
  $("rsi").textContent = rsi === null ? "—" : rsi.toFixed(1);
  $("rsi-label").textContent = rsi === null ? "Not enough data" : rsi >= 70 ? "Overbought zone" : rsi <= 30 ? "Oversold zone" : "Relative strength";
  $("change").textContent = `${Number(ticker.priceChangePercent) >= 0 ? "+" : ""}${Number(ticker.priceChangePercent).toFixed(2)}%`;
  $("change").className = `metric-value ${Number(ticker.priceChangePercent) >= 0 ? "positive" : "negative"}`;

  const badge = $("setup-badge");
  badge.textContent = action === "WAIT" ? "NO SETUP" : `${action} SETUP`;
  badge.className = `signal-badge ${action === "BUY" ? "positive" : action === "SELL" ? "negative" : "neutral"}`;
  $("level-entry").textContent = formatPrice(price);
  $("level-stop").textContent = formatPrice(stop);
  $("level-target").textContent = formatPrice(target);
  $("chart-title").textContent = `${state.symbol.slice(0, -4)} / USDT`;
  $("interval-label").textContent = candleInterval(state.interval);
  $("candle-count").textContent = `${candles.length} candles`;
  drawChart(candles, fast, slow);
}

function drawChart(candles, fast, slow) {
  const canvas = $("chart");
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width === 0 || bounds.height === 0) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(bounds.width * ratio);
  canvas.height = Math.round(bounds.height * ratio);
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const width = bounds.width;
  const height = bounds.height;
  const pad = { left: 8, right: 62, top: 12, bottom: 19 };
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const values = [...candles.map((c) => c.low), ...candles.map((c) => c.high)];
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const margin = (maximum - minimum) * 0.08 || maximum * 0.005;
  const min = minimum - margin;
  const max = maximum + margin;
  const y = (value) => pad.top + (max - value) / (max - min) * plotHeight;
  const x = (index) => pad.left + index / (candles.length - 1) * plotWidth;

  context.clearRect(0, 0, width, height);
  context.font = "9px 'DM Mono', monospace";
  context.textBaseline = "middle";
  for (let i = 0; i <= 4; i += 1) {
    const lineY = pad.top + (plotHeight / 4) * i;
    const labelPrice = max - ((max - min) / 4) * i;
    context.strokeStyle = "rgba(159, 180, 204, .11)";
    context.setLineDash([3, 5]);
    context.beginPath(); context.moveTo(pad.left, lineY); context.lineTo(width - pad.right + 3, lineY); context.stroke();
    context.setLineDash([]);
    context.fillStyle = "#718196";
    context.fillText(formatPrice(labelPrice), width - pad.right + 9, lineY);
  }

  const candleWidth = Math.max(2, Math.min(6, plotWidth / candles.length * 0.58));
  candles.forEach((candle, index) => {
    const cx = x(index);
    const up = candle.close >= candle.open;
    const color = up ? "#43d6a1" : "#f27b84";
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = 1;
    context.beginPath(); context.moveTo(cx, y(candle.high)); context.lineTo(cx, y(candle.low)); context.stroke();
    const top = Math.min(y(candle.open), y(candle.close));
    const bodyHeight = Math.max(1, Math.abs(y(candle.open) - y(candle.close)));
    context.fillRect(cx - candleWidth / 2, top, candleWidth, bodyHeight);
  });

  const drawEma = (valuesToDraw, color) => {
    context.beginPath();
    context.strokeStyle = color;
    context.lineWidth = 1.4;
    valuesToDraw.forEach((value, index) => {
      if (index === 0) context.moveTo(x(index), y(value));
      else context.lineTo(x(index), y(value));
    });
    context.stroke();
  };
  drawEma(fast, "#4ac9a2");
  drawEma(slow, "#e8b968");

  const last = candles[candles.length - 1];
  const currentY = y(last.close);
  context.setLineDash([3, 3]);
  context.strokeStyle = "#79c5f4aa";
  context.beginPath(); context.moveTo(pad.left, currentY); context.lineTo(width - pad.right + 2, currentY); context.stroke();
  context.setLineDash([]);
  context.fillStyle = "#1e3c52";
  context.fillRect(width - pad.right + 5, currentY - 9, pad.right - 8, 18);
  context.fillStyle = "#a7dcfa";
  context.fillText(formatPrice(last.close), width - pad.right + 9, currentY);
}

function showError(message) {
  $("chart-message").textContent = message;
  $("chart-message").classList.remove("hidden");
  $("price").textContent = "Unavailable";
  $("signal").innerHTML = '<span class="neutral">—</span>';
  $("signal-reason").textContent = "Market feed error";
  $("rsi").textContent = "—";
  $("change").textContent = "—";
  $("level-entry").textContent = "—";
  $("level-stop").textContent = "—";
  $("level-target").textContent = "—";
  $("setup-badge").textContent = "OFFLINE";
}

async function loadSelectedMarket() {
  $("chart-message").textContent = "Loading market candles…";
  $("chart-message").classList.remove("hidden");
  try {
    const [candles, ticker] = await Promise.all([
      fetchCandles(state.symbol, state.interval),
      fetchTicker(state.symbol),
    ]);
    state.candles = candles;
    $("chart-message").classList.add("hidden");
    updateSignal(candles, ticker);
  } catch (error) {
    showError(`${error.message}. Check your connection or try again shortly.`);
    showToast("Live market data could not be loaded.");
  }
}

async function loadWatchlist() {
  const body = $("watchlist-body");
  body.innerHTML = '<tr><td colspan="4" class="table-loading">Loading live markets…</td></tr>';
  const results = await Promise.allSettled(MARKETS.map(async ([symbol, shortName, name]) => {
    const response = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`);
    if (!response.ok) throw new Error(`Failed for ${symbol}`);
    return { ...await response.json(), shortName, name, symbol };
  }));
  const good = results.filter((result) => result.status === "fulfilled").map((result) => result.value);
  if (good.length === 0) {
    body.innerHTML = '<tr><td colspan="4" class="table-loading">Live prices unavailable. Use refresh to try again.</td></tr>';
    return;
  }
  good.sort((a, b) => Number(b.quoteVolume) - Number(a.quoteVolume));
  body.innerHTML = good.map((ticker) => {
    const change = Number(ticker.priceChangePercent);
    return `<tr>
      <td><div class="asset-name"><span class="asset-icon">${ticker.shortName.slice(0, 1)}</span><span>${ticker.name}<span class="asset-symbol">${ticker.shortName} / USDT</span></span></div></td>
      <td>${formatPrice(Number(ticker.lastPrice))}</td>
      <td class="${change >= 0 ? "positive" : "negative"}">${change >= 0 ? "+" : ""}${change.toFixed(2)}%</td>
      <td><span class="market-tag">SPOT · LIVE</span></td>
    </tr>`;
  }).join("");
  body.querySelectorAll("tr").forEach((row, index) => {
    row.style.cursor = "pointer";
    row.title = `Open ${good[index].shortName} chart`;
    row.addEventListener("click", () => {
      state.symbol = good[index].symbol;
      $("symbol").value = state.symbol;
      loadSelectedMarket();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
}

let toastTimer;
function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2700);
}

function updateClock() {
  $("clock").textContent = `${new Date().toISOString().slice(11, 19)} UTC`;
}

$("symbol").addEventListener("change", (event) => {
  state.symbol = event.target.value;
  loadSelectedMarket();
});

document.querySelectorAll("[data-interval]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelector(".timeframes .selected")?.classList.remove("selected");
    button.classList.add("selected");
    state.interval = button.dataset.interval;
    loadSelectedMarket();
  });
});

$("refresh").addEventListener("click", () => {
  loadSelectedMarket();
  loadWatchlist();
  showToast("Refreshing live data…");
});

window.addEventListener("resize", () => {
  if (state.candles.length) {
    const closes = state.candles.map((c) => c.close);
    drawChart(state.candles, ema(closes, 20), ema(closes, 50));
  }
});

updateClock();
setInterval(updateClock, 1000);
loadSelectedMarket();
loadWatchlist();
