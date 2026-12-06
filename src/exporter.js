// PNG і PDF: прихована сторінка sheet.html верстає той самий бланк, що й перегляд, — аркуш 794 px, знімок удвічі більший.
const { BrowserWindow } = require('electron');
const { fail } = require('./engine/util');

const W = 794;
const H = 1123;
const SCALE = 2;
const TIMEOUT = 30000;

const limited = (promise) => {
  let timer;
  const stop = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('бланк не сформувався вчасно, спробуйте ще раз')), TIMEOUT); });
  return Promise.race([promise, stop]).finally(() => clearTimeout(timer));
};

async function withSheet(doc, offscreen, work) {
  const win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: false, frame: false, webPreferences: { offscreen, sandbox: true, contextIsolation: true, backgroundThrottling: false } });
  try {
    return await limited((async () => {
      await win.loadURL('app://femida/sheet.html');
      const pages = await win.webContents.executeJavaScript(`draw(${JSON.stringify(doc)})`);
      if (!pages) fail('Не вдалося сформувати бланк.');
      return work(win.webContents, pages);
    })());
  } finally {
    win.destroy();
  }
}

/** Знімок кожного аркуша окремо. */
const toPng = (doc) => withSheet(doc, true, async (wc, pages) => {
  const out = [];
  wc.debugger.attach('1.3');
  for (let i = 0; i < pages; i += 1) {
    const r = await wc.executeJavaScript(`rect(${i})`);
    const shot = await wc.debugger.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: r.y, width: W, height: H, scale: SCALE } });
    out.push(Buffer.from(shot.data, 'base64'));
  }
  return out;
});

const toPdf = (doc) => withSheet(doc, false, (wc) => wc.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } }));

module.exports = { toPng, toPdf };
