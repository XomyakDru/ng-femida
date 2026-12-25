// Discord без мережі: вебхуки звичайного каналу й форуму, повідомлення, гілки, зміна й видалення. Відповіді — як у справжнього API.
const FORUM = '111111111111111111';
const PLAIN = '222222222222222222';
const token = 'a'.repeat(68);

function fakeDiscord() {
  let next = 900000000000000000n;
  const id = () => String((next += 1n));
  const d = {
    forum: `https://discord.com/api/webhooks/${FORUM}/${token}`, plain: `https://discord.com/api/webhooks/${PLAIN}/${token}`,
    // Повідомлення: { id, thread, payload, files }; гілки: id → назва; log — що й у якому порядку просили
    messages: new Map(), threads: new Map(), log: [], offline: false, dead: false, slow: false, asleep: new Set(),
  };
  const answer = (status, body = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  const bad = (status, code, message = '') => answer(status, { code, message });
  d.request = async (url, init) => {
    if (d.offline) throw new Error('ERR_INTERNET_DISCONNECTED: немає мережі');
    if (d.slow) { const e = new Error('час'); e.name = 'TimeoutError'; throw e; }
    const u = new URL(url);
    const [, , , hook, , , message] = u.pathname.split('/');
    if (d.dead) return bad(404, 10015, 'Unknown Webhook');
    const form = init.body;
    const payload = form ? JSON.parse(form.get('payload_json')) : null;
    const files = form ? [...form.keys()].filter((k) => k.startsWith('files[')).map((k) => form.get(k).name) : [];
    const threadId = u.searchParams.get('thread_id') ?? '';
    d.log.push({ method: init.method, hook: hook === FORUM ? 'forum' : 'plain', threadId, payload, files });
    if (threadId && !d.threads.has(threadId)) return bad(404, 10003, 'Unknown Channel');
    if (init.method === 'POST') {
      if (hook === FORUM && !threadId && !payload.thread_name) return bad(400, 220001);
      if (hook === PLAIN && payload.thread_name) return bad(400, 220003);
      // Повідомлення в гілку повертає її з архіву
      d.asleep.delete(threadId);
      const msg = id();
      const thread = threadId || (hook === FORUM ? msg : '');
      if (hook === FORUM && !threadId) d.threads.set(thread, payload.thread_name);
      d.messages.set(msg, { id: msg, thread, payload, files });
      return answer(200, { id: msg, channel_id: thread || '333333333333333333' });
    }
    const m = d.messages.get(message);
    if (!m || m.thread !== threadId) return bad(404, 10008, 'Unknown Message');
    if (d.asleep.has(threadId)) return bad(400, 50083, 'Thread is archived');
    if (init.method === 'DELETE') { d.messages.delete(message); return answer(204); }
    Object.assign(m, { payload: { ...m.payload, ...payload }, files: payload.attachments ? files : m.files, edits: (m.edits ?? 0) + 1 });
    return answer(200, { id: message });
  };
  return d;
}

module.exports = { fakeDiscord };
