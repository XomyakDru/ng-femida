/* Каркас: бічне меню й перехід між сторінками */
(() => {
  const { esc, $, $$ } = UI;
  const root = $('#app');
  const NAV = [['create', 'Створити', 'plus'], ['library', 'Бібліотека', 'star'], ['journal', 'Журнал', 'book'], ['cases', 'Справи', 'scale'], ['people', 'Люди', 'people'], ['staff', 'Кадри', 'badge'], ['sign', 'Підпис і печатки', 'pen'], ['publish', 'Публікація', 'send'], ['settings', 'Налаштування', 'gear']];
  const PARENT = { edit: 'create', doc: 'journal', folder: 'channel', sample: 'library', share: 'library' };
  let now = ['create', {}];

  function showUpdate() {
    const box = $('[data-update]', root);
    if (!box || !UI.state.update) return;
    box.innerHTML = `<button class="btn pri" title="Застосунок закриється, оновиться й відкриється знову. Дані та чернетки лишаться">Оновити до ${esc(UI.state.update)}</button>`;
    const b = $('button', box);
    b.onclick = () => UI.busy(b, async () => { if ((await UI.call('installUpdate')) !== undefined) UI.toast('Оновлюю. Застосунок відкриється сам.'); });
  }

  // Канали відділу — у меню, як у Discord: робота, потім накази й кадри
  const channelNav = (page, arg) => {
    const { channels, folders, meta, mirror, targets } = UI.state;
    const on = page === 'channel' ? arg.key : page === 'folder' ? channels.find((c) => c.folder && folders.find((x) => x.id === arg.id)?.kind === c.folder)?.key : '';
    const row = (c) => {
      const open = c.folder ? folders.filter((x) => x.kind === c.folder && !meta.folders[c.folder].end.includes(x.stage)).length : 0;
      const live = targets.some((t) => t.channel === c.key && t.auto && t.ready);
      const bad = mirror.some((r) => r.state === 'failed' && c.targets.includes(r.target));
      return `<button class="nav ch${on === c.key ? ' on' : ''}" data-ch="${esc(c.key)}" title="${esc(live ? 'Дублюється в Discord' : c.name)}">${UI.icon(c.folder ? c.icon : 'hash')}<span>${esc(c.name)}</span>${bad ? '<u class="bad"></u>' : live ? '<u></u>' : ''}${open ? `<i>${open}</i>` : ''}</button>`;
    };
    const block = (name, list) => (list.length ? `<h6>${name}</h6>${list.map(row).join('')}` : '');
    return block('Канали', channels.filter((c) => !c.staff)) + block('Накази й кадри', channels.filter((c) => c.staff));
  };

  function shell(page, arg) {
    const { settings, docs, people, cases, pcases, channels, catalogue } = UI.state;
    const me = settings.profiles[settings.side];
    // Справи ведуть лише суд і прокуратура
    const fac = UI.facOf(settings.side) !== 'dvv';
    // Кадри — де є кадрові документи: керівництву й начальникам відділів
    const staff = !fac || catalogue.some((t) => ['f_hire', 'f_penalty', 'f_dismiss'].includes(t.key));
    const nav = NAV.filter(([k]) => (k !== 'cases' || ['court', 'ogp'].includes(settings.side)) && (k !== 'library' || UI.state.library) && (k !== 'staff' || staff));
    const count = { journal: docs.length, people: people.length, cases: (settings.side === 'ogp' ? pcases : cases).length };
    UI.tint(settings.side);
    // Інші відділи, де вже є профіль, — перемикач під іменем
    const recent = [...new Set([settings.side, ...settings.recent, ...Object.keys(UI.state.meta.sides)])].filter((k) => settings.profiles[k].name).slice(0, 5);
    const mine = Object.keys(UI.state.meta.sides).filter((k) => recent.includes(k));
    // Кілька відділів однієї фракції мають ту саму емблему, тож їх розрізняє назва
    const twin = (k) => mine.filter((x) => UI.facOf(x) === UI.facOf(k)).length > 1;
    const short = ({ mark, short: own }) => mark ?? own ?? 'КЕР';
    const button = ([k, name, icon]) => `<button class="nav${(PARENT[page] ?? page) === k ? ' on' : ''}" data-go="${k}">${UI.icon(icon)}${name}${count[k] ? `<i>${count[k]}</i>` : ''}</button>`;
    // Довгий список каналів лишається прокрученим там, де був
    const sideTop = $('.side', root)?.scrollTop ?? 0;
    root.innerHTML = `<div class="shell"><nav class="side"><button class="who" data-go="settings">${UI.sign(settings.side)}<span><b>${esc(me.name)}</b><small>${esc(UI.posTitle(me, settings.side))}</small></span></button>
      <div class="hop"><button data-swap title="Усі фракції та відділи" aria-label="Усі фракції та відділи">${UI.icon('home')}</button>${mine.length > 1 ? mine.map((k) => `<button data-hop="${esc(k)}" data-fac="${esc(UI.facOf(k))}" data-side="${esc(k)}" class="${k === settings.side ? 'on' : ''}" title="${esc(UI.unitTitle(k))}" aria-label="${esc(UI.unitTitle(k))}">${twin(k) ? `<b>${esc(short(UI.state.meta.sides[k]))}</b>` : UI.emblem(UI.facOf(k))}</button>`).join('') : `<button class="long" data-swap>Змінити ${fac ? 'фракцію' : 'орган'}</button>`}</div>
      ${fac ? `${nav.slice(0, 1).map(button).join('')}${channelNav(page, arg)}<h6>Застосунок</h6><div class="tools2">${nav.slice(1).map(button).join('')}</div>` : nav.map(button).join('')}
      <div class="update" data-update></div><div class="by">By Richi</div></nav>
      <main class="main${PARENT[page] ? ' full' : ''}"></main></div>`;
    $('.side', root).scrollTop = sideTop;
    for (const b of $$('[data-go]', root)) b.onclick = () => UI.go(b.dataset.go);
    for (const b of $$('[data-swap]', root)) b.onclick = async () => { await UI.leaveEditor(); await UI.refresh(); UI.welcome(root); };
    for (const b of $$('[data-ch]', root)) b.onclick = () => UI.go('channel', { key: b.dataset.ch });
    for (const b of $$('[data-hop]', root)) b.onclick = async () => { await UI.leaveEditor(); if (b.dataset.hop !== settings.side && (await UI.call('setSide', { side: b.dataset.hop })) !== undefined) UI.go('create'); };
    showUpdate();
    return $('.main', root);
  }

  let going = 0;
  UI.go = async (page, arg = {}) => {
    // Куди йдемо, відомо одразу: подія ядра (jobs, rules), що прийшла під час переходу, не перемальовує попередню сторінку
    const seq = ++going;
    now = [page, arg];
    await UI.leaveEditor();
    await UI.refresh();
    // Поки чекали на ядро, почався інший перехід — сторінку покаже він
    if (seq !== going) return;
    if (!UI.state.settings.side || !UI.state.ready) { UI.welcome(root); return; }
    const main = shell(page, arg);
    if (page === 'edit') UI.editor(main, arg);
    else await UI.pages[page](main, arg);
  };
  /** Та сама сторінка з новими даними: прокрутка лишається на місці. */
  UI.redraw = async () => {
    const spots = ['.main', '.thread', '.board'].map((s) => [s, $(s, root)?.scrollTop ?? 0, $(s, root)?.scrollLeft ?? 0]);
    const [page] = now;
    await UI.go(...now);
    if (page === now[0]) for (const [s, top, left] of spots) { const el = $(s, root); if (el && (top || left)) Object.assign(el, { scrollTop: top, scrollLeft: left }); }
  };

  // Перетягнутий у вікно файл не відкривається замість застосунку
  for (const t of ['dragover', 'drop']) window.addEventListener(t, (e) => e.preventDefault());
  window.addEventListener('unhandledrejection', (e) => UI.toast(`Щось пішло не так: ${e.reason?.message ?? e.reason}`, { bad: true }));

  // Заплановане надіслано чи пропущено — список на сторінці оновлюється сам
  // …і повідомлення каналу дійшло до Discord чи ні
  window.femida.on('jobs', () => {
    if (now[0] === 'doc') UI.mailRow(root, now[1]);
    else if (['publish', 'channel', 'folder'].includes(now[0]) && !$('.veil') && !UI.dragging) UI.redraw();
  });
  // Прийшов новий пакет правил: назви й посилання в каталозі та налаштуваннях
  window.femida.on('rules', () => { if (['create', 'settings'].includes(now[0]) && !$('.veil')) UI.redraw(); });
  window.femida.on('open', (id) => { if (!$('.veil')) UI.go('doc', { id }); });

  window.femida.on('update', (version) => {
    if (UI.state) UI.state.update = version;
    showUpdate();
    UI.toast(`Вийшла версія ${version}. Натисніть «Оновити» в меню ліворуч.`);
  });

  const first = location.hash.match(/^#doc=([\w-]+)$/);
  if (first) UI.go('doc', { id: first[1] }); else UI.go('create');
})();
