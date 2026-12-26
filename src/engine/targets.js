// Куди публікувати: вебхуки Discord (надсилає застосунок) і сторінки, які людина відкриває у своєму акаунті.
const { must, clean, now } = require('./util');
const { channelsOf } = require('./channels');

const KINDS = ['webhook', 'discord', 'forum'];
const WEBHOOK = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d{15,22})\/([\w-]{20,120})(?:\?thread_id=(\d{15,22}))?$/;
const CHANNEL = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/channels\/(\d{15,22})\/(\d{15,22})(?:\/\d{15,22})?\/?$/;
const isChannel = (url) => CHANNEL.test(String(url ?? '').trim());
const LINK = 'Потрібне посилання на канал Discord: правий клік на каналі або гілці → «Копіювати посилання».';
const PAGE = /^https:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/;

/** Адреса вебхука в одному вигляді або null. */
const webhookUrl = (raw) => {
  const m = String(raw ?? '').trim().match(WEBHOOK);
  return m ? `https://discord.com/api/webhooks/${m[1]}/${m[2]}${m[3] ? `?thread_id=${m[3]}` : ''}` : null;
};
/** Канал одразу в програмі Discord, а не у браузері. */
const discordApp = (url) => { const m = String(url).match(CHANNEL); return m ? `discord://-/channels/${m[1]}/${m[2]}` : null; };

class Targets {
  /** box — { lock, open }: шифрування адреси вебхука ключем облікового запису Windows. */
  constructor(store, box) {
    this.store = store;
    this.box = box;
  }

  get(id) {
    const t = this.store.get('targets', id);
    must(t, 'Місце публікації не знайдено.');
    return t;
  }

  /** Для інтерфейсу: адреса вебхука назовні не виходить. */
  list() {
    const { side } = this.store.data.settings;
    return this.store.list('targets').filter((t) => t.side === side).map(({ secret, ...t }) => ({ ...t, ready: t.kind !== 'webhook' || Boolean(secret) }));
  }

  save({ id, kind, name, url, text, thread, types, on, author, avatar }) {
    must(KINDS.includes(kind), 'Оберіть, куди публікувати.');
    const old = id ? this.get(id) : null;
    const title = clean(name, 80);
    must(title, 'Впишіть назву — так ви впізнаєте це місце у списку.');
    const raw = clean(url, 500);
    const row = { kind, name: title, url: '', text: clean(text, 4000), thread: clean(thread, 100), types: Array.isArray(types) ? types.map((x) => clean(x, 40)).filter(Boolean) : [], on: Boolean(on), secret: null, author: '', avatar: '', channel: '' };
    if (kind === 'webhook') {
      row.author = clean(author, 80);
      row.avatar = clean(avatar, 500);
      must(!row.avatar || PAGE.test(row.avatar), 'Аватар: потрібне посилання на зображення, що починається з https://');
      // Порожнє поле під час зміни — адреса лишається та сама
      if (!raw && old?.kind === 'webhook' && old.secret) row.secret = old.secret;
      else {
        const hook = webhookUrl(raw);
        must(hook, 'Впишіть адресу вебхука або увійдіть через Discord. Адреса починається з https://discord.com/api/webhooks/');
        row.secret = this.box.lock(hook);
      }
    } else {
      must(kind !== 'discord' || isChannel(raw), LINK);
      must(PAGE.test(raw), 'Потрібна адреса сторінки, що починається з https://');
      row.url = raw;
    }
    const t = old ? Object.assign(old, row) : this.store.insert('targets', { side: this.store.data.settings.side, ...row });
    this.store.save();
    return { id: t.id };
  }

  webhook(id) {
    const t = this.get(id);
    const url = t.kind === 'webhook' && t.secret ? webhookUrl(this.box.open(t.secret)) : null;
    must(url, `«${t.name}»: впишіть адресу вебхука ще раз — на цьому комп’ютері її немає.`);
    return url;
  }

  // ---------- канали відділу ----------
  /** Місце, куди веде канал відділу (channels.js): канал у Discord фракції, який людина й так відкриває. */
  linkOf(side, channel) { return this.store.list('targets').find((t) => t.side === side && t.channel === channel && t.kind === 'discord') ?? null; }
  /** links: { ключ каналу: посилання або '' }. Прав на сервері не треба: це лише адреса, за якою відкривається канал. */
  saveLinks(links) {
    const { side } = this.store.data.settings;
    const list = channelsOf(side).filter((c) => typeof links?.[c.key] === 'string').map((c) => [c, links[c.key].trim()]);
    for (const [c, url] of list) must(!url || isChannel(url), `# ${c.name}: ${LINK[0].toLowerCase()}${LINK.slice(1)}`);
    for (const [c, url] of list) {
      const old = this.linkOf(side, c.key);
      if (!url) { if (old) this.store.remove('targets', old.id); } else if (old) old.url = url;
      else this.store.insert('targets', { side, kind: 'discord', name: `# ${c.name}`, url, text: '', thread: '', types: [], on: false, secret: null, author: '', avatar: '', channel: c.key });
    }
    this.store.save();
  }

  /** Позначка в документі: де й коли опубліковано. */
  mark(doc, id) {
    doc.sent = [...(doc.sent ?? []).filter((x) => x.target !== id), { target: id, name: this.get(id).name, at: now() }];
    this.store.save();
  }
}

module.exports = { Targets, webhookUrl, discordApp, isChannel, LINK };
