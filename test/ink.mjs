// Чи намалював справжній рушій (WebView2, WebKit) емблему фракції на бланку: частка точок її кольору там, де вона має бути.
// node test/ink.mjs faction-1.png — знімок самоперевірки (1588×2246, див. selftest у src/core/main.js)
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const raw = readFileSync(process.argv[2]);
let [w, h, channels] = [0, 0, 0];
const idat = [];
for (let at = 8; at < raw.length;) {
  const size = raw.readUInt32BE(at);
  const kind = raw.toString('latin1', at + 4, at + 8);
  const data = raw.subarray(at + 8, at + 8 + size);
  if (kind === 'IHDR') { [w, h] = [data.readUInt32BE(0), data.readUInt32BE(4)]; channels = { 2: 3, 6: 4 }[data[9]]; if (data[8] !== 8 || !channels || data[12]) throw new Error('Такий PNG тут не читається'); }
  if (kind === 'IDAT') idat.push(data);
  at += size + 12;
}
const px = inflateSync(Buffer.concat(idat));
const row = w * channels;
const out = Buffer.alloc(row * h);
const near = (a, b, c) => { const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)]; return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
for (let y = 0; y < h; y += 1) {
  const filter = px[y * (row + 1)];
  for (let x = 0; x < row; x += 1) {
    const a = x >= channels ? out[y * row + x - channels] : 0;
    const b = y ? out[(y - 1) * row + x] : 0;
    const c = y && x >= channels ? out[(y - 1) * row + x - channels] : 0;
    out[y * row + x] = px[y * (row + 1) + 1 + x] + [0, a, b, (a + b) >> 1, near(a, b, c)][filter];
  }
}
/** Частка синіх точок у прямокутнику, %. */
const blue = (x0, y0, x1, y1) => {
  let n = 0;
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) { const i = y * row + x * channels; if (out[i + 2] - out[i] > 40) n += 1; }
  return Math.round((n * 100) / ((x1 - x0) * (y1 - y0)));
};
const arms = blue(156, 100, 326, 268);
const seal = blue(680, 1500, 910, 1960);
console.log(`::notice title=Бланк фракції::${w}×${h}, емблема ${arms} %, печатка ${seal} %`);
if (w !== 1588 || h !== 2246 || arms < 25 || arms > 90 || seal < 2) { console.log('::error::Емблеми або печатки фракції на бланку немає'); process.exit(1); }
