// Картка документа чи справи: та сама у стрічці каналу застосунку й у Discord (вбудоване повідомлення з кольором фракції).
// Повний текст — на бланку, картка показує головне: вид, номер, кого й чого стосується, докази, хто підписав.
const { SIDES, FACTIONS } = require('./positions');
const { shown } = require('./fields');
const { KINDS } = require('./folders');
const { clean } = require('./util');

const ROWS = 8;
const cut = (s, n) => { const t = String(s ?? '').replaceAll('**', '').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const num = (n) => Number(n).toLocaleString('uk-UA').replace(/\s/g, ' ');
const optionOf = (f, v) => f.options?.find((o) => o.v === v)?.l ?? String(v ?? '');
const label = (f) => (typeof f.card === 'string' ? f.card : f.label.replace(/\s*\([^)]*\)/g, '')).replace(/[:.]+$/, '').trim();

/** Значення поля словами; дата — { at }, щоб кожен бачив її у своєму поясі. */
function valueOf(f, v, db) {
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return null;
  switch (f.type) {
    case 'bool': return v ? { value: 'так' } : null;
    case 'sel': return { value: optionOf(f, v) };
    case 'checks': return { value: v.map((x) => optionOf(f, x)).join('; ') };
    case 'num': return { value: num(v) };
    case 'money': return { value: `$${num(v)}` };
    case 'date': return { at: v, day: true };
    case 'datetime': return { at: v };
    case 'citizen': return v.name || v.passport ? { value: `${v.name || '—'}${v.passport ? ` (${v.passport})` : ''}` } : null;
    case 'person': { const p = db?.get('people', v); return p ? { value: `${p.name}${p.passport ? ` (${p.passport})` : ''}` } : null; }
    case 'list': {
      const rows = v.slice(0, 5).map((r) => f.fields.filter((x) => x.card !== false).map((x) => valueOf(x, r[x.k], db)?.value).filter(Boolean).join(' — ')).filter(Boolean);
      return rows.length ? { value: `${rows.join('\n')}${v.length > 5 ? `\n…і ще ${v.length - 5}` : ''}` } : null;
    }
    default: return typeof v === 'string' ? { value: v } : null;
  }
}

const authorOf = (side) => { const s = SIDES[side]; const f = FACTIONS[s?.faction]; return f ? `${f.name} · ${s.name}` : s?.name ?? ''; };
const colorOf = (side, bad = false) => (bad ? '#c0392b' : FACTIONS[SIDES[side]?.faction]?.accent ?? '#8ea2ff');

/** def — вид документа (doctypes.js); folder — справа, до якої його додано. */
function docCard(doc, def, { db = null, folder = null } = {}) {
  const f = doc.fields ?? {};
  const rows = folder && KINDS[folder.kind].main !== doc.type ? [{ name: 'Справа', value: folder.no, short: true }] : [];
  // Документи ДВВ мають власний текст повідомлення: у картці — лише люди, справа й строки
  const own = FACTIONS[SIDES[doc.side]?.faction]?.organ;
  for (const x of def?.fields ?? []) {
    if (!own && (!['citizen', 'person', 'datetime', 'date'].includes(x.type) || rows.length >= 4)) continue;
    if (rows.length >= ROWS || x.type === 'info' || x.card === false || !(x.k in f) || !shown(x, f) || (folder && x.link === 'no')) continue;
    const v = valueOf(x, f[x.k], db);
    // Те, що вже є в назві, не повторюється
    if (v && !(v.value && ['text', 'sel'].includes(x.type) && doc.title.includes(v.value))) rows.push({ name: label(x), ...v, ...(v.value ? { value: cut(v.value, 260) } : {}), short: Boolean(v.at) || v.value.length <= 42 });
  }
  const gone = doc.status === 'annulled';
  return {
    author: authorOf(doc.side), brand: SIDES[doc.side]?.faction ?? '', color: colorOf(doc.side, gone), kind: (doc.heading ?? []).join(' '), no: doc.regNo, title: cut(doc.title, 240), rows,
    sign: `${clean(doc.signerTitle, 160)} ${doc.signerName}`.trim(), code: doc.verify ?? '', at: doc.publishedAt, gone: gone ? `АНУЛЬОВАНО${doc.annul?.docNo ? ` — ${doc.annul.docNo}` : ''}${doc.annul?.reason ? `: ${cut(doc.annul.reason, 200)}` : ''}` : '',
  };
}

/** Картка справи — перше повідомлення її гілки. Нотатки, які людина лишила для себе, у неї не йдуть. */
function folderCard(row) {
  const def = KINDS[row.kind];
  const f = row.f ?? {};
  const rows = [{ name: 'Стан', value: def.stages.find(([k]) => k === row.stage)?.[1] ?? '', short: true }];
  for (const x of def.fields) {
    if (['title', 'note', 'due'].includes(x.k)) continue;
    const v = valueOf(x, f[x.k], null);
    if (v) rows.push({ name: label(x), ...v, ...(v.value ? { value: cut(v.value, 700) } : {}), short: Boolean(v.at) || v.value.length <= 42 });
  }
  if (row.due) rows.push({ name: def.what[0].toUpperCase() + def.what.slice(1), at: row.due, short: true });
  if (row.docs?.length) rows.push({ name: 'Документів', value: String(row.docs.length), short: true });
  return { author: authorOf(row.side), brand: SIDES[row.side]?.faction ?? '', color: def.end.includes(row.stage) ? '#7b8499' : colorOf(row.side), kind: def.one, no: row.no, title: cut(row.title, 240), rows, sign: '', code: '', at: row.updatedAt ?? row.createdAt, gone: '' };
}

// ───────── Discord ─────────
// Текст людини в картці — звичайний: без випадкового курсиву, заголовків і згадок; посилання лишаються
const plain = (s) => String(s ?? '').split(/(https?:\/\/\S+)/).map((x, i) => (i % 2 ? x : x.replace(/([\\*_~`|>#])/g, '\\$1'))).join('');
const stamp = (r) => `<t:${Math.floor(r.at / 1000)}:${r.day ? 'D' : 'f'}>`;
/** Картка → embed Discord; image — назва прикріпленого аркуша. Межі Discord: 25 полів, 1024 знаки в полі, 6000 разом. */
function toEmbed(card, image = '') {
  let left = 3600;
  const value = (r) => { const v = (r.at ? stamp(r) : plain(r.value)).slice(0, Math.max(60, Math.min(1000, left))); left -= v.length; return v; };
  return {
    author: { name: card.author.slice(0, 200) }, title: `${card.gone ? '✖ ' : ''}${card.kind} № ${card.no}`.slice(0, 250), color: parseInt(card.color.slice(1), 16),
    description: [card.title && `**${plain(card.title)}**`, card.gone && plain(card.gone)].filter(Boolean).join('\n').slice(0, 1500) || undefined,
    fields: card.rows.filter((r) => r.at || String(r.value ?? '').trim()).slice(0, 20).map((r) => ({ name: r.name.slice(0, 200), value: value(r), inline: Boolean(r.short) })),
    footer: card.sign || card.code ? { text: [card.sign, card.code && `код ${card.code}`].filter(Boolean).join(' · ').slice(0, 1000) } : undefined,
    timestamp: new Date(card.at).toISOString(), image: image ? { url: `attachment://${image}` } : undefined,
  };
}

module.exports = { docCard, folderCard, toEmbed, authorOf };
