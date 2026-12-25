// Куди публікувати: вебхуки Discord (надсилає застосунок) і сторінки, які людина відкриває у своєму акаунті.
const { must, clean, now } = require('./util');
const { channelsOf } = require('./channels');

const KINDS = ['webhook', 'discord', 'forum'];
const WEBHOOK = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d{15,22})\/([\w-]{20,120})(?:\?thread_id=(\d{15,22}))?$/;
const CHANNEL = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/channels\/(\d{15,22})\/(\d{15,22})(?:\/\d{15,22})?\/?$/;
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
    return this.store.list('targets').filter((t) => t.side === side).map(({ secret, threads, ...t }) => ({ ...t, ready: t.kind !== 'webhook' || Boolean(secret) }));
  }

  /**
   * channel — канал підрозділу (channels.js), який це місце дублює; auto — документи йдуть сюди самі одразу після підписання;
   * forum (чи форум це) і threads (гілка людини) дізнається mirror.js з відповідей Discord.
   */
  save({ id, kind, name, url, text, thread, types, on, author, avatar, channel, auto }) {
    must(KINDS.includes(kind), 'Оберіть, куди публікувати.');
    const old = id ? this.get(id) : null;
    const title = clean(name, 80);
    must(title, 'Впишіть назву — так ви впізнаєте це місце у списку.');
    const raw = clean(url, 500);
    const row = { kind, name: title, url: '', text: clean(text, 4000), thread: clean(thread, 100), types: Array.isArray(types) ? types.map((x) => clean(x, 40)).filter(Boolean) : [], on: Boolean(on), secret: null, author: '', avatar: '', auto: false, channel: '', forum: old?.forum ?? null, threads: old?.threads ?? {} };
    if (kind === 'webhook') {
      row.author = clean(author, 80);
      row.avatar = clean(avatar, 500);
      row.auto = auto === true;
      row.channel = channelsOf(this.store.data.settings.side).some((c) => c.key === channel) ? channel : '';
      must(!row.avatar || PAGE.test(row.avatar), 'Аватар: потрібне посилання на зображення, що починається з https://');
      // Порожнє поле під час зміни — адреса лишається та сама
      if (!raw && old?.kind === 'webhook' && old.secret) row.secret = old.secret;
      else {
        const hook = webhookUrl(raw);
        must(hook, 'Впишіть адресу вебхука або увійдіть через Discord. Адреса починається з https://discord.com/api/webhooks/');
        row.secret = this.box.lock(hook);
        // Інший канал — інші гілки й повідомлення; та сама адреса ще раз нічого не змінює
        if (!old?.secret || webhookUrl(this.box.open(old.secret)) !== hook) { Object.assign(row, { forum: null, threads: {} }); if (old) this.unlink(old.id); }
      }
    } else {
      must(kind !== 'discord' || CHANNEL.test(raw), 'Потрібне посилання на канал Discord: правий клік на каналі → «Копіювати посилання».');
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

  /** Місце веде в інший канал: попередні повідомлення вже не його, тож документи й справи можна надіслати туди знову. */
  unlink(id) {
    for (const d of this.store.list('docs')) if (d.sent?.some((x) => x.target === id && x.msg)) d.sent = d.sent.map(({ msg, thread, ...x }) => (x.target === id ? x : { ...x, ...(msg ? { msg, thread } : {}) }));
    for (const f of this.store.list('folders')) if (f.sent?.[id]) delete f.sent[id];
  }

  /** Позначка в документі: де й коли опубліковано; at — повідомлення й гілка Discord, щоб згодом його оновити. */
  mark(doc, id, at = null) {
    doc.sent = [...(doc.sent ?? []).filter((x) => x.target !== id), { target: id, name: this.get(id).name, at: now(), ...(at?.id ? { msg: at.id, thread: at.thread } : {}) }];
    this.store.save();
  }
}

module.exports = { Targets, webhookUrl, discordApp };
