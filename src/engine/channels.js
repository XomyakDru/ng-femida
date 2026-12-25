// Канали підрозділу — як у Discord його фракції: кейс-файли, арешти, рапорти, кадровий аудит, накази…
// Кожен підписаний документ потрапляє у свій канал. Канал із folder — це форум: одна справа — одна гілка.
// Якщо до каналу підключено Discord (targets.js), документи й справи дублюються там самі (mirror.js).
const { SIDES } = require('./positions');
const { BY_KEY } = require('./doctypes');
const { kindsOf } = require('./folders');

/**
 * key — сталий ключ; folder — вид справ, які в каналі йдуть гілками; strict — без таких справ каналу немає; types — види документів (кожен вид —
 * в одному каналі, першому доречному); min — менше видів — окремий канал не потрібен; by: 'person' — у форумі гілка на людину; staff — розділ «Кадри й накази».
 * name — назва за замовчуванням, names — як цей канал зветься у Discord фракції чи підрозділу. Порядок — порядок у списку.
 */
const SLOTS = [
  { key: 'cases', icon: 'folder', folder: 'case', strict: true, name: 'кейс-файли', names: { npu_vkr: 'кейс-файли-справ' }, types: ['kf', 'p_motion', 'p_ruling', 'p_sp', 'p_charge', 'p_search', 'p_talk'] },
  { key: 'ops', icon: 'target', folder: 'op', name: 'операції', types: ['p_plan', 'p_result'] },
  { key: 'checks', icon: 'shield', folder: 'check', strict: true, name: 'службові-перевірки', names: { npu_uvb: 'увб-реєстр-casefile', tsn_kef: 'перевірки-кеф' }, types: ['f_check_open', 'f_check', 't_review', 'p_talk'] },
  { key: 'arrests', icon: 'lock', folder: 'detain', name: 'затримання', names: { npu: 'арешти' }, types: ['p_detain', 'p_hand', 'p_search', 'p_talk'] },
  { key: 'fines', icon: 'coin', name: 'штрафи', types: ['p_admin'] },
  { key: 'wanted', icon: 'eye', name: 'розшук', types: ['p_wanted'] },
  { key: 'convicts', icon: 'lock', folder: 'convict', by: 'person', name: 'засуджені', types: ['d_intake', 'd_cell', 'd_traits', 'd_parole', 'd_visit', 'd_out'] },
  { key: 'shakes', icon: 'eye', name: 'обшуки', types: ['d_shake'] },
  { key: 'convoys', icon: 'truck', name: 'конвой', types: ['d_convoy'] },
  { key: 'patients', icon: 'heart', folder: 'patient', name: 'звітність-чергування', types: ['m_call', 'm_op'] },
  { key: 'cards', icon: 'doc', name: 'звітність-медкарт', types: ['m_card', 'm_sick', 'm_exam', 'm_rx'] },
  { key: 'sanitary', icon: 'eye', folder: 'place', name: 'санітарний-нагляд', types: ['m_san'] },
  { key: 'licenses', icon: 'badge', name: 'ліцензії-парамедиків', types: ['m_para'] },
  { key: 'air', icon: 'mic', folder: 'story', name: 'черга-на-ефір', types: ['t_air', 't_news', 't_fix', 't_review'] },
  { key: 'asks', icon: 'send', name: 'запити-й-акредитації', types: ['t_ask', 't_accr'] },
  { key: 'ads', icon: 'coin', folder: 'ad', name: 'реклама', types: ['t_ad'] },
  { key: 'cargo', icon: 'truck', folder: 'cargo', name: 'поставки', types: ['g_cargo'] },
  { key: 'flights', icon: 'plane', folder: 'flight', name: 'вильоти', types: ['g_flight'] },
  { key: 'guard', icon: 'shield', name: 'наряд-варти', types: ['g_guard'] },
  { key: 'recruits', icon: 'people', folder: 'cadet', strict: true, name: 'кандидати', names: { npu: 'звіт-наборів' }, types: ['f_interview', 'f_lesson', 'f_diploma'] },
  { key: 'exams', icon: 'check', name: 'іспити', names: { sbu: 'іспити-результати' }, types: ['f_exam', 'f_interview', 'f_lesson', 'f_diploma'] },
  { key: 'badges', icon: 'badge', name: 'посвідчення', names: { ngu: 'військові-квитки' }, types: ['g_ticket', 't_press'] },
  { key: 'control', icon: 'check', folder: 'task', strict: true, name: 'на-контролі', types: ['f_task'] },
  { key: 'raports', icon: 'doc', name: 'рапорти', types: ['f_raport'] },
  {
    key: 'reports', icon: 'chart', name: 'звіт-роботи', types: ['f_report', 'f_act'],
    names: {
      npu_vrpp: 'щоденна-звітність', npu_vkr: 'звіти-роботи', npu_kord: 'звіт-проробленої-роботи', npu_uvb: 'увб-звіт-роботи', npu_ukz: 'укз-звіт-роботи', sbu_orv: 'орв-звіт-роботи', sbu_deb: 'деб-звіт-роботи', sbu_atc: 'атц-звіт-роботи', sbu_alpha: 'цсо-звіт-роботи',
      emd_shmd: 'звіт-роботи-шмд', emd_ins: 'звіт-роботи-інструкторів', tsn_kef: 'щотижневий-звіт-кеф',
    },
  },
  { key: 'money', icon: 'coin', name: 'звітність-казни', types: ['f_money'] },
  { key: 'orders', icon: 'pen', staff: true, name: 'доручення', names: { npu_vkr: 'накази', npu_lead: 'накази-генерала', ngu_lead: 'накази-командувача', sbu_lead: 'накази-голови', dbr_lead: 'накази-директора', dvk_lead: 'накази-начальника', emd_lead: 'накази-головного-лікаря', tsn_lead: 'накази-директора' }, types: ['f_order', 'f_task', 'p_ruling'] },
  { key: 'audit', icon: 'people', staff: true, by: 'person', name: 'кадровий-аудит', names: { npu: 'кадровий-аудит-та-архів' }, types: ['f_hire', 'f_rank', 'f_move', 'f_suspend', 'f_dismiss', 'f_leave', 'f_award'] },
  { key: 'penalties', icon: 'alert', staff: true, by: 'person', name: 'догани', names: { ngu: 'дисциплінарні-стягнення', emd: 'догани-та-попередження', tsn: 'штрафи-догани' }, types: ['f_penalty', 'f_lift', 'f_check'] },
  { key: 'letters', icon: 'send', staff: true, min: 2, name: 'листи-та-довідки', types: ['f_letter', 'f_cert', 'f_pass', 'f_ban'] },
  { key: 'other', icon: 'doc', staff: true, name: 'інші-документи', types: ['f_letter', 'f_cert', 'f_pass', 'f_ban', 'f_free', 'act'] },
];
// Кадрові акти, накази й рапорти мають свій канал, навіть коли їх видано зі справи
const OWN = ['raports', 'reports', 'money', 'orders', 'audit', 'penalties', 'letters'];

