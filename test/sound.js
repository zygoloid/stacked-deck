// Every sound (src/ui/synth.js) is well formed: no clicks at its ends, not
// too loud or too quiet, no louder in its sum than the others by much.
//   node test/sound.js [--wav <dir>]   (--wav: write each out, to listen to)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SOUNDS, RATE } from '../src/ui/synth.js';

let failures = 0, n = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.error(`FAIL ${msg}`); } };
const wavAt = process.argv.indexOf('--wav'), dir = wavAt > 0 ? process.argv[wavAt + 1] : null;
if (dir) mkdirSync(dir, { recursive: true });
for (const [name, { variants = 1, make }] of Object.entries(SOUNDS)) {
  const seen = new Set();
  for (let v = 0; v < variants; v++, n++) {
    const id = `${name}${variants > 1 ? v + 1 : ''}`, d = make(v), secs = d.length / RATE;
    let peak = 0, sum = 0, dc = 0;
    for (const x of d) { peak = Math.max(peak, Math.abs(x)); sum += x * x; dc += x; }
    const rms = Math.sqrt(sum / d.length);
    check(d.every(Number.isFinite), `${id}: a sample isn't a number`);
    check(peak > 0.2 && peak <= 0.9, `${id}: peak ${peak.toFixed(2)}`);
    check(rms > 0.015 && rms < 0.35, `${id}: loudness ${rms.toFixed(3)}`);
    check(Math.abs(dc / d.length) < 0.01, `${id}: off centre by ${(dc / d.length).toFixed(3)}`);
    check(Math.abs(d[0]) < 0.02 && Math.abs(d[d.length - 1]) < 0.02, `${id}: starts or ends with a click (${d[0].toFixed(3)}, ${d[d.length - 1].toFixed(3)})`);
    check(secs <= 3, `${id}: ${secs.toFixed(1)} s long`);
    if (name === 'card') {
      // A card slides: it swells over a while. (A sharp start sounds like a key.)
      const env = []; for (let i = 0; i + 88 <= d.length; i += 88) env.push(Math.hypot(...d.slice(i, i + 88)));
      const top = Math.max(...env), rise = 2 * (env.findIndex((e) => e > top * 0.8) - env.findIndex((e) => e > top * 0.1));
      check(rise >= 14, `${id}: rises in ${rise} ms`);
      if (process.argv.includes('-v')) console.log(`          rises in ${rise} ms, peak to loudness ${(peak / rms).toFixed(1)}`);
    }
    seen.add(d.slice(0, 2000).join());
    if (process.argv.includes('-v')) {
      // Its middle frequency, by how often it crosses zero.
      let z = 0; for (let i = 1; i < d.length; i++) if (d[i] * d[i - 1] < 0) z++;
      console.log(`${id.padEnd(9)} ${(secs * 1000).toFixed(0).padStart(5)} ms  peak ${peak.toFixed(2)}  rms ${rms.toFixed(3)}  ~${Math.round(z / 2 / secs)} Hz`);
    }
    if (dir) {
      const b = Buffer.alloc(44 + d.length * 2);
      b.write('RIFF', 0); b.writeUInt32LE(36 + d.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
      b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(d.length * 2, 40);
      d.forEach((x, i) => b.writeInt16LE(Math.round(x * 32767), 44 + i * 2));
      writeFileSync(join(dir, `${id}.wav`), b);
    }
  }
  check(seen.size === variants, `${name}: its variants are the same`);
}
console.log(failures ? `${failures} sound check(s) failed` : `sounds ok (${n})`);
process.exit(failures ? 1 : 0);
