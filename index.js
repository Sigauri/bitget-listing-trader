import { createClient } from 'redis';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { makeAuthorizedRequest, getSymbolPrice, roundToVolumePlace } from './api/apiHelpers.js';
import { logger } from './utils/logger.js';
import { getSymbolData, changeLeverage, timeToNextCandle } from './utils/helpers.js';
import { API_ORDER_REQ_PATH } from './constants.js';

// Load .env from the project root, regardless of the directory the bot is started from
dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), '.env'), quiet: true });

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const SYMBOLS_KEY = process.env.REDIS_SYMBOLS_KEY ?? 'bitget:futures:symbols';

// How often to check Redis for new symbols (ms)
const POLLING_INTERVAL = 1000;
// How often to re-check the status of a symbol that is "listed" but not yet tradable (ms)
const STATUS_POLL_INTERVAL = 10_000;

// Position parameters
const POSITION_SIZE_USDT = 50;
const LEVERAGE = 5;
const TAKE_PROFIT_PCT = 30;
const STOP_LOSS_PCT = 10;


const client = createClient({ url: REDIS_URL });
client.on('error', err => logger.error('Redis Client Error', err));
await client.connect();

let oldSymbols = await client.lRange(SYMBOLS_KEY, 0, -1);

const statusTimersMap = new Map();


async function openPosition(symbol)
{
  try
  {
    logger.info(`Opening a position for ${symbol}`);

    const data = await getSymbolData(symbol);
    const coinPrice = Number(await getSymbolPrice(data.symbol));

    if(!coinPrice)
    {
      logger.info(`No price for ${data.symbol}; dropping the symbol`);
      return;
    }

    const pricePlace = Number(data.pricePlace);
    const round = (value) => Number(value.toFixed(pricePlace));

    const takeProfitLong  = round(coinPrice * (1 + TAKE_PROFIT_PCT / 100));
    const takeProfitShort = round(coinPrice * (1 - TAKE_PROFIT_PCT / 100));
    const stopLossLong    = round(coinPrice * (1 - STOP_LOSS_PCT / 100));
    const stopLossShort   = round(coinPrice * (1 + STOP_LOSS_PCT / 100));

    const size = String(roundToVolumePlace(POSITION_SIZE_USDT / coinPrice, Number(data.volumePlace)));

    const baseOrder = {
      symbol: data.symbol,
      productType: "USDT-FUTURES",
      marginMode: "isolated",
      marginCoin: "USDT",
      size,
      tradeSide: "open",
      orderType: "market",
    };

    const reqBodyLong = {
      ...baseOrder,
      side: "buy",
      presetStopSurplusPrice: String(takeProfitLong),
      presetStopLossPrice: String(stopLossLong)
    };

    const reqBodyShort = {
      ...baseOrder,
      side: "sell",
      presetStopSurplusPrice: String(takeProfitShort),
      presetStopLossPrice: String(stopLossShort)
    };

    // Leverage must be set before the orders are placed, otherwise they open with the previous leverage
    await changeLeverage(data.symbol, LEVERAGE);

    await makeAuthorizedRequest(API_ORDER_REQ_PATH, '', JSON.stringify(reqBodyLong), 'POST');
    await makeAuthorizedRequest(API_ORDER_REQ_PATH, '', JSON.stringify(reqBodyShort), 'POST');

    logger.success(`Opened long and short positions for ${data.symbol}`);
  }
  catch(error)
  {
    logger.error(`Error while opening a position: ${error}`);
    logger.error(`Aborting ${symbol}`);
  }
}


function diffSymbols(oldSymbols, newSymbols)
{
  return newSymbols.filter(symbol => !oldSymbols.includes(symbol));
}


// Delay in ms
function schedulePositionOpen(symbol, delay)
{
  logger.info(`Scheduling position open for the symbol ${symbol} in ${delay}ms`);
  setTimeout(() => { openPosition(symbol); }, delay);
}


function stopStatusPolling(symbol)
{
  logger.info(`Stopping status polling for ${symbol}`);
  clearInterval(statusTimersMap.get(symbol));
  statusTimersMap.delete(symbol);
}


// TODO: Implement timeout
async function statusPoller(symbol)
{
  try
  {
    const data = await getSymbolData(symbol);
    const status = data.symbolStatus;

    if(status === "listed")
    {
      logger.info(`Status for ${symbol} still "listed"`);
      return;
    }
    else if(status === "normal")
    {
      logger.success(`Status for ${symbol} is now "normal"`);

      const timeMs = timeToNextCandle();
      schedulePositionOpen(symbol, timeMs);
    }
    else
    {
      logger.warn(`Status for ${symbol} is ${status}; Aborting.`);
    }
  }
  catch(error)
  {
    logger.error(`Error while polling for status of ${symbol}: ${error}`);
    logger.error("ABORTING");
  }

  stopStatusPolling(symbol);
}


async function processSymbol(symbol)
{
  logger.info(`Processing ${symbol}`);

  try
  {
    const data = await getSymbolData(symbol);
    const status = data.symbolStatus;

    if(status === "normal")
    {
      // Open the position at the start of the next 4h candle
      const timeMs = timeToNextCandle();
      schedulePositionOpen(symbol, timeMs);
    }
    else if(status === "listed")
    {
      if(statusTimersMap.has(symbol))
        return;

      logger.info(`${symbol} is listed but not yet tradable. Starting the status poller.`);
      const timer = setInterval(() => { statusPoller(symbol); }, STATUS_POLL_INTERVAL);
      statusTimersMap.set(symbol, timer);
    }
    else
    {
      logger.warn(`Symbol ${symbol} has a status ${status} and cannot be traded`);
      logger.warn(`Aborting symbol ${symbol}`);
    }
  }
  catch(error)
  {
    logger.error(`Error while processing symbol ${symbol}: ${error}`);
    logger.error(`Dumping the symbol`);
  }
}


async function checkNewSymbols()
{
  try
  {
    const newSymbols = await client.lRange(SYMBOLS_KEY, 0, -1);
    const diff = diffSymbols(oldSymbols, newSymbols);
    oldSymbols = newSymbols;

    if(diff.length !== 0)
    {
      logger.info(`New symbol(s): ${diff}`);
      diff.forEach(symbol => processSymbol(symbol));
    }
  }
  catch(error)
  {
    logger.error(`Error while reading symbols from Redis: ${error}`);
  }
}


logger.info(`Watching Redis list "${SYMBOLS_KEY}"`);
setInterval(checkNewSymbols, POLLING_INTERVAL);
