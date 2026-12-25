// Дзеркало Discord: підписані документи й справи самі з’являються в каналах, які людина підключила до підрозділу, а їхні зміни
// (новий етап справи, анулювання, інший номер) — у тих самих повідомленнях. У форум-каналі справа чи людина має свою гілку.
// Черга живе в даних застосунку: без інтернету повідомлення чекають, а не губляться.
const { docCard, folderCard, toEmbed, authorOf } = require('./engine/card');
const { channelsOf, channelOf } = require('./engine/channels');
const { BY_KEY } = require('./engine/doctypes');
const { SIDES, FACTIONS } = require('./engine/positions');
const { must, now, clean } = require('./engine/util');
const crypto = require('crypto');

const KEEP = 7 * 864e5;
// Правки аркуша й справи йдуть одна за одною — одним оновленням, коли людина закінчила
const SETTLE = 4000;
// Вебхук видалено або адреса неправильна — решта черги цього каналу теж не пройде
const DEAD = [10015, 50027];
const EMBLEMS = 'https://raw.githubusercontent.com/XomyakDru/ng-femida/main/docs/emblems';
const GONE = 10008;
const NO_CHANNEL = 10003;
const NEEDS_THREAD = 220001;
const NOT_FORUM = 220003;

const threadName = (s) => clean(String(s).replace(/\s+/g, ' '), 100);
/** Ключ гілки людини: паспорт, а без нього — відбиток імені. */
const personKey = (p) => (p?.passport ? `p${p.passport}` : p?.name ? `n${crypto.createHash('sha1').update(p.name.toLowerCase()).digest('hex').slice(0, 16)}` : '');

class Mirror {
  /** sheets(view) — аркуші документа [Buffer]; notify, changed — як у Scheduler. */
  constructor(store, { targets, docs, sender, sheets, notify, changed }) {
    Object.assign(this, { store, targets, docs, sender, sheets, notify, changed, running: false, timer: null });
    for (const r of this.rows()) if (r.state === 'sending') Object.assign(r, { state: 'failed', error: 'Застосунок закрився під час надсилання. Перевірте канал, перш ніж надсилати ще раз.' });
  }

  rows() { return this.store.list('outbox'); }
  /** Ще не спробоване: вихід із застосунку його зачекає. Те, що чекає на інтернет, піде після наступного запуску. */
  busy() { return this.running || this.rows().some((r) => r.state === 'wait' && !r.tries); }
  avatar(side) { const f = SIDES[side]?.faction; return FACTIONS[f]?.organ ? `${EMBLEMS}/${f}.png` : ''; }

  // ---------- куди ----------
  live(side) { return this.store.list('targets').filter((t) => t.side === side && t.kind === 'webhook' && t.auto && t.secret); }
  aims(doc) {
    const slot = channelOf(doc, this.store);
    return this.live(doc.side).filter((t) => (t.channel ? t.channel === slot?.key : !slot) && (!t.types.length || t.types.includes(doc.type)));
  }
  /** Справа має картку лише у своєму каналі, і лише якщо це форум (forum: null — ще не відомо). */
  folderAims(row) {
    const slot = channelsOf(row.side).find((c) => c.folder === row.kind);
    return this.live(row.side).filter((t) => t.channel === slot?.key && t.forum !== false);
  }

  // ---------- черга ----------
  push(what, target, delay = 0) {
    const same = this.rows().find((r) => r.target === target && r.state === 'wait' && (what.doc ? r.doc === what.doc : r.folder === what.folder));
    if (same) Object.assign(same, { at: Math.max(same.at, now() + delay), tries: 0 });
    else this.store.insert('outbox', { ...what, target, at: now() + delay, born: now(), tries: 0, state: 'wait', error: '' });
    this.store.save();
    this.changed();
    setTimeout(() => this.run(), delay + 5);
  }
  /** Документ підписано (fresh) або змінено: повідомлення з’являється чи оновлюється. */
  doc(doc, { fresh = false } = {}) {
    for (const t of this.aims(doc)) if ((fresh && !doc.quiet) || this.sentTo(doc, t)) this.push({ doc: doc.id }, t.id, fresh ? 0 : SETTLE);
  }
  /** Справу відкрито чи змінено. */
  folder(row, { fresh = false } = {}) {
    for (const t of this.folderAims(row)) if (fresh || row.sent?.[t.id]) this.push({ folder: row.id }, t.id, fresh ? 0 : SETTLE);
  }
  sentTo(doc, t) { return (doc.sent ?? []).find((x) => x.target === t.id && x.msg) ?? null; }

