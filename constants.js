const API_LEVERAGE_URL = '/api/v2/mix/account/set-leverage'
const API_URL = 'https://api.bitget.com/api/v2/mix/market/contracts?productType=usdt-futures';
const PRICE_API_URL = 'https://api.bitget.com/api/v2/mix/market/symbol-price?productType=usdt-futures&symbol=';
const ASSETS_API_URL = 'https://api.bitget.com/api/v2/account/all-account-balance';  
const API_SYMDATA_URL = '/api/v2/mix/market/contracts?productType=usdt-futures';
const API_BASE_URL = 'https://api.bitget.com';
const API_ORDER_REQ_PATH = '/api/v2/mix/order/place-order';
const API_CANDLE_URL = '/api/v2/mix/market/candles';


export {API_URL, PRICE_API_URL, ASSETS_API_URL, API_BASE_URL, API_ORDER_REQ_PATH, API_SYMDATA_URL, API_LEVERAGE_URL, API_CANDLE_URL };
