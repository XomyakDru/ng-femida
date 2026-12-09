#!/usr/bin/env node
// Пакет правил «Феміди NG»: ключ власника, підпис і завантаження на сервер бібліотеки. Без залежностей, лише Node 20+.
//
//   node server/tools/sign-rules.mjs --init [--key rules-key.pem]
//       Один раз: створює пару ключів Ed25519. Закритий ключ — у файл (тримайте поза git і не губіть),
//       відкритий друкується: вставте його в RULES_KEY у src/engine/rules.js перед випуском.
//   node server/tools/sign-rules.mjs pack.json [--key rules-key.pem] [--out pack.signed.json]
//       Перевіряє пакет тими самими правилами, що й застосунок, і підписує: { pack, sig }.
//   node server/tools/sign-rules.mjs pack.json --upload https://….workers.dev
//       Те саме й одразу на сервер (POST /rules); потрібна змінна середовища RULES_TOKEN — той самий секрет, що в wrangler.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rules = require('../../src/engine/rules.js');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const keyFile = path.resolve(opt('--key', 'rules-key.pem'));
const die = (text) => { console.error(text); process.exit(1); };
const rawPublic = (key) => Buffer.from(crypto.createPublicKey(key).export({ format: 'jwk' }).x, 'base64url').toString('base64');

if (args.includes('--init')) {
  if (fs.existsSync(keyFile)) die(`${keyFile} уже є. Новий ключ зробить недійсними всі застосунки з теперішнім RULES_KEY; якщо справді треба — видаліть файл сам.`);
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(keyFile, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' });
  console.log(`Закритий ключ: ${keyFile}\nНе додавайте його в git і збережіть копію в надійному місці.\n`);
  console.log('Відкритий ключ — вставте в RULES_KEY у src/engine/rules.js (і, за бажанням, у секрет RULES_PUBLIC_KEY сервера):');
  console.log(rawPublic(privateKey));
  process.exit(0);
}

const file = args.find((a, i) => !a.startsWith('--') && !['--key', '--out', '--upload'].includes(args[i - 1]));
if (!file) die('Вкажіть файл пакета: node server/tools/sign-rules.mjs pack.json  (або --init)');
if (!fs.existsSync(keyFile)) die(`Немає закритого ключа ${keyFile}. Спершу --init або --key шлях.`);

const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
let checked;
try {
  checked = rules.check(JSON.parse(text));
} catch (e) {
  die(`Пакет не прийме жоден застосунок: ${e.message}`);
}
for (const w of checked.warnings) console.warn(`Попередження: ${w}`);
if (text.length > rules.MAX_PACK) die(`Пакет довший за ${rules.MAX_PACK} знаків.`);

// Підписується рівно цей рядок: застосунок перевіряє його побайтно
const privateKey = crypto.createPrivateKey(fs.readFileSync(keyFile));
const signed = { pack: text, sig: rules.signPack(text, privateKey) };
const pub = rawPublic(privateKey);
if (!rules.open(signed, pub)) die('Підпис не перевірився. Ключ пошкоджено?');
if (rules.RULES_KEY && rules.RULES_KEY !== pub) console.warn('Попередження: цей ключ не збігається з RULES_KEY у src/engine/rules.js — застосунок такий пакет не прийме.');
if (!rules.RULES_KEY) console.warn('Попередження: RULES_KEY у src/engine/rules.js ще порожній — пакети вимкнено, поки не вийде версія з ключем.');

const out = opt('--out', file.replace(/(\.json)?$/i, '.signed.json'));
fs.writeFileSync(out, JSON.stringify(signed));
console.log(`Пакет ${checked.pack.id} підписано: ${out}`);

const url = opt('--upload');
if (url) {
  const token = process.env.RULES_TOKEN;
  if (!token) die('Для --upload задайте змінну середовища RULES_TOKEN.');
  const r = await fetch(`${url.replace(/\/+$/, '')}/rules`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(signed) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) die(`Сервер не прийняв пакет (${r.status}): ${body.error ?? ''}`);
  console.log(`На сервері: пакет ${body.id}. Застосунки візьмуть його протягом кількох годин або під час наступного запуску.`);
}
