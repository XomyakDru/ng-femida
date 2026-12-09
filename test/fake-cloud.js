// Сервер бібліотеки для перевірок: справжній код із server/, база в пам’яті замість D1, вигадані Discord і Claude.
/** review(зразок) → { verdict, reason }. Ключ доступу Discord «token-<id>-name» означає людину з цим id. */
async function fakeCloud(review) {
  const { handle, tidy } = await import('../server/src/library.js');
  const { d1 } = await import('../server/test/fake.js');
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
