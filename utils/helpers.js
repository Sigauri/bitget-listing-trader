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
  const now = new Date();

  // Length of a 4h candle in ms
  const candleMs = 4 * 60 * 60 * 1000;

  // Get current time in ms since epoch
  const nowMs = now.getTime();

  // Find how far we are into the current 4h block
  const offsetInBlock = nowMs % candleMs;

  // Time until next block boundary
  const msLeft = candleMs - offsetInBlock;

  return msLeft;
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
    logger.info(`changeLeverage called`);
    const response = await makeAuthorizedRequest(API_LEVERAGE_URL, "", JSON.stringify(reqBody), "POST");
    console.dir(response);
    return response;
  }
  catch(error)
  {
    console.log("Error while changing leverage");
    throw error;
  } 

}

