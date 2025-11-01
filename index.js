import { createClient } from 'redis';
import { makeAuthorizedRequest, getSymbolPrice, getAccountBalance, roundToVolumePlace} from './api/apiHelpers.js'; 
import { logger } from './utils/logger.js';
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
const POLLING_INTERVAL = 5000;

let state = {
  currentSymbol: ""
};
let statusPollingTimer = null;
let newSymbolsTimer = null;


async function openPosition(data)
{

  const coinPrice = await getSymbolPrice(data.symbol); 
  logger.info(`price for ${data.symbol}: ${coinPrice} `);

  if(!coinPrice)
  {
    logger.info(`dropping the symbol ${data.symbol}`); 
    return;
  }

  const accountData = await getAccountBalance();
  const usdtBalance = accountData.usdtBalance;
  const volumePlace = data.volumePlace;
  
  const amountCoinToBuy = roundToVolumePlace(6 / coinPrice, volumePlace);
 

  /*
  const reqBody = {
    symbol: data.symbol,
    productType: "USDT-FUTURES",
    marginMode: "isolated",
    marginCoin: "USDT",
    size: String(amountCoinToBuy),
    side: "buy",
    tradeSide: "open",
    orderType: "market"
  }
  console.dir(reqBody, {depth: null, colors: true});
  const response = await makeAuthorizedRequest(API_ORDER_REQ_PATH, '', JSON.stringify(reqBody), 'POST'); 
  */
  logger.info(`opening a position for ${amountCoinToBuy} ${data.symbol} ( mock ) `);

  setTimeout(() => {

    logger.info(`position opened`);

  }, 15000);
  
/*
  const bodyObject = {
    productType: "usdt-futures",
    symbol: "APRUSDT", 
    marginMode: "isolated",
    marginCoin: "USDT",
    sizs: ""

  }
  await makeAuthorizedRequest("/api/v2/mix/order/place-order", "", bodyObject, "POST");
  */
}



// function to periodically check the status
// to see if it's change from listing to normal
async function checkStatus()
{
  try
  {
    const response = await fetch(API_URL.concat(`&symbol=${state.currentSymbol}`));
    const result = await response.json();   
    const data = result.data[0]; 
    const status = data.symbolStatus;
    
    if(status === "listed")
    {
      logger.info(`symbol ${state.currentSymbol} still "listed", waiting`);
      return;
    }
    if(status === "normal")
    {
      logger.info(`symbol ${state.currentSymbol} is now "normal", stopping polling and trading`);
      clearInterval(statusPollingTimer);
      await openPosition(data);
      return;
    }
     
    clearInterval(statusPollingTimer);
    logger.info(`symbol ${state.currentSymbol} cannot be traded - dropping`);
  }
  catch(error)
  {
    console.error(`Error when polling for status: ${error}`);
    console.error(`Dropping the symbol `);
     
    state.currentSymbol = "";
    clearInterval(statusPollingTimer);
  }

}


async function validateCoin(coinData)
{
  if(coinData.symbolStatus === "listed")
  {
    logger.info("Coin listed - polling status until available for trade");
    
    state.currentSymbol = coinData.symbol;
    statusPollingTimer = setInterval(checkStatus, POLLING_INTERVAL);
  }
  else if(coinData.symbolStatus === "normal")
    return true;
  else
    logger.info("Coin not available for trade");
  return false;
}

async function checkNewSymbols()
{      
  logger.info("Checking for new symbols");
  const newSymbols = await client.lRange(key, "0", "-1");

  // Diff both ways ( old & new ) for testing purposes
  // Change after
  let diff = newSymbols.filter((element, index) => {
    if(oldSymbols.includes(element)) 
      return false;
    return true;
  }).concat(oldSymbols.filter((element, index) => {
    if(newSymbols.includes(element))
      return false;
    return true;
  }));
  
  if(diff.length !== 0)
  {

    logger.info(`New symbol(s): ${diff}`)

    try{
      const response = await fetch(API_URL.concat(`&symbol=${diff[0]}`));
      
      global.fetch = originalFetch;
      const result = await response.json();
      let data = result.data[0];

      data.symbolStatus = "listed"; 
      
      const coinValid = await validateCoin(data);
      logger.info(`coinValid: ${coinValid}`); 

      if(coinValid)
      {
        logger.info("Coin validated");
        logger.info(data);
        openPosition(data);
        
        // clearInterval checkNewSymbols while the position is open
        clearInterval(newSymbolsTimer);
      }
      else if(!statusPollingTimer)
      {
        logger.info("Coin cannot be traded - droppign the symbol");
        return;
      }
      else
      {
        logger.info('status is "listed" - stop checking new symbols');
        clearInterval(newSymbolsTimer);
      }

    }
    catch(error)
    {
      logger.error(`Error: ${error}`);
      console.trace();
    }

    oldSymbols = newSymbols; 

  }
  else{
    logger.info("Nothing found\n"); 
  }
}

 newSymbolsTimer = setInterval(checkNewSymbols, POLLING_INTERVAL);

