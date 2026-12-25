// Надсилання в канал Discord: після натискання «Надіслати», у час, який призначила людина, або одразу після підписання —
// у канали, для яких вона ввімкнула автоматичне дублювання (mirror.js).
const { fail, UserError } = require('./engine/util');

const FILES = 10;
const BYTES = 8e6;
const TIMEOUT = 60000;
// Запит точно не дійшов до Discord — повторити безпечно
const OFFLINE = /ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE|CONNECTION_REFUSED|PROXY_CONNECTION_FAILED)/;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** Аркуші — порціями, які Discord приймає одним повідомленням. */
function batches(files) {
  const out = [[]];
  let size = 0;
  for (const f of files) {
    if (out.at(-1).length && (out.at(-1).length === FILES || size + f.data.length > BYTES)) { out.push([]); size = 0; }
    out.at(-1).push(f);
    size += f.data.length;
  }
  return out;
}

// Discord не приймає імен зі словами discord і clyde
const author = (name) => String(name ?? '').replace(/discord|clyde/gi, '').trim().slice(0, 80);

const REASON = {
  10015: 'вебхук видалено. Створіть новий і впишіть його адресу', 50027: 'адреса вебхука неправильна', 10003: 'канал або гілку видалено', 40005: 'файл завеликий для цього сервера',
  220001: 'це форум-канал: у місці публікації впишіть «Назву теми»', 220003: 'назва теми діє лише у форум-каналі: приберіть її', 10008: 'це повідомлення в каналі вже видалено',
  40067: 'форум вимагає тег для кожної теми. Вимкніть «Вимагати теги» в налаштуваннях каналу', 50083: 'гілку закрито. Відкрийте її в Discord', 160005: 'гілку закрито. Відкрийте її в Discord',
};
/** Повідомлення з файлами: payload_json і files[n] в одній формі. */
const form = (payload, files = []) => () => {
  const f = new FormData();
  f.set('payload_json', JSON.stringify(payload));
  files.forEach((x, id) => f.set(`files[${id}]`, new Blob([x.data], { type: 'image/png' }), x.name));
  return f;
};

function createSender(request) {
  async function call(url, init, tries = 3) {
    let r;
    try {
      r = await request(url, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT), ...init() });
    } catch (e) {
      const text = (e?.name === 'TimeoutError' ? 'Discord не відповів за хвилину. Перевірте в каналі, чи не з’явилося повідомлення, перш ніж надсилати ще раз.' : 'Немає зв’язку з Discord. Перевірте інтернет.');
      throw Object.assign(new UserError(text), { offline: OFFLINE.test(`${e?.message} ${e?.cause?.message}`), unsure: e?.name === 'TimeoutError' });
    }
    const body = await r.json().catch(() => ({}));
    if (r.ok) return body;
    if (r.status === 429 && tries > 1) { await wait(Math.min(20, Number(body.retry_after) || 2) * 1000 + 250); return call(url, init, tries - 1); }
    // code — причина для mirror.js: форум це чи ні, чи є ще гілка й повідомлення; busy — варто спробувати згодом
    throw Object.assign(new UserError(`Discord не прийняв: ${REASON[body.code] ?? (r.status === 429 ? 'забагато повідомлень, зачекайте хвилину' : r.status >= 500 ? 'збій на боці Discord, спробуйте пізніше' : body.message || `помилка ${r.status}`)}.`), { code: body.code ?? 0, busy: r.status === 429 || r.status >= 500 });
  }

  return {
    check: (url) => call(url.split('?')[0], () => ({ method: 'GET' })),

    /**
     * files: [{ name, data }]; thread — назва нової теми у форум-каналі, threadId — наявна гілка; embeds — картка документа.
     * Повертає { id, thread }: номер першого повідомлення й гілки, якщо воно в гілці.
     */
    async send(url, { text = '', embeds, name, avatar, thread, threadId, files = [] }) {
      if (text.length > 2000) fail(`Текст задовгий для Discord: ${text.length} знаків із 2000.`);
      const target = new URL(url);
      target.searchParams.set('wait', 'true');
      if (threadId) target.searchParams.set('thread_id', threadId);
      // Гілка — та, яку просять, або та, у яку веде сама адреса вебхука («?thread_id=…»)
      const inside = target.searchParams.get('thread_id') ?? '';
      const parts = batches(files);
      let first = null;
      for (const [i, part] of parts.entries()) {
        const payload = {
          content: i ? '' : text, embeds: i ? undefined : embeds, username: author(name) || undefined, avatar_url: avatar || undefined, thread_name: !i && thread ? thread : undefined,
          // Тег спрацьовує, лише якщо людина сама вписала його в текст; @everyone — ніколи
          allowed_mentions: { parse: ['users', 'roles'] },
          attachments: part.map((f, id) => ({ id, filename: f.name })),
        };
        let sent;
        try {
          sent = await call(target.href, () => ({ method: 'POST', body: form(payload, part)() }));
        } catch (e) {
          if (i) e.offline = false;
          if (i) e.message = `Надіслано частину аркушів (${i} з ${parts.length} повідомлень). ${e.message}`;
          throw e;
        }
        first ??= { id: String(sent.id ?? ''), thread: inside || (thread && sent.channel_id ? String(sent.channel_id) : '') };
        if (!i && thread && sent.channel_id) target.searchParams.set('thread_id', sent.channel_id);
      }
      return first;
    },

    /** Те саме повідомлення з новим вмістом: нові аркуші замінюють попередні (без files лишаються, які були). */
    async edit(url, id, { embeds, threadId, files }) {
      const target = new URL(`${url.split('?')[0]}/messages/${id}`);
      if (threadId) target.searchParams.set('thread_id', threadId);
      const part = files ? batches(files)[0] : [];
      const payload = { embeds, allowed_mentions: { parse: [] }, ...(files ? { attachments: part.map((f, n) => ({ id: n, filename: f.name })) } : {}) };
      await call(target.href, () => ({ method: 'PATCH', body: form(payload, part)() }));
    },
    async remove(url, id, threadId = '') {
      await call(`${url.split('?')[0]}/messages/${id}${threadId ? `?thread_id=${threadId}` : ''}`, () => ({ method: 'DELETE' }));
    },
  };
}

module.exports = { createSender, batches };
