import {API_URL, ASSETS_API_URL, API_BASE_URL, PRICE_API_URL} from "../constants.js";
import {createHmac} from "crypto";
import { logger } from '../utils/logger.js';
import dotenv from "dotenv";
dotenv.config({path: '../.env'});


async function sortParamsByKey(params)
{
  const paramsArr = params.slice(1).split("&");  
  paramsArr.sort();
  
  let sortedParamsString = `?${paramsArr[0]}`;
    
  for (const param of paramsArr.slice(1))
    sortedParamsString += `&${param}`;
    
  return params;
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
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
  const sortedParams = await sortParamsByKey(queryParams); 
  const finalString = `${ts}${methodUpper}${requestPath}${sortedParams}${bodyParams}`; 

  const hm = createHmac("sha256", secret_key).update(finalString).digest("base64");

  console.log('\n\n');
  
  const isPostReq = methodUpper === 'POST';
  const body = isPostReq ? {bodyParams} : null;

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
    await new Promise(res => setTimeout(res, 1000));
    response = await fetch(`${API_BASE_URL}${requestPath}${sortedParams}`, options);
    result = await response.json(); 

    if(!response.ok) 
      throw Error(`HTTP: ${response.status} \n Message: ${result.msg}`);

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



export async function getSymbolPrice(symbol, currentSymbol) 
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
    logger.info(`Error while extracting price info `);
    currentSymbol = "";
    throw error;
  }
  
  
  return null;

}

export function roundToVolumePlace(value, volumePlace) {
  const factor = Math.pow(10, volumePlace);
  return Math.floor(value * factor) / factor;
}


