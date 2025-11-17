import { createClient } from 'redis';
import { makeAuthorizedRequest, getSymbolPrice, getAccountBalance, roundToVolumePlace } from './api/apiHelpers.js'; 
import { logger } from './utils/logger.js';
import { getSymbolData, changeLeverage, timeToMs, timeToNextCandle} from './utils/helpers.js';
import {API_URL, PRICE_API_URL, API_ORDER_REQ_PATH  } from './constants.js';
const hostname = "127.0.0.1";
const port = 8000;



const client = createClient({url: 'redis://localhost:6381'});
client.on('error', err => logger.info('Redis Client Error', err));
await client.connect();


const key = "bitget:futures:symbols";


let oldSymbols = await client.lRange(key, "0", "-1");
const originalFetch = global.fetch;

/*
global.fetch = async (url) => {
  logger.info(`Mock fetch called for: ${url}`);

  await new Promise(r => setTimeout(r, 100));
  // throw new Error("NetworkError: failed to fetch"); 
  return {
    json: async () => ({
    "code": "00000",
    "msg": "success",
    "requestTime": 1761508119033,
    "data": [
      {
        "symbol": "APRUSDT",
        "baseCoin": "APR",
        "quoteCoin": "USDT",
        "buyLimitPriceRatio": "0.15",
        "sellLimitPriceRatio": "0.15",
        "feeRateUpRatio": "0.005",
        "makerFeeRate": "0.0002",
        "takerFeeRate": "0.0006",
        "openCostUpRatio": "0.01",
        "supportMarginCoins": [
          "USDT"
        ],
        "minTradeNum": "1",
        "priceEndStep": "1",
        "volumePlace": "0",
        "pricePlace": "4",
        "sizeMultiplier": "1",
        "symbolType": "perpetual",
        "minTradeUSDT": "5",
        "maxSymbolOrderNum": "200",
        "maxProductOrderNum": "1000",
        "maxPositionNum": "150",
        "symbolStatus": "listed",
        "offTime": "-1",
        "limitOpenTime": "-1",
        "deliveryTime": "",
        "deliveryStartTime": "",
        "deliveryPeriod": "",
        "launchTime": "",
        "fundInterval": "4",
        "minLever": "1",
        "maxLever": "50",
        "posLimit": "0.05",
        "maintainTime": "",
        "openTime": "1761206315547",
        "maxMarketOrderQty": "30000",
        "maxOrderQty": "100000"
      }
    ]
})
  };
};
*/
// in ms
const POLLING_INTERVAL = 1000;

let newSymbolsTimer = null;
const statusTimersMap = new Map();


async function openPosition(symbol)
{
  

  try
  {

    logger.info(`Opening a position for ${symbol}`);

    const data = await getSymbolData(symbol);
    const coinPrice = Number(await getSymbolPrice(data.symbol)); 
    const pricePlace = Number(data.pricePlace);

    const takeProfitLong = coinPrice * 1.3; 
    const takeProfitShort = coinPrice - ((coinPrice / 100) * 30);

    const stopLossLong = coinPrice - ((coinPrice / 100) * 10);
    const stopLossShort = coinPrice + ((coinPrice / 100) * 10);
    
    const takeProfitLongRounded = Number(takeProfitLong.toFixed(pricePlace));
    const takeProfitShortRounded = Number(takeProfitShort.toFixed(pricePlace));
   
    const stopLossLongRounded = Number(stopLossLong.toFixed(pricePlace));
    const stopLossShortRounded = Number(stopLossShort.toFixed(pricePlace));

    if(!coinPrice)
    {
      logger.info(`dropping the symbol ${data.symbol}`); 
      return;
    }

    const accountData = await getAccountBalance();
     
    const usdtBalance = accountData.usdtBalance;
    const volumePlace = data.volumePlace;
    
    const amountCoinToBuy = roundToVolumePlace(50 / coinPrice, volumePlace);
     
    const reqBodyLong = {
      symbol: data.symbol,
      productType: "USDT-FUTURES",
      marginMode: "isolated",
      marginCoin: "USDT",
      size: String(amountCoinToBuy),
      side: "buy",
      tradeSide: "open",
      orderType: "market",
      presetStopSurplusPrice: String(takeProfitLongRounded),
      presetStopLossPrice: String(stopLossLongRounded)
    }

    const reqBodyShort = {
      symbol: data.symbol,
      productType: "USDT-FUTURES",
      marginMode: "isolated",
      marginCoin: "USDT",
      size: String(amountCoinToBuy),
      side: "sell",
      tradeSide: "open",
      orderType: "market",
      presetStopSurplusPrice: String(takeProfitShortRounded),
      presetStopLossPrice: String(stopLossShortRounded)
    }
    
    const responseLong = await makeAuthorizedRequest(API_ORDER_REQ_PATH, '', JSON.stringify(reqBodyLong), 'POST'); 
    const responseShort = await makeAuthorizedRequest(API_ORDER_REQ_PATH, '', JSON.stringify(reqBodyShort), 'POST'); 

    const leverageData = await changeLeverage(symbol, 5);
  }  
  catch(error)
  {
    logger.error(`Error while opening a position: ${error}`);
    logger.error(`Aborting ${symbol}`);
    return;
  }

}



