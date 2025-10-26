
import { createClient } from 'redis';
const hostname = "127.0.0.1";
const port = 8000;



function log(...args) {
  const ts = new Date().toISOString();
  console.log(`[${ts}]`, ...args);
}


const client = createClient({url: 'redis://localhost:6381'});
client.on('error', err => log('Redis Client Error', err));
await client.connect();


const key = "bitget:futures:symbols";






// Periodically check if we've got a new symbol
// If there is a new symbol, see the launch time and status
// If online - make the purchase
const API_URL = 'https://api.bitget.com/api/v2/mix/market/contracts?productType=usdt-futures';
const PRICE_API_URL = 'https://api.bitget.com/api/v2/mix/market/symbol-price?productType=usdt-futures&symbol=' 

let oldSymbols = await client.lRange(key, "0", "-1");
const originalFetch = global.fetch;

global.fetch = async (url) => {
  log(`Mock fetch called for: ${url}`);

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
        "symbolStatus": "normal",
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

// in ms
const POLLING_INTERVAL = 3000;

let currentSymbol = "";
let statusPollingTimer = null;


async function getSymbolPrice(symbol) 
{
  try
  {
    const response = await fetch(PRICE_API_URL.concat(symbol));
    const result = await response.json();
    const price = result.data[0].price; 
    return price;
  }
  catch(error)
  {
    log(`Error while extracting price info ${error} `);
    currentSymbol = "";
  }
  

    return null;

}

async function openPosition(data)
{
  log(`opening a position for ${data.symbol} ( mock ) `);

  const price = await getSymbolPrice(data.symbol); 

  if(!price)
  {
    log(`dropping the symbol ${data.symbol}`); 
    return;

  }
  

 
}



// function to periodically check the status
// to see if it's change from listing to normal
async function checkStatus()
{
  try
  {
    const response = await fetch(API_URL.concat(`&symbol=${currentSymbol}`));
    const result = await response.json();   
    const data = result.data[0]; 
    const status = data.symbolStatus;
    
    if(staus === "listed")
    {
      log(`symbol ${currentSymbol} still "listed", waiting`);
      return;
    }
    if(status === "normal")
    {
      log(`symbol ${currentSymbol} is now "normal", stopping polling and trading`);
      clearInterval(statusPollingInterval);
      await openPosition(data);
      return;
    }
     
    clearInterval(statusPollingInterval);
    log(`symbol ${currentSymbol} cannot be traded - dropping`);
  }
  catch(error)
  {
    console.error(`Error when polling for status: ${error}`);
    console.error(`Dropping the symbol `);
     
    currentSymbol = "";
    clearInterval(statusPollingTimer);
  }

}


async function validateCoin(coinData)
{
  if(coinData.symbolStatus === "listed")
  {
    log("Coin listed - polling status until available for trade");
    
    currentSymbol = coinData.symbol;
    statusPollingTimer = setInterval(checkStatus, POLLING_INTERVAL);

  }
  if(coinData.symbolStatus === "normal")
    return true;
  
  log("Coint not available for trade");
  return false;
}

async function checkNewSymbols()
{      
  log("Checking for new symbols");
  const newSymbols = await client.lRange(key, "0", "-1");

  let diff = newSymbols.filter((element, index) => {
    if(oldSymbols.includes(element)) 
      return false;
    return true;
  });

  
  if(diff.length !== 0)
  {

    log(`New symbol: ${diff[0]}`)

    try{
      const response = await fetch(API_URL.concat(`&symbol=${diff[0]}`));
      global.fetch = originalFetch;
      const result = await response.json();
      const data = result.data[0];

      const coinValid = validateCoin(data);
      
      if(coinValid)
      {
        log("Coin validated");
        log(data);
        openPosition(data);
        // clearInterval checkNewSymbols while the position is open
      }
      else
      {
        if(!statusPollingTimer)
        {
          log("Coing cannot be traded - droppign the symbol");
          return;
        }
      }

    }
    catch(error)
    {
      console.error(`Error: ${error}`);
      console.trace();
    }

    oldSymbols = newSymbols; 

  }
  else{
    log("Nothing found\n"); 
  }
}

setInterval(checkNewSymbols, POLLING_INTERVAL);