  /** Усе, чого в каналі ще немає: справи, потім документи, від давніших. Повертає, скільки поставлено в чергу. */
  missing(target) {
    const t = this.targets.get(target);
    const waits = (key, id) => this.rows().some((r) => r.target === t.id && r[key] === id && r.state !== 'failed');
    const folders = this.store.list('folders').filter((x) => x.side === t.side && this.folderAims(x).includes(t) && !x.sent?.[t.id] && !waits('folder', x.id));
    const docs = this.store.list('docs').filter((d) => d.side === t.side && d.status === 'published' && this.aims(d).includes(t) && !this.sentTo(d, t) && !waits('doc', d.id));
    return { folders: folders.sort((a, b) => a.createdAt - b.createdAt), docs: docs.sort((a, b) => a.publishedAt - b.publishedAt).slice(-100) };
  }
  fill(target) {
    const { folders, docs } = this.missing(target);
    for (const x of folders) this.push({ folder: x.id }, target);
    for (const d of docs) this.push({ doc: d.id }, target);
    return folders.length + docs.length;
  }

  list(side) {
    return this.rows().filter((r) => this.store.get('targets', r.target)?.side === side).map((r) => {
      const x = r.doc ? this.store.get('docs', r.doc) : this.store.get('folders', r.folder);
      return { id: r.id, doc: r.doc ?? '', folder: r.folder ?? '', target: r.target, no: x?.regNo ?? x?.no ?? '', state: r.state, error: r.error, at: r.at };
    });
  }
  retry(id) {
    const r = this.store.get('outbox', id);
    must(r && r.state !== 'sending', 'Повідомлення саме надсилається.');
    Object.assign(r, { state: 'wait', at: now(), born: now(), tries: 0, error: '' });
    this.store.save();
    this.run();
  }
  drop(id) {
    must(this.store.get('outbox', id)?.state !== 'sending', 'Повідомлення саме надсилається.');
    this.store.remove('outbox', id);
    this.store.save();
    this.changed();
  }
  forget(key, id) {
    for (const r of this.rows().filter((x) => x[key] === id && x.state !== 'sending')) this.store.remove('outbox', r.id);
    this.store.save();
  }

