// Пакет правил на сервері: віддати найновіший, прийняти новий лише від власника.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fakeServer } from './fake.js';

const keys = () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  return { privateKey, pub: Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('base64') };
};
const pack = (id, extra = {}) => JSON.stringify({ v: 1, id, positions: { udo_head: { title: 'Начальник УДО' } }, ...extra });
const signed = (text, privateKey) => ({ pack: text, sig: crypto.sign(null, Buffer.from(text), privateKey).toString('base64') });
const TOKEN = 'r'.repeat(40);

test('GET /rules: 204, поки пакета немає; потім найновіший', async (t) => {
  const s = fakeServer(t);
  const empty = await s.call('GET', '/rules').catch(() => null);
  assert.equal(empty, null, 'тіла немає: 204 без JSON');
  const { handle } = await import('../src/library.js');
  const r = await handle(new Request('http://library.test/rules'), s.env, s.review);
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('cache-control'), 'no-store');

  const { privateKey } = keys();
  const boss = await s.login(1, 'boss');
  const a = signed(pack('2026-12-09'), privateKey);
  const put = await s.post('/rules', a, boss);
  assert.equal(put.status, 200, put.body.error);
  assert.equal(put.body.id, '2026-12-09');
  const got = await s.get('/rules');
  assert.deepEqual([got.body.pack, got.body.sig, got.body.id], [a.pack, a.sig, '2026-12-09']);

  const b = signed(pack('2026-12-09.2'), privateKey);
  assert.equal((await s.post('/rules', b, boss)).status, 200);
  assert.equal((await s.get('/rules')).body.id, '2026-12-09.2');
  // Той самий чи старіший id — ні: застосунки його однаково не візьмуть
  assert.equal((await s.post('/rules', b, boss)).status, 409);
  assert.match((await s.post('/rules', signed(pack('2026-12-01'), privateKey), boss)).body.error, /новіший за 2026-12-09\.2/);
  assert.equal((await s.get('/rules')).body.id, '2026-12-09.2');
});

test('POST /rules: лише власник, перевірка вигляду й підпису', async (t) => {
  const { privateKey, pub } = keys();
  const s = fakeServer(t);
  const ann = await s.login(2, 'ann');
  const boss = await s.login(1, 'boss');
  const ok = signed(pack('2026-12-09'), privateKey);
  assert.equal((await s.post('/rules', ok)).status, 401);
  assert.equal((await s.post('/rules', ok, ann)).status, 403);
  assert.equal((await s.post('/rules', ok, TOKEN)).status, 401, 'RULES_TOKEN не задано');
  for (const body of [{ pack: ok.pack }, { pack: ok.pack, sig: 'abc' }, { pack: 5, sig: ok.sig }, signed('{зле', privateKey), signed(pack('9.12.2026'), privateKey), signed(JSON.stringify({ v: 2, id: '2026-12-09' }), privateKey)]) {
    assert.equal((await s.post('/rules', body, boss)).status, 400, JSON.stringify(body).slice(0, 80));
  }
  const big = await s.call('POST', '/rules', { raw: JSON.stringify({ pack: 'а'.repeat(460000), sig: ok.sig }), key: boss });
  assert.equal(big.status, 413);
  // Пакет більший за зразок (60 000) приймається
  const long = signed(pack('2026-12-08', { notes: 'н'.repeat(100), types: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`t${i}`, { law: 'з'.repeat(200) }])) }), privateKey);
  assert.ok(long.pack.length > 60000);
  assert.equal((await s.post('/rules', long, boss)).status, 200);

  // З відкритим ключем на сервері: чужий підпис не приймається
  s.env.RULES_PUBLIC_KEY = pub;
  const foreign = signed(pack('2026-12-10'), keys().privateKey);
  assert.match((await s.post('/rules', foreign, boss)).body.error, /RULES_PUBLIC_KEY/);
  assert.equal((await s.post('/rules', { ...ok, pack: pack('2026-12-10') }, boss)).status, 400, 'змінений текст');
  assert.equal((await s.post('/rules', ok, boss)).status, 200);
  assert.equal((await s.get('/rules')).body.id, '2026-12-09');
});

test('POST /rules із секретом RULES_TOKEN: для інструмента власника', async (t) => {
  const { privateKey } = keys();
  const s = fakeServer(t, { env: { RULES_TOKEN: TOKEN } });
  const ok = signed(pack('2026-12-09'), privateKey);
  assert.equal((await s.post('/rules', ok, 'x'.repeat(40))).status, 401);
  assert.equal((await s.post('/rules', ok, TOKEN)).status, 200);
  // Секрет не відкриває решту власницьких дій
  assert.equal((await s.get('/desk', TOKEN)).status, 401);
  const boss = await s.login(1, 'boss');
  assert.equal((await s.post('/rules', signed(pack('2026-12-10'), privateKey), boss)).status, 200, 'і вхід через Discord працює');
});

test('схема: таблиця правил створюється повторно без помилок', async () => {
  const fs = await import('node:fs');
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const sql = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
  db.exec(sql);
  db.exec(sql);
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE name = 'rules'").all().map((x) => x.name), ['rules']);
});
