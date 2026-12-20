"""Encrypted snapshot exchange. In-memory, last snapshot kept for up to 24h."""
import asyncio
import json
import re
import time
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

cache = {}
MAX_BYTES = 64 * 1024 * 1024


async def sync(ws):
    try:
        msg = json.loads(await asyncio.wait_for(ws.recv(), 10))
        if not isinstance(msg, dict):
            return
        token = msg.get('token')
        if not isinstance(token,str) or not re.fullmatch('[a-f0-9]{64}',token):
            return
        now = time.monotonic()
        for key,(expires,_) in list(cache.items()):
            if now >= expires:
                del cache[key]
        if 'data' in msg:
            data = msg['data']
            if not isinstance(data,str) or not re.fullmatch(r'MS1\.[A-Za-z0-9+/=.]+',data):
                return
            if len(cache)>=1000 or sum(len(s) for _,s in cache.values())+len(data)>MAX_BYTES:
                return
            cache[token] = (now+86400,data)
            await ws.send('ok')
        else:
            await ws.send(cache.get(token,(0,''))[1])
    except (TimeoutError,ValueError,ConnectionClosed):
        pass


async def main():
    async with serve(sync,'127.0.0.1',8766,max_size=2097152,max_queue=1):
        await asyncio.Future()


if __name__ == '__main__':
    asyncio.run(main())
