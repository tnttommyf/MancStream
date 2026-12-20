import json
import unittest
from websockets.asyncio.client import connect
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed
import rooms


class Tests(unittest.IsolatedAsyncioTestCase):
    async def test_protocol(self):
        async with serve(rooms.handle,'127.0.0.1',0) as server:
            url = 'ws://127.0.0.1:'+str(server.sockets[0].getsockname()[1])
            async with connect(url) as a, connect(url) as b:
                await a.send('{"op":"host"}')
                info = json.loads(await a.recv())
                self.assertRegex(info['code'],r'^\d{6}$')
                join = json.dumps(dict(op='join',code=info['code']))
                await b.send(join)
                guest = json.loads(await b.recv())
                async with connect(url) as c:
                    await c.send(join)
                    with self.assertRaises(ConnectionClosed):
                        await c.recv()
                async def step(ws,p,playing):
                    await ws.send(json.dumps(dict(p=p,playing=playing)))
                    return [json.loads(await peer.recv())['play'] for peer in (a,b)]
                self.assertEqual(await step(a,5,True),[False,False])
                self.assertEqual(await step(b,0,False),[False,True])
                self.assertEqual(await step(b,5,True),[True,True])
                self.assertEqual(await step(a,5,False),[False,False])
                await b.send(json.dumps(dict(p=15,playing=True,seek=True)))
                self.assertEqual(json.loads(await a.recv()),{'play':False})
                self.assertEqual(json.loads(await b.recv()),{'play':False})
                await a.send(json.dumps(dict(p=30,playing=True,seek=True)))
                self.assertNotIn('seek',json.loads(await a.recv()))
                self.assertEqual(json.loads(await b.recv())['seek'],30)
                await b.close()
                async with connect(url) as c:
                    await c.send(json.dumps(dict(op='resume',token=guest['token'])))
                    self.assertEqual(json.loads(await c.recv())['role'],'guest')
                    await c.send('{"op":"leave"}')
            self.assertFalse(rooms.rooms)

    async def test_expired(self):
        room=rooms.Room()
        room.created-=901
        async with serve(rooms.handle,'127.0.0.1',0) as server:
            async with connect('ws://127.0.0.1:'+str(server.sockets[0].getsockname()[1])) as ws:
                await ws.send(json.dumps(dict(op='join',code=room.code)))
                with self.assertRaises(ConnectionClosed):
                    await ws.recv()
        await room.close()

class SyncTests(unittest.IsolatedAsyncioTestCase):
    async def test_isolation(self):
        import sync
        async with serve(sync.sync,'127.0.0.1',0) as server:
            url='ws://127.0.0.1:'+str(server.sockets[0].getsockname()[1])
            async def message(**kwargs):
                async with connect(url) as ws:
                    await ws.send(json.dumps(kwargs))
                    return await ws.recv()
            self.assertEqual(await message(token='a'*64,data='MS1.test.blob.data'),'ok')
            self.assertEqual(await message(token='b'*64),'')
            self.assertEqual(await message(token='a'*64),'MS1.test.blob.data')
            sync.cache.clear()
