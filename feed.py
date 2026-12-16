import json,time,urllib.request,urllib.parse
from concurrent.futures import ThreadPoolExecutor
def fetch(key):
    symbol,interval=key.split(':')
    url='https://data-api.binance.vision/api/v3/klines?'+urllib.parse.urlencode(dict(symbol=symbol,interval=interval,limit=500))
    with urllib.request.urlopen(url,timeout=18) as response: rows=json.load(response)
    now=int(time.time()*1000)
    return key,[dict(t=int(r[0]),o=float(r[1]),c=float(r[4])) for r in rows if int(r[6])<now]
def safe(key):
    try:
        k,b=fetch(key)
        return k,dict(bars=b)
    except Exception as e:
        return key,dict(error=str(e))
keys=[s+':'+i for s in ['BTCUSDT','ETHUSDT','SOLUSDT'] for i in ['15m','1h','1d']]
with ThreadPoolExecutor(max_workers=3) as pool:
    print(json.dumps(dict(pool.map(safe,keys)),allow_nan=False))
