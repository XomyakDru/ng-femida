// Оновлення з випусків GitHub: завантажується у фоні, ставиться кнопкою «Оновити» або після закриття застосунку.
// Установник має підпис власника (файл .sig поруч у випуску): без справжнього підпису оновлення не ставиться.
const { autoUpdater } = require('electron-updater');
const { session } = require('electron');
const fs = require('fs');
const { verify } = require('./verify');
const { publish } = require('../package.json').build;

const PERIOD = 3 * 60 * 60 * 1000;
const RELEASES = `https://github.com/${publish.owner}/${publish.repo}/releases/download`;

/** ready(version) — нову версію завантажено й перевірено. */
function createUpdater({ ready }) {
  autoUpdater.logger = null;
  // Бібліотека додає до запиту постійний номер користувача. Він не потрібен, тому для всіх однаковий
  autoUpdater.requestHeaders = { 'x-user-staging-id': '0' };
  // Те, що оголосив випуск: версія й назва установника — за ними шукається підпис
  let offered = null;
  autoUpdater.on('update-available', (info) => { offered = info; });
  // Замість перевірки сертифіката Windows (у нас його немає) — власний підпис. Повертає null, якщо все гаразд
  autoUpdater.verifySignature = async (file) => {
    const name = offered?.files?.find((f) => /\.exe$/i.test(f.url))?.url ?? offered?.path;
    if (!offered?.version || !name || /[/\\]/.test(name)) return 'невідомий установник';
    try {
      const r = await session.fromPartition('send').fetch(`${RELEASES}/v${encodeURIComponent(offered.version)}/${encodeURIComponent(name)}.sig`, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
      if (r.status !== 200) return 'у випуску немає підпису';
      const sig = await r.text();
      if (sig.length > 4096) return 'підпис пошкоджено';
      return verify(await fs.promises.readFile(file), sig) ? null : 'підпис не збігається';
    } catch {
      return 'не вдалося перевірити підпис';
    }
  };
  // Без інтернету застосунок працює далі й перевірить пізніше
  autoUpdater.on('error', () => {});
  autoUpdater.on('update-downloaded', ({ version }) => ready(version));
  const check = () => autoUpdater.checkForUpdates().then((r) => r?.downloadPromise).catch(() => {});
  check();
  setInterval(check, PERIOD);
  return { install: () => autoUpdater.quitAndInstall(true, true) };
}

module.exports = { createUpdater };
