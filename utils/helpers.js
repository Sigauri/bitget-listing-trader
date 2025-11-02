import {API_BASE_URL, API_SYMDATA_URL } from '../constants.js'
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
