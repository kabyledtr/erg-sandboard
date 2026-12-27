// Cuts the raw Freesound recordings into the small clips the game plays.
// Usage: node tools/sounds.mjs <folder of <freesound id>.mp3>   (needs ffmpeg; sources are listed in public/sounds/CREDITS.md)
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
const run = promisify(execFile), src = process.argv[2], out = new URL('../public/sounds/', import.meta.url).pathname.replaceAll('%20', ' ')
// name: [id, start, length, extra filters, stereo]
const LOOPS = {
  glide: [612663, 0.3, 11.4], glide2: [612664, 0.3, 9.4], carve: [667729, 104.1, 3.1], wind: [402710, 17.2, 22, 'highpass=f=70', 2], storm: [438877, 12, 26, '', 2],
  flap: [57280, 0.2, 19, 'highpass=f=90'], bazaar: [819223, 20, 34, 'highpass=f=120', 2], bells: [397349, 17.5, 23],
}
const SHOTS = {
  jump1: [495390, 0, 0.6, 'highpass=f=160,highpass=f=160'], jump2: [495390, 1.3, 0.7, 'highpass=f=160,highpass=f=160'], jump3: [495390, 2.65, 0.7, 'highpass=f=160,highpass=f=160'], jump4: [495390, 3.9, 0.7, 'highpass=f=160,highpass=f=160'], jump5: [495390, 4.95, 0.7, 'highpass=f=160,highpass=f=160'],
  scuff1: [667729, 52.66, 0.45], scuff2: [667729, 50.86, 0.5], scuff3: [630008, 0.15, 0.7],
  spray1: [667729, 17.86, 1.5], spray2: [667729, 34.0, 1.3], spray3: [667729, 269.0, 1.6], spray4: [667729, 274.3, 1.1], spray5: [667729, 88.2, 1.6],
  land1: [819656, 0.2, 1.4, 'lowpass=f=5000'], land2: [417994, 0.2, 1.1], land3: [210867, 0.66, 0.75], land4: [210867, 1.25, 1.1],
  roll1: [504627, 0.05, 0.85], roll2: [504627, 0.58, 0.95], roll3: [210867, 0.4, 2.2], roll4: [483236, 1.65, 1.5],
  hit1: [105287, 0, 0.9], hit2: [577455, 0.05, 0.6, 'lowpass=f=2200'], hit3: [417994, 0.25, 0.7],
  wood1: [803551, 0.6, 0.45], wood2: [569723, 0, 0.32], wood3: [577455, 0.62, 0.7],
  cloth1: [555307, 0, 0.8], cloth2: [555307, 1.6, 0.8], cloth3: [555307, 4.75, 0.45], cloth4: [555307, 17.5, 0.7],
  oof1: [464685, 0, 0.6], oof2: [464679, 0, 0.6],
  wings1: [709408, 9.3, 3, 'highpass=f=450,highpass=f=450'], wings2: [709408, 24.8, 4, 'highpass=f=450,highpass=f=450'],
  camel1: [693564, 0.8, 8.9], camel2: [693564, 14.3, 1.7], camel3: [693564, 23.4, 5.4, 'lowpass=f=5000'], beast: [435149, 0, 2.8],
  thunder1: [238743, 12, 7.5, 'highpass=f=30'],
}
async function cut(name, [id, at, len, fx = '', ch = 1], loop) {
  const chain = [`highpass=f=35`, fx, loop ? '' : `afade=t=in:d=0.006,afade=t=out:st=${(len * 0.72).toFixed(3)}:d=${(len * 0.28).toFixed(3)}`].filter(Boolean).join(','), input = ['-ss', at, '-t', len, '-i', join(src, id + '.mp3'), '-ac', ch]
  const { stderr } = await run('ffmpeg', ['-hide_banner', ...input, '-af', chain + ',volumedetect', '-f', 'null', '-'].map(String))
  const peak = +stderr.match(/max_volume: (\S+)/)[1], mean = +stderr.match(/mean_volume: (\S+)/)[1], gain = Math.min(loop ? -21 - mean : 40, -1.5 - peak)
  await run('ffmpeg', ['-v', 'error', '-y', ...input, '-af', `${chain},volume=${gain.toFixed(2)}dB`, '-map_metadata', -1, '-ar', 44100, '-b:a', ch === 2 ? '96k' : '72k', join(out, name + '.mp3')].map(String))
  console.log(name.padEnd(9), `mean ${mean} peak ${peak} gain ${gain.toFixed(1)}`)
}
const jobs = [...Object.entries(LOOPS).map(([n, a]) => () => cut(n, a, true)), ...Object.entries(SHOTS).map(([n, a]) => () => cut(n, a, false))]
await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) await jobs.shift()() }))
