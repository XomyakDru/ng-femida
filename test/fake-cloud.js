// Сервер бібліотеки для перевірок: справжній код із server/, база в пам’яті замість D1, вигадані Discord і Claude.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(__dirname, '..', 'server', 'schema.sql'), 'utf8'));
  const query = (sql, args = []) => {
    // Як у D1: ?1 можна повторювати, «?» іде по порядку
    const q = db.prepare(sql);
    const named = /\?\d/.test(sql) ? [Object.fromEntries(args.map((v, i) => [`?${i + 1}`, v]))] : args;
    return {
      bind: (...xs) => query(sql, xs),
      all: async () => ({ results: q.all(...named).map((x) => ({ ...x })) }),
      first: async () => { const x = q.get(...named); return x ? { ...x } : null; },
      run: async () => ({ meta: { changes: Number(q.run(...named).changes) } }),
    };
  };
  return { prepare: (sql) => query(sql), batch: async (list) => { const out = []; for (const q of list) out.push(await q.run()); return out; } };
}

/** review(зразок) → { verdict, reason }. Ключ доступу Discord «token-<id>-name» означає людину з цим id. */
async function fakeCloud(review) {
  const { handle, tidy } = await import('../server/src/library.js');
  const env = { DB: d1(), SESSION_KEY: 'test', OWNER_ID: '1', DISCORD_CLIENT_ID: '9', DISCORD_API: 'http://discord.test' };
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith(env.DISCORD_API)) return real(url, init);
    const m = init.headers.Authorization.match(/^Bearer token-(\d+)-(\w+)$/);
    return m ? Response.json({ application: { id: m[1] === '666' ? 'чужий' : '9' }, user: { id: m[1], username: m[2] } }) : new Response('{}', { status: 401 });
  };
  return { env, handle: (req) => handle(req, env, review), tidy: () => tidy(env, review), stop: () => { globalThis.fetch = real; } };
}

module.exports = { fakeCloud };
