// Компілятор шейдерів WebGPU (25 МБ) застосунку не потрібен
const fs = require('fs');
const path = require('path');

module.exports = async ({ appOutDir }) => {
  for (const f of ['dxcompiler.dll', 'dxil.dll']) fs.rmSync(path.join(appOutDir, f), { force: true });
};