const lists = new Map();
/** Канали підрозділу: лише з тими видами документів, які в ньому бувають. У ДВВ каналів немає. */
function channelsOf(side) {
  if (!SIDES[side] || SIDES[side].faction === 'dvv') return [];
  if (!lists.has(side)) {
    const kinds = kindsOf(side);
    const taken = new Set();
    lists.set(side, SLOTS.flatMap((s) => {
      const folder = kinds.includes(s.folder) ? s.folder : null;
      const types = s.strict && !folder ? [] : s.types.filter((t) => !taken.has(t) && (t === 'act' || BY_KEY[t]?.sides?.includes(side)));
      if (types.length < (s.min ?? 1)) return [];
      types.forEach((t) => taken.add(t));
      return [{ key: s.key, icon: s.icon, name: s.names?.[side] ?? s.names?.[SIDES[side].faction] ?? s.name, types, folder, by: folder ? 'case' : s.by ?? '', staff: Boolean(s.staff) }];
    }));
  }
  return lists.get(side);
}

/** Канал документа: своєї справи, а якщо справи немає — свого виду. Акт про анулювання — там, де анульований документ. */
function channelOf(doc, store) {
  const list = channelsOf(doc.side);
  if (!list.length) return null;
  if (doc.type === 'act') {
    const src = store.list('docs').find((d) => d.annul?.docId === doc.id && d.type !== 'act');
    if (src) return channelOf(src, store);
  }
  const byType = list.find((c) => c.types.includes(doc.type)) ?? list.find((c) => c.key === 'other');
  const folder = doc.folder && store.get('folders', doc.folder);
  if (folder && !OWN.includes(byType?.key)) return list.find((c) => c.folder === folder.kind) ?? byType;
  return byType ?? null;
}

module.exports = { channelsOf, channelOf };
