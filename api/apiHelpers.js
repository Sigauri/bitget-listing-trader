import {API_BASE_URL, PRICE_API_URL} from "../constants.js";
import {createHmac} from "crypto";
import { logger } from '../utils/logger.js';


// Takes a query string like "?b=2&a=1" and returns it with params sorted by key ("?a=1&b=2")
function sortParamsByKey(params)
{
  if(!params || params === '?')
    return '';

  const paramsArr = params.replace(/^\?/, '').split("&");
  paramsArr.sort();

  return `?${paramsArr.join('&')}`;
}

let lastExecTime = 0; 

export async function makeAuthorizedRequest(requestPath, queryParams, bodyParams, method)
{
  if(lastExecTime === 0) 
    lastExecTime = Date.now();
  
  lastExecTime += 700;
  let timeToSleep = lastExecTime - Date.now(); 
  if(timeToSleep < 0)
  {
    lastExecTime = Date.now();
    timeToSleep = 0;
  }
  logger.info(`time to sleep: ${timeToSleep}`);
  await new Promise(r => setTimeout(r, timeToSleep));

  const secret_key = process.env.API_SECRET
  const api_key = process.env.API_KEY;
  
  const ts = String(Date.now());
  
  const methodUpper = method.toUpperCase();
  const sortedParams = sortParamsByKey(queryParams);
  const finalString = `${ts}${methodUpper}${requestPath}${sortedParams}${bodyParams}`; 

  const hm = createHmac("sha256", secret_key).update(finalString).digest("base64");

  const isPostReq = methodUpper === 'POST';

  let options = 
    {
      method: methodUpper,
      headers: {
        "ACCESS-KEY": String(api_key),
        "ACCESS-SIGN": hm,
        "ACCESS-PASSPHRASE": process.env.API_PASSWORD, 
        "ACCESS-TIMESTAMP": ts,
        "locale": "en_US",
        "Content-Type": "application/json"
      },
    }
  
  if(isPostReq)
    options.body = bodyParams;
 
  let response = null;
  let result = null;

  try
  {
    logger.info(`making a request to ${API_BASE_URL}${requestPath}${sortedParams}`)
    response = await fetch(`${API_BASE_URL}${requestPath}${sortedParams}`, options);
    result = await response.json(); 

    // Bitget signals success with code "00000"; treat anything else as an error even on HTTP 200
    if(!response.ok || result.code !== '00000')
      throw Error(`HTTP: ${response.status} \n Code: ${result.code} \n Message: ${result.msg}`);

    logger.success(`status: ${response.status}`);


  }
  catch(error)
  {  
    logger.error(`Error while making authorized request`); 
    throw error;
  }

  
  return result;

  
}

export async function getAccountBalance()
{ 
  const requestPath = "/api/v2/account/all-account-balance";
  const method = "get";
  const body = "";
  let data = await makeAuthorizedRequest(requestPath, '', body ? JSON.stringify(body) : '', method);
  data = data.data;
  
  const usdtBalance = data.find((element) => element.accountType === 'futures')
  return usdtBalance;
}



export async function getSymbolPrice(symbol)
{
  try
  {
    const response = await fetch(PRICE_API_URL.concat(symbol));
    const result = await response.json();

    return result.data[0].price;
  }
  catch(error)
  {
    logger.error(`Error while extracting price info for ${symbol}: ${error}`);
    throw error;
  }
}

export function roundToVolumePlace(value, volumePlace) {
  const factor = Math.pow(10, volumePlace);
  return Math.floor(value * factor) / factor;
}


