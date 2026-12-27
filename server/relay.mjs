// Tiny relay: passes riders' positions around a room and remembers the day's runs.
// It keeps nothing on disk and never sees a name or an address in a message.
import { WebSocketServer } from 'ws'
const rooms = new Map(), MAX_ROOM = 60, KEEP = 30
let ids = 0
const room = (k) => rooms.get(k) || rooms.set(k, { c: new Set(), runs: [] }).get(k)
const okS = (s) => Array.isArray(s) && s.length === 8 && s.every((x) => Number.isFinite(x) && Math.abs(x) < 1e6)
const wss = new WebSocketServer({ port: +(process.env.PORT || 5189), maxPayload: 400_000 })
wss.on('connection', (ws, req) => {
  const k = (new URL(req.url, 'http://x').searchParams.get('room') || '').replace(/[^0-9]/g, '').slice(0, 12), r = room(k)
  if (!k || r.c.size >= MAX_ROOM) return ws.close()
  const id = ++ids; let budget = 40, big = 0; r.c.add(ws)
  const all = (m, me) => { const s = JSON.stringify(m); for (const o of r.c) if (o !== me && o.readyState === 1 && o.bufferedAmount < 65536) o.send(s) }
  const tick = setInterval(() => { budget = Math.min(budget + 20, 40) }, 1000); all({ t: 'n', n: r.c.size })
  ws.on('message', (d) => {
    if (budget-- <= 0) return; let m; try { m = JSON.parse(d) } catch { return }
    if (m.t === 's' && okS(m.s)) all({ t: 's', id, s: m.s }, ws)
    else if (m.t === 'start') ws.send(JSON.stringify({ t: 'ghosts', g: [...r.runs].sort(() => Math.random() - 0.5).slice(0, 4) }))
    else if (m.t === 'run' && Date.now() - big > 5000 && Array.isArray(m.run) && m.run.length >= 40 && m.run.length <= 2400 && m.run.every(okS)) { big = Date.now(); r.runs.push({ id: ++ids, run: m.run }); if (r.runs.length > KEEP) r.runs.shift() }
  })
  ws.on('error', () => {})
  ws.on('close', () => { clearInterval(tick); r.c.delete(ws); all({ t: 'bye', id }); all({ t: 'n', n: r.c.size }); if (!r.c.size && rooms.size > 8) rooms.delete(k) })
})
console.log('ERG relay on', wss.options.port)
