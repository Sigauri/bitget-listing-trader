# bitget-listing-trader

Automatically opens positions on **newly listed Bitget USDT-M perpetual futures**.

The trader watches a Redis list of Bitget futures symbols. When a new symbol appears, it waits for the contract to become tradable and then, at the start of the next 4-hour candle, opens a **long and a short position at the same time**, each with its own take-profit and stop-loss.

It is designed to run alongside **[TokenTracker](https://github.com/Sigauri/TokenTracker)**, a new-listing tracker that polls Binance, BingX and Bitget and writes new symbols to Redis. TokenTracker finds the new listings and this bot trades them. Any other process that writes to a Redis list in the same format works too (see [Using it with TokenTracker](#using-it-with-tokentracker)).

> ⚠️ **This bot places real, leveraged orders with real money.** Use it at your own risk. Test with small sizes first. Nothing here is financial advice.

## How it works

1. Every second, the trader reads the Redis list (`bitget:futures:symbols` by default) and compares it with the previous read. Only symbols added **after** the trader starts are treated as new.
2. For each new symbol, it checks the contract status on Bitget:
   - `normal`: schedules a position open at the next 4h candle boundary (UTC: 00:00, 04:00, 08:00, …).
   - `listed` (announced but not yet tradable): checks the status every 10 seconds until it becomes `normal`, then schedules as above.
   - anything else: skipped.
3. At open time it:
   - sets leverage to **5x**,
   - opens a **long**: market buy, take-profit +30%, stop-loss −10%,
   - opens a **short**: market sell, take-profit −30%, stop-loss +10%,
   - sizes each side at about **50 USDT** of the coin, rounded to the contract's size precision.

Position parameters are constants at the top of `index.js`.

## Requirements

- Node.js 18+
- A Redis instance that something keeps filled with Bitget USDT-M futures symbols, such as [TokenTracker](#using-it-with-tokentracker). The trader only reads the list. It expects a Redis **list** of symbol names such as `BTCUSDT`, with new listings appended using `RPUSH`.
- A Bitget account with:
  - an API key that has **futures trading** permission,
  - futures position mode set to **hedge mode** (opening a long and a short on the same symbol requires it),
  - enough USDT in the futures account.

## Setup

```bash
git clone https://github.com/<you>/bitget-listing-trader.git
cd bitget-listing-trader
npm install
cp .env.example .env   # then fill in your values
npm start
```

### Configuration (`.env`)

| Variable            | Description                                   | Default                   |
|---------------------|-----------------------------------------------|---------------------------|
| `API_KEY`           | Bitget API key                                | (required)                |
| `API_SECRET`        | Bitget API secret                             | (required)                |
| `API_PASSWORD`      | Bitget API passphrase                         | (required)                |
| `REDIS_URL`         | Redis connection URL                          | `redis://localhost:6379`  |
| `REDIS_SYMBOLS_KEY` | Redis list holding Bitget futures symbols     | `bitget:futures:symbols`  |

## Using it with TokenTracker

[TokenTracker](https://github.com/Sigauri/TokenTracker) is the intended source of new symbols. Its poller already writes to `bitget:futures:symbols` in the format this bot reads, so no adapter is needed:

```
 TokenTracker poller ──RPUSH──▶ Redis  bitget:futures:symbols ──▶ bitget-listing-trader ──▶ Bitget orders
 (Binance/BingX/Bitget)                                       └──▶ TokenTracker Telegram bot (announcements)
```

1. Start TokenTracker with `docker compose up -d` in its repo. Its compose file publishes Redis on host port **6380**.
2. Point the trader at that Redis in `.env`:
   ```
   REDIS_URL=redis://localhost:6380
   ```
3. Run `npm start`.

TokenTracker clears and refills its Redis lists on startup, and the trader ignores symbols that are already in the list when it starts. So existing pairs are never traded, only genuinely new listings. TokenTracker also passes on Bitget contracts that are announced but not yet trading (status `listed`). The trader picks these up early and waits until they become tradable.

## Logs

Logs go to the console and are appended to `app.log` in the directory the bot was started from.

## Known limitations

- Scheduled opens are kept in memory. Restarting the bot loses any pending ones.
- A symbol stuck in `listed` is polled forever (no timeout yet).
- Authenticated requests are spaced at least 700 ms apart, so the long and short orders are not placed at exactly the same moment.

## License

ISC
