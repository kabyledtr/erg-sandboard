// Every sound is a real recording (public/sounds, all CC0, credits beside them). There is no music.
// Long takes loop as beds that follow the ride; short ones come in several versions, never the same twice.
const R = Math.random, BASE = import.meta.env.BASE_URL + 'sounds/'
const BEDS = ['glide', 'glide2', 'carve', 'wind', 'storm', 'flap', 'bazaar', 'bells']
const SETS = { jump: 5, scuff: 3, spray: 5, land: 4, roll: 4, hit: 3, wood: 3, cloth: 4, oof: 2, wings: 2, camel: 3, beast: 0, thunder: 1 }
const FILES = [...BEDS, ...Object.entries(SETS).flatMap(([k, n]) => (n ? Array.from({ length: n }, (_, i) => k + (i + 1)) : [k]))]
const LEVEL = 0.27 // how loud the whole game is
export class Sound {
  constructor() { this.muted = new URLSearchParams(location.search).has('mute') || localStorage.getItem('erg-mute') === '1'; this.b = {}; this.last = {}; this.k = 0; this.air = 0; this.edge = 0; this.wait = {}; this.near = new Map() }
  toggle() { this.muted = !this.muted; localStorage.setItem('erg-mute', this.muted ? '1' : '0'); if (this.c) this.master.gain.setTargetAtTime(this.muted ? 0 : LEVEL, this.c.currentTime, 0.05); return this.muted }
  // Fetched while the title is up, so the first run already has its sounds
  load() { return (this.files ||= Promise.all(FILES.map((n) => fetch(BASE + n + '.mp3').then((r) => (r.ok ? r.arrayBuffer() : null)).then((a) => [n, a]).catch(() => [n, null])))) }
  start() { if (this.c) { this.c.resume(); return } this.build(new AudioContext()) }
  async build(c) {
    this.c = c; const sr = c.sampleRate, node = (type, f) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; return n }
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : LEVEL
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 6; lim.attack.value = 0.004; lim.release.value = 0.2
    this.veil = node('lowpass', 20000); this.master.connect(this.veil).connect(lim).connect(c.destination)
    this.dry = c.createGain(); this.dry.connect(this.master)
    // Open desert: a long, dark, faint tail
    const ir = c.createBuffer(2, sr * 3, sr); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; lp += ((R() * 2 - 1) - lp) * (0.08 + 0.4 * Math.exp(-t * 3)); d[i] = lp * Math.exp(-t * 2.2) * Math.min(1, t * 40) } }
    this.rev = c.createConvolver(); this.rev.buffer = ir; this.wet = c.createGain(); this.wet.gain.value = 0.4; this.rev.connect(this.wet).connect(this.master)
    for (const [n, a] of await this.load()) if (a) try { this.b[n] = await c.decodeAudioData(a.slice(0)) } catch { /* a missing sound is only silence */ }
    for (const n of BEDS) if (this.b[n]) this.b[n] = this.seamless(this.b[n], n === 'carve' ? 0.7 : 1.2)
    for (const n in this.b) if (!BEDS.includes(n)) { const d = this.b[n].getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < 0.03) i++; this.b[n].on = Math.max(0, i / sr - 0.004) } // no silence before a hit
    this.bed = Object.fromEntries([['wind', 'wind', 1200], ['gust', 'wind', 2600], ['storm', 'storm', 1200], ['sand', 'glide', 2600], ['sand2', 'glide2', 2600], ['carve', 'carve', 2600], ['carve2', 'carve', 1800], ['deck', 'glide2', 700], ['flap', 'flap', 2600], ['bazaar', 'bazaar', 3500], ['bells', 'bells', 4000]].map(([k, n, f]) => [k, this.loop(this.b[n], node('lowpass', f))]))
    this.ready = true
  }
  // The end of the take melts into its beginning
  seamless(b, sec) {
    const sr = b.sampleRate, cut = Math.floor(sr * 0.06), n = Math.floor(sr * sec), L = b.length - cut * 2 - n, o = this.c.createBuffer(b.numberOfChannels, L, sr)
    for (let ch = 0; ch < b.numberOfChannels; ch++) { const s = b.getChannelData(ch), d = o.getChannelData(ch); for (let i = 0; i < L; i++) { d[i] = s[cut + i]; if (i < n) { const k = i / n; d[i] = d[i] * Math.sqrt(k) + s[cut + L + i] * Math.sqrt(1 - k) } } }
    return o
  }
  loop(b, f) { const c = this.c, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); g.gain.value = 0; if (b) { s.buffer = b; s.loop = true; s.connect(f).connect(g).connect(p).connect(this.dry); s.start(0, R() * b.duration) } return { rate: s.playbackRate, f: f.frequency, g: g.gain, pan: p.pan } }
  pick(k) { const n = SETS[k]; if (!n) return this.b[k]; let i = 1 + Math.floor(R() * n); if (n > 1 && i === this.last[k]) i = (i % n) + 1; this.last[k] = i; return this.b[k + i] }
  play(k, { v = 1, rate = 1, t = 0, send = 0.06, pan = 0, cut = 0, vary = 0.08, n = 0 } = {}) {
    if (!this.ready || this.k > 0.5) return; const b = n ? this.b[k + n] : this.pick(k); if (!b) return
    const c = this.c, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = b; s.playbackRate.value = rate * (1 + (R() * 2 - 1) * vary); g.gain.value = v * (0.88 + R() * 0.24); p.pan.value = Math.max(-1, Math.min(1, pan)); let o = s
    if (cut) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; o = s.connect(f) }
    o.connect(g).connect(p).connect(this.dry); if (send) { const w = c.createGain(); w.gain.value = send; p.connect(w).connect(this.rev) } s.start(c.currentTime + t, b.on || 0)
  }
  set(p, v, k = 0.08) { p.setTargetAtTime(v, this.c.currentTime, k) }
  // 0 playing, 1 paused: everything sinks behind a curtain
  hush(k) { if (!this.c) return; this.k = k; this.set(this.veil.frequency, 20000 * Math.pow(0.02, k), 0.05); if (this.ready) this.set(this.dry.gain, 1 - 0.75 * k, 0.08) }
  every(k, sec, dt) { this.wait[k] = (this.wait[k] ?? sec * R()) - dt; if (this.wait[k] > 0) return false; this.wait[k] = sec * (0.6 + R() * 0.8); return true }
  update({ dt, speed, ground, slide, lean, gap, slow, weather, rail, ramp, hunt, town, others, down }) {
    if (!this.ready || this.k > 0) return
    const B = this.bed, on = ground || rail, s = Math.min(speed / 32, 1.2), near = Math.max(0, 1 - gap / 130), was = this.edge, e = ground && !ramp ? Math.min(slide / 8, 1) : 0, q = (0.94 + 0.06 * slow)
    this.air += ((on || down ? 0 : 1) - this.air) * 0.12; this.edge += (e - this.edge) * Math.min(1, dt * 7); const a = this.air, pan = -Math.sign(lean) * Math.min(Math.abs(lean), 1) * 0.3
    // Air in the ears: it drops when you leave the sand, and the jacket takes over
    this.set(B.wind.g, 0.10 + s * s * 0.5 * (1 - 0.45 * a), 0.15); this.set(B.wind.f, 500 + s * 1700, 0.15); this.set(B.wind.rate, (0.85 + s * 0.25) * q, 0.2)
    this.set(B.gust.g, weather * 0.55, 0.4); this.set(B.flap.g, s * s * 0.28 + a * (0.16 + s * 0.5), 0.1); this.set(B.flap.rate, 0.85 + s * 0.45, 0.2)
    // The board on sand: two takes that trade places with speed, then the edge
    const g = ground && !ramp ? 1 : 0
    this.set(B.sand.g, g * (0.10 + 0.42 * Math.min(s * 1.6, 1) * (1 - s * 0.35)), 0.07); this.set(B.sand.rate, (0.8 + s * 0.3) * q); this.set(B.sand.f, 1300 + s * 2200, 0.1)
    this.set(B.sand2.g, g * s * 0.5, 0.07); this.set(B.sand2.rate, (0.75 + s * 0.35) * q)
    this.set(B.carve.g, this.edge * this.edge * 0.6, 0.06); this.set(B.carve.f, 900 + this.edge * 2300, 0.1); this.set(B.carve.rate, 0.85 + s * 0.2); this.set(B.carve.pan, pan, 0.15)
    this.set(B.carve2.g, this.edge * 0.4, 0.1); this.set(B.carve2.rate, 0.66 + s * 0.12)
    if (e > 0.5 && this.edge > 0.32 && was <= 0.32) this.play('spray', { v: 0.28 + s * 0.35, rate: 0.92, pan, cut: 3800 })
    // Planks and rails: hollow, with a knock at each joint
    this.set(B.deck.g, rail || (ramp && ground) ? 1.1 : 0, 0.03); this.set(B.deck.rate, 0.6 + s * 0.3)
    if ((rail || (ramp && ground)) && (this.joint = (this.joint || 0) + speed * dt) > 2.4) { this.joint = 0; this.play('wood', { v: 0.16 + s * 0.12, rate: 0.75, cut: 1400 }) }
    // The place around you
    this.set(B.storm.g, near * near * 1.5 + weather * 0.35, 0.4); this.set(B.storm.f, 260 + near * 1100, 0.3); this.set(B.storm.rate, 0.8 - near * 0.15, 0.3)
    this.set(B.bazaar.g, town * town * 0.6, 0.4); this.set(B.bells.g, town * 0.16, 0.5); this.set(B.bells.pan, Math.sin(this.c.currentTime * 0.1) * 0.6, 0.5)
    if (town > 0.25 && this.every('camel', 7, dt)) this.play('camel', { v: 0.10 + town * 0.22, send: 0.25, pan: R() * 1.6 - 0.8, cut: 2600 })
    if (hunt && this.every('growl', 5, dt)) this.play('beast', { v: 0.45, rate: 0.42, send: 0.5, cut: 700, pan: R() - 0.5 })
    // Somebody carves past you
    for (const o of others || []) { const was = this.near.get(o.id), side = o.d > 0; if (was !== undefined && was !== side && Math.abs(o.x) < 14) this.play('spray', { v: 0.42 / (1 + Math.abs(o.x) * 0.16), pan: o.x / 6, cut: 2600, rate: 1.05 }); this.near.set(o.id, side) }
    if (this.near.size > 60) this.near.clear()
  }
  // Leaving the sand: a scuff of the tail and the jacket, nothing else
  jump(k, planks) { const q = Math.min(k / 7, 1); this.play('cloth', { v: 0.35 + q * 0.2 }); this.play('jump', { v: 0.22 + q * 0.2, rate: 0.85, cut: 2400 }); if (planks) this.play('wood', { v: 0.45, rate: 0.7, cut: 1800 }); else this.play('scuff', { v: 0.18 + q * 0.3, rate: 0.85, cut: 2600 }) }
  land(k, planks) {
    const q = Math.min(k / 13, 1); if (q < 0.06) return
    if (planks) this.play('wood', { v: 0.35 + q * 0.6, rate: 0.62, cut: 2000 })
    this.play('land', { v: 0.2 + q * 0.8, rate: 0.95 - q * 0.22, cut: 1600 + q * 2200 }); if (q > 0.2) this.play('spray', { v: q * 0.7, rate: 0.85, cut: 3000, t: 0.03 }); if (q > 0.4) this.play('cloth', { v: 0.35, t: 0.05 }); if (q > 0.75) this.play('oof', { v: 0.16, rate: 0.95, t: 0.06, cut: 2200 })
  }
  wood(k) { this.play('wood', { v: 0.3 + k * 0.08, rate: 0.75, cut: 2400 }) }
  // Body against stone or wall: weight first, then cloth, then the breath knocked out
  knock(k) { const q = Math.min(k / 18, 1); this.play('hit', { v: 0.35 + q * 0.6, rate: 0.85, cut: 1800 + q * 1500 }); this.play('land', { v: 0.3 + q * 0.5, rate: 0.8, cut: 1800 }); this.play('cloth', { v: 0.4, t: 0.03 }); if (k > 8) this.play('oof', { v: 0.34, t: 0.09, cut: 3000, vary: 0.05 }) }
  // Rolling in the sand, once for each time the body touches down
  tumble(k) { const q = Math.min(k / 11, 1); this.play('roll', { v: 0.3 + q * 0.55, rate: 0.88, cut: 2800 }); if (q > 0.35) this.play('land', { v: q * 0.6, rate: 0.85, cut: 1700 }); if (R() < 0.6) this.play('cloth', { v: 0.32 }) }
  whoosh() { this.play('cloth', { v: 0.4 }) }
  flutter() { this.play('wings', { v: 0.5, send: 0.15, pan: R() - 0.5, cut: 5000 }) }
  // The animals are camels and a groan, slowed until they are enormous
  call() { this.play('camel', { n: 2, v: 0.5, rate: 0.27, send: 1, cut: 1100, vary: 0.05 }); this.play('beast', { v: 0.3, rate: 0.4, send: 0.9, cut: 500, t: 0.4 }) }
  roar() { this.play('beast', { v: 1, rate: 0.55, send: 0.5, cut: 2600 }); this.play('camel', { n: 2, v: 0.4, rate: 0.42, send: 0.5, cut: 1600 }); this.play('land', { v: 0.9, rate: 0.45, cut: 900 }) }
  snap() { this.play('land', { v: 1, rate: 0.5, send: 0.35, cut: 1500 }); this.play('hit', { v: 0.6, rate: 0.55, send: 0.3, cut: 1800 }); this.play('spray', { v: 0.7, rate: 0.7, cut: 2600 }) }
  thunder(far) { this.play('thunder', { t: far, v: 0.8 - far * 0.2, rate: 0.85, send: 0.35, pan: R() - 0.5, cut: 2200 }) }
}
