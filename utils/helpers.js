import {makeAuthorizedRequest} from '../api/apiHelpers.js';
import {API_BASE_URL, API_SYMDATA_URL, API_LEVERAGE_URL, API_CANDLE_URL } from '../constants.js';
import { logger } from './logger.js';


export async function getSymbolData(symbol)
{
  try
  {
    const response = await fetch(`${API_BASE_URL}${API_SYMDATA_URL}&symbol=${symbol}`);
    const result = await response.json();

    
    let data = result.data[0];
    return data;
  }
  catch(error)
  {
    logger.error(`Error when fetching symbol data: ${error}`);
    throw error;
  }
}



export function timeToMs(sec, min, hrs)
{
  const ms = (sec * 1000) + (min * 60000) + (hrs * 3600000);
  return ms;
}

export async function timeToNextCandle(symbol)
{
  try
  {
    const response = await fetch(`${API_BASE_URL}${API_CANDLE_URL}?symbol=${symbol}&granularity=4H&productType=usdt-futures&limit=1`);
    const result = await response.json();
    
    let nextCandleTimeStamp = Number(result.data[0][0]) + timeToMs(0, 0, 4);
    let timestampCurrent = Date.now();
  
    let msToWait = nextCandleTimeStamp - timestampCurrent;

    return msToWait;
  }
  catch(error)
  {
    logger.error(`Error when getting candlestick data`);
    throw error;

  }
}




export async function changeLeverage(symbol, leverage)
{
  const reqBody = {
    symbol: symbol,
    productType: "USDT-FUTURES",
    marginCoin: "USDT",
    leverage: String(leverage)
  } 
  
  try
  {
    const response = await makeAuthorizedRequest(API_LEVERAGE_URL, "", JSON.stringify(reqBody), "POST");
    return response;
  }
  catch(error)
  {
    console.log("Error while changing leverage");
    throw error;
  } 

}