  tick() { if (this.rows().some((r) => r.state === 'wait' && r.at <= now())) this.run(); }
  async run() {
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        const row = this.rows().filter((r) => r.state === 'wait' && r.at <= now()).sort((a, b) => a.at - b.at)[0];
        if (!row || !(await this.one(row))) break;
      }
    } finally {
      this.running = false;
      this.changed();
    }
  }

  /** false — немає мережі, решта черги зачекає. */
  async one(row) {
    const t = this.store.get('targets', row.target);
    const doc = row.doc ? this.store.get('docs', row.doc) : null;
    const folder = row.folder ? this.store.get('folders', row.folder) : null;
    const end = () => { this.store.remove('outbox', row.id); this.store.save(); };
    if (!t || !(doc || folder)) { end(); return true; }
    row.state = 'sending';
    this.store.save();
    try {
      if (doc) await this.sendDoc(doc, t); else await this.sendFolder(folder, t);
      end();
      return true;
    } catch (e) {
      const text = e?.message ?? String(e);
      if ((e.offline || e.busy) && now() - row.born < KEEP) {
        row.tries += 1;
        Object.assign(row, { state: 'wait', at: now() + Math.min(10 * 60e3, 15e3 * 2 ** (row.tries - 1)), error: text });
        this.store.save();
        return !e.offline;
      }
      const bad = DEAD.includes(e.code) ? this.rows().filter((r) => r.target === t.id && r.state !== 'failed') : [row];
      for (const r of bad) Object.assign(r, { state: 'failed', error: text });
      this.store.save();
      this.notify('Не надіслано в Discord', `${doc?.regNo ?? folder.no} · ${t.name}. ${text}`, doc?.id ?? '');
      return true;
    }
  }

  // ---------- повідомлення ----------
  look(side, t) { return { name: t.author || authorOf(side), avatar: t.avatar || this.avatar(side) }; }
  /** Адреса з «?thread_id=…» веде в одну гілку: туди йде все. */
  fixed(url) { return url.includes('thread_id='); }

  /** Надіслати, дізнавшись, форум це чи звичайний канал. title — назва нової гілки, only — без форуму не надсилати зовсім. */
  async post(url, t, body, { threadId = '', title = '', only = false } = {}) {
    if (this.fixed(url)) return only ? null : this.sender.send(url, body);
    const wants = t.forum === false ? '' : title;
    try {
      const sent = await this.sender.send(url, { ...body, threadId, thread: threadId ? '' : wants });
      if (wants && !threadId && t.forum === null) t.forum = true;
      return sent;
    } catch (e) {
      if (e.code === NOT_FORUM && !threadId) { t.forum = false; return only ? null : this.sender.send(url, body); }
      // Гілку видалили в Discord — нова
      if (e.code === NO_CHANNEL && threadId && title) return Object.assign(await this.sender.send(url, { ...body, thread: title }), { renewed: true });
      throw e;
    }
  }

  async sendFolder(row, t) {
    if (t.forum === false) return;
    const url = this.targets.webhook(t.id);
    const embeds = [toEmbed(folderCard(row))];
    const had = row.sent?.[t.id];
    if (had) {
      try { await this.sender.edit(url, had.msg, { embeds, threadId: had.thread }); } catch (e) {
        // Гілку чи картку прибрали в Discord: нова з’явиться разом із наступним документом
        if (![GONE, NO_CHANNEL].includes(e.code)) throw e;
        delete row.sent[t.id];
      }
      return;
    }
    const sent = await this.post(url, t, { embeds, ...this.look(row.side, t) }, { title: threadName(`${row.no} — ${row.title}`), only: true });
    if (sent) row.sent = { ...row.sent, [t.id]: { msg: sent.id, thread: sent.thread } };
    this.store.save();
  }

  /** text — власні слова над карткою (з вікна «Опублікувати»). */
  async sendDoc(doc, t, text = '') {
    const url = this.targets.webhook(t.id);
    const slot = channelOf(doc, this.store);
    const folder = (doc.folder && this.store.get('folders', doc.folder)) || null;
    const pages = await this.sheets(this.docs.view(doc.id));
    const files = pages.map((data, i) => ({ name: `femida-${i + 1}.png`, data }));
    const embeds = [toEmbed(docCard(doc, BY_KEY[doc.type], { db: this.docs.lookup(), folder }), files[0].name)];
    const had = this.sentTo(doc, t);
    if (had && !text) {
      try { await this.sender.edit(url, had.msg, { embeds, threadId: had.thread, files }); } catch (e) {
        if (![GONE, NO_CHANNEL].includes(e.code)) throw e;
        doc.sent = doc.sent.filter((x) => x !== had);
        this.store.save();
      }
      return;
    }
    const own = folder && slot?.folder === folder.kind;
    if (own && !folder.sent?.[t.id] && !this.fixed(url)) await this.sendFolder(folder, t);
    const p = !own && slot?.by === 'person' && !doc.fields?.more?.length ? doc.fields?.person : null;
    const key = personKey(p);
    const threadId = own ? folder.sent?.[t.id]?.thread ?? '' : t.threads?.[key] ?? '';
    const title = threadName(own ? `${folder.no} — ${folder.title}` : key ? [p.name, p.passport].filter(Boolean).join(' | ') : `${doc.regNo} — ${doc.title}`);
    // Звичайний канал відповість «потрібна назва теми», якщо він форум; гілка потрібна одразу лише справі та людині
    const sent = await this.post(url, t, { text, embeds, files, ...this.look(doc.side, t) }, { threadId, title: t.forum || own || key ? title : '' }).catch((e) => {
      if (e.code !== NEEDS_THREAD) throw e;
      t.forum = true;
      return this.post(url, t, { text, embeds, files, ...this.look(doc.side, t) }, { title });
    });
    if (sent.thread && key) t.threads = { ...t.threads, [key]: sent.thread };
    if (sent.thread && own && sent.renewed) folder.sent = { ...folder.sent, [t.id]: { msg: sent.id, thread: sent.thread } };
    this.targets.mark(doc, t.id, sent);
  }

  /** Документ видалено з журналу: його повідомлення в каналах теж зникають. sent — позначки, взяті до видалення. */
  async erase(sent) {
    for (const x of sent.filter((s) => s.msg)) {
      const t = this.store.get('targets', x.target);
      if (t?.secret) await this.sender.remove(this.targets.webhook(t.id), x.msg, x.thread).catch(() => {});
    }
  }
}

module.exports = { Mirror };
