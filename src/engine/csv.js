// Таблиці для Excel: UTF-8 з BOM, роздільник «;» (так Excel відкриває файл з українськими налаштуваннями одразу по стовпцях)

/** Клітинка: формула з таблиці не виконується (апостроф спереду), лапки й переноси — в лапках. */
const cell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (head, rows) => `﻿${[head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;

module.exports = { toCsv, cell };
