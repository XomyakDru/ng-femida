// Оновлення з випусків GitHub: завантажується у фоні, ставиться кнопкою «Оновити» або після закриття застосунку.
const { autoUpdater } = require('electron-updater');

const PERIOD = 3 * 60 * 60 * 1000;

/** ready(version) — нову версію завантажено й перевірено. */
function createUpdater({ ready }) {
  autoUpdater.logger = null;
  // Бібліотека додає до запиту постійний номер користувача. Він не потрібен, тому для всіх однаковий
  autoUpdater.requestHeaders = { 'x-user-staging-id': '0' };
  // Без інтернету застосунок працює далі й перевірить пізніше
  autoUpdater.on('error', () => {});
  autoUpdater.on('update-downloaded', ({ version }) => ready(version));
  const check = () => autoUpdater.checkForUpdates().then((r) => r?.downloadPromise).catch(() => {});
  check();
  setInterval(check, PERIOD);
  return { install: () => autoUpdater.quitAndInstall(true, true) };
}

module.exports = { createUpdater };
