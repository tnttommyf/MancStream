"""Ephemeral two-person synchronisation. Terminate TLS at a trusted reverse proxy."""
import asyncio
import json
import secrets
import time
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

codes = {}
tokens = {}
rooms = set()


class Room:
    def __init__(self):
        self.created = time.monotonic()
        self.code = f"{secrets.randbelow(1000000):06}"
        while self.code in codes:
            self.code = f"{secrets.randbelow(1000000):06}"
        codes[self.code] = self
        rooms.add(self)
        self.members = {}
        self.positions = {}
        self.last_seen = {}
        self.playing = True
        self.held = set()

    def attach(self, role, ws):
        self.members[role] = ws
        token = secrets.token_urlsafe(32)
        tokens[token] = self, role
        return token

    def status(self, role, p, playing):
        if role == 'host' and role not in self.held:
            self.playing = playing
        now = time.monotonic()
        self.last_seen[role] = now
        for stale, last in self.last_seen.items():
            if now-last > 4:
                self.positions.pop(stale, None)
        self.positions[role] = p
        ready = len(self.positions) == 2 and len(self.members) == 2
        if ready:
            low = min(self.positions.values())
            self.held = {r for r, pos in self.positions.items()
                         if pos-low >= (0.75 if r in self.held else 5)}
        else:
            self.held = set(self.members)
        return {r: ready and self.playing and r not in self.held for r in self.members}

    async def close(self):
        rooms.discard(self)
        if codes.get(self.code) is self:
            codes.pop(self.code)
        for token, (room, _) in list(tokens.items()):
            if room is self:
                tokens.pop(token)
        for ws in list(self.members.values()):
            await ws.close(1000)


async def handle(ws):
    room = None
    try:
        msg = json.loads(await asyncio.wait_for(ws.recv(), 10))
        if not isinstance(msg, dict):
            return
        if msg.get('op') == 'host' and len(rooms) < 2000:
            room, role = Room(), 'host'
        elif msg.get('op') == 'join':
            candidate = codes.pop(str(msg.get('code')), None)
            if not candidate or time.monotonic()-candidate.created >= 900:
                return
            room, role = candidate, 'guest'
        elif msg.get('op') == 'resume':
            pair = tokens.pop(str(msg.get('token')), None)
            if not pair:
                return
            room, role = pair
            old = room.members.get(role)
            if old:
                await old.close()
        else:
            return
        token = room.attach(role, ws)
        await ws.send(json.dumps(dict(token=token, code=room.code, role=role)))
        async for raw in ws:
            data = json.loads(raw)
            if not isinstance(data, dict):
                return
            if data.get('op') == 'leave':
                await room.close()
                return
            p = data.get('p')
            if type(p) not in (int,float) or not 0 <= p <= 1e7 or type(data.get('playing')) is not bool:
                return
            commands = room.status(role,p,data['playing'])
            # A deliberate seek is distinct from natural drift. Only the host
            # can ask another device to move its playhead.
            seek = role == 'host' and data.get('seek') is True
            for member, play in commands.items():
                target = room.members.get(member)
                if target:
                    try:
                        command = dict(play=play)
                        if seek and member == 'guest':
                            command['seek'] = p
                        await target.send(json.dumps(command))
                    except ConnectionClosed:
                        pass
    except (ValueError, TimeoutError, ConnectionClosed):
        pass
    finally:
        if room and room.members.get(role) is ws:
            room.members.pop(role)
            room.positions.pop(role,None)
            room.held = set(room.members)


async def main():
    async with serve(handle,'127.0.0.1',8765,max_size=512,max_queue=4):
        while True:
            await asyncio.sleep(10)
            for room in list(rooms):
                age = time.monotonic()-room.created
                if age >= 43200 or (age >= 900 and codes.get(room.code) is room):
                    await room.close()


if __name__ == '__main__':
    asyncio.run(main())