function diffSymbols(oldSymbols, newSymbols)
{
  let diff = newSymbols.filter((element, index) => {
    if(oldSymbols.includes(element)) 
      return false;
    return true;
  })

  return diff;
}


// Delay in ms 
async function schedulePositionOpen(symbol, delay)
{
  logger.info(`Scheduling position open for the symbol ${symbol} in ${delay}ms`);
  setTimeout(() => {openPosition(symbol)}, delay);     
}


// TODO: Implement timeout 
async function statusPoller(symbol)
{

  try
  {
    let data = await getSymbolData(symbol); 
    const status = data.symbolStatus; 

    if(status === "listed")
    {
      logger.info(`Status for ${symbol} still "listed"`);
      return;
    }
    else if(status === "normal")
    {
      //Schedule position open in 4h
      logger.success(`Status for ${symbol} is now "normal"`)

      const timeMs = await timeToNextCandle(value);
      await schedulePositionOpen(symbol, timeMs);
    }
    else
    {
      logger.warn(`Status for ${symbol} is ${status}; Aborting.`);
    }
  }
  catch(error)
  {
    logger.error(`error while polling for status of ${symbol}: ${error}`);
    logger.error("ABORTING");
  }
  
  logger.info('Stopping status polling');
  clearInterval(statusTimersMap.get(symbol))
  statusTimersMap.delete(symbol);
}



async function processSymbol(value, index, array)
{
  logger.info(`processing ${value}`); 
  
  try
  {
    let data = await getSymbolData(value); 
    const status = data.symbolStatus;

    if(status === "normal")
    {
      // Schedule position open in 4h
      const timeMs = await timeToNextCandle(value);
      schedulePositionOpen(value, timeMs);
    }
    else if(status === "listed")
    {
      logger.info("Symbol is listed. Starting the status poller.")

      // Schedule status poller
      const timer = setInterval(() => {statusPoller(value)}, timeMs);
      statusTimersMap.set(value, timer);
    }
    else
    {
      logger.warn(`Symbol ${value} has a status ${status} and cannot be traded`)
      logger.warn(`Aborting symbol ${value}`);
      return ;
    }

  }
  catch(error)
  {
    logger.error(`Error while processing symbol ${value}: ${error}`);
    logger.error(`Dumping the symbol`);
    return;
  }
}



async function checkNewSymbols()
{      
  const newSymbols = await client.lRange(key, "0", "-1");

  // Diff both ways ( old & new ) for testing purposes
  // Change after
  const diff = diffSymbols(oldSymbols, newSymbols);
  oldSymbols = newSymbols; 

  if(diff.length !== 0)
  {
    logger.info(`New symbol(s): ${diff}`)
    diff.forEach(processSymbol);

  }
}

 newSymbolsTimer = setInterval(checkNewSymbols, POLLING_INTERVAL);

