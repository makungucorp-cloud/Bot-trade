# ProEdge Trading Dashboard

A free, static market-analysis website hosted with GitHub Pages.

## Publish the site

1. Open **Settings → Pages** and choose **Deploy from a branch**. Select branch **`gh-pages`** and folder **`/ (root)`**, then save.
2. Open **Actions → Deploy trading dashboard to GitHub Pages → Run workflow** and run it on the `main` branch. Pushes that change `web/` will deploy automatically after that.
3. When the Pages setting is active and deployment succeeds, open the site link shown in **Settings → Pages**. The expected address is `https://makungucorp-cloud.github.io/Bot-trade/`.

The site uses Binance's public spot API in the visitor's browser for crypto prices and candles. It computes EMA 20/50 crossovers and RSI 14 locally. The dashboard does not require the Telegram token, does not send Telegram messages, and cannot place trades. Market-data availability depends on Binance access and network connectivity.

## Local preview

Open `web/index.html` in a browser or serve the `web/` directory with any static web server.

All signal output is educational information, not financial advice.
