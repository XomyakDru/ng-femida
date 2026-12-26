/* Відділ фракції: шапка з швидкими діями, канали як у Discord, справи (дошка й сторінка справи), дубль у Discord */
(() => {
  const { esc, $, $$ } = UI;
  const Pages = UI.pages;
  const dt = Paper.dt;
  const kindOf = (k) => UI.state.meta.folders[k];
  const stageName = (kind, stage) => kindOf(kind)?.stages.find(([k]) => k === stage)?.[1] ?? '';
  const ended = (kind, stage) => kindOf(kind)?.end.includes(stage);
  const channel = (key) => UI.state.channels.find((c) => c.key === key);
  // Коротка дата на картці: «26.12 04:47»
  const brief = (t) => dt(t).replace(/^(\d\d\.\d\d)\.\d{4}/, '$1');
  const dueChip = (x) => (x.due && !ended(x.kind, x.stage) ? `<span class="chip ${x.due < Date.now() ? 'bad' : x.due - Date.now() < 864e5 ? 'warn' : 'dim'}" title="${esc(kindOf(x.kind).what)}: ${esc(dt(x.due))}">${x.due < Date.now() ? 'минув ' : ''}${esc(brief(x.due))}</span>` : '');
  const typeTitle = (key) => UI.state.catalogue.find((t) => t.key === key)?.title ?? '';

  // ───────── картка документа чи справи ─────────
  const val = (r) => (r.at ? esc(r.day ? dt(r.at).split(' ')[0] : dt(r.at)) : esc(r.value).replace(/\n/g, '<br>'));
  UI.embed = (c) => `<div class="embed${c.gone ? ' gone' : ''}" style="--c:${esc(c.color)}"><div class="k">${esc(c.kind)} № <span class="code">${esc(c.no)}</span></div>${c.title ? `<b>${esc(c.title)}</b>` : ''}${c.gone ? `<p class="why">${esc(c.gone)}</p>` : ''}
    ${c.rows.length ? `<div class="rows">${c.rows.map((r) => `<div class="${r.short ? 'short' : ''}"><small>${esc(r.name)}</small><span>${val(r)}</span></div>`).join('')}</div>` : ''}${c.sign || c.code ? `<footer>${esc([c.sign, c.code && `код ${c.code}`].filter(Boolean).join(' · '))}</footer>` : ''}</div>`;
  // ───────── дубль у Discord ─────────
  /**
   * Картинка (або what: 'text' — готове повідомлення) у буфері обміну, канал відкрито в Discord самої людини: лишається вставити.
   * what — кнопка чи { id | folder }. true — скопійовано.
   */
  UI.post = async (x) => {
    const r = await UI.call('post', x);
    if (!r) return false;
    const pasted = x.what === 'text' ? 'Повідомлення скопійовано' : r.n > 1 ? `Скопійовано картинок: ${r.n}` : 'Картинку скопійовано';
    UI.toast(`${pasted}. ${r.opened ? 'У Discord' : 'У потрібному каналі Discord'} натисніть ${UI.paste} і Enter.${r.n < r.total ? ` Ще аркушів: ${r.total - r.n} — збережіть їх у PNG зі сторінки документа.` : ''}`);
    return true;
  };
  // «Обрати вставлене» на Mac — інша клавіша
  Object.defineProperty(UI, 'paste', { get: () => (UI.state?.os === 'macOS' ? '⌘V' : 'Ctrl+V') });
  /** Позначка «у Discord» і кнопки під карткою. x — { id } або { folder }. */
  UI.postRow = (x, posted) => { const key = x.folder ? `data-folder-post="${esc(x.folder)}"` : `data-doc-post="${esc(x.id)}"`; return `<span class="posts" ${key}><button class="btn sm${posted ? ' ghost' : ''}" data-image title="Скопіювати картинку й відкрити канал">${UI.icon('send')}${posted ? 'Ще раз' : 'У Discord'}</button><button class="btn sm ghost" data-words title="Скопіювати готове повідомлення">${UI.icon('text')}Текстом</button></span>`; };
  UI.wirePosts = (root) => {
    for (const box of $$('.posts', root)) {
      const x = box.dataset.folderPost ? { folder: box.dataset.folderPost } : { id: box.dataset.docPost };
      $('[data-image]', box).onclick = (e) => UI.busy(e.currentTarget, async () => { if (await UI.post(x)) UI.redraw(); });
      $('[data-words]', box).onclick = (e) => UI.busy(e.currentTarget, async () => { if (await UI.post({ ...x, what: 'text' })) UI.redraw(); });
    }
    for (const b of $$('[data-unpost]', root)) b.onclick = () => UI.busy(b, async () => { if ((await UI.call('unpost', b.dataset.of === 'folder' ? { folder: b.dataset.unpost } : { id: b.dataset.unpost })) !== undefined) UI.redraw(); });
  };
  const postedMark = (at, id, of = 'doc') => (at ? `<span class="mail ok" title="Скопійовано ${esc(dt(at))}">${UI.icon('check')}у Discord</span><button class="mail un" data-unpost="${esc(id)}" data-of="${of}" title="Не вставили? Прибрати позначку" aria-label="Прибрати позначку «у Discord»">${UI.icon('x')}</button>` : '');

  /** Повідомлення стрічки: хто, коли, картка, дії. */
  const message = (m, { folder = true } = {}) => { const card = folder ? m.card : { ...m.card, rows: m.card.rows.filter((r) => r.name !== 'Справа') }; return `<article class="msg" data-id="${esc(m.id)}"><span class="ava">${UI.emblem(m.card.brand)}</span><div><div class="head2"><b>${esc(m.card.author)}</b><time>${esc(dt(m.card.at))}</time>${postedMark(m.posted, m.id)}</div>
    ${UI.embed(card)}<div class="row"><button class="btn sm" data-open="${esc(m.id)}">Відкрити бланк</button>${UI.postRow({ id: m.id }, m.posted)}${folder && m.folder ? `<button class="btn sm ghost" data-folder="${esc(m.folder.id)}">${UI.icon('folder')}${esc(m.folder.no)}</button>` : ''}</div></div></article>`; };
  const wireMessages = (root, from) => {
    for (const b of $$('[data-open]', root)) b.onclick = () => UI.go('doc', { id: b.dataset.open, from });
    for (const b of $$('.msg [data-folder]', root)) b.onclick = () => UI.go('folder', { id: b.dataset.folder });
    UI.wirePosts(root);
  };

  // ───────── шапка відділу на першій сторінці ─────────
  UI.deptHero = () => {
    const { settings, meta, channels, folderKinds, catalogue } = UI.state;
    const s = meta.sides[settings.side];
    // Найчастіше для цього відділу: документи його справ, потім рапорт (керівництву — наказ)
    const can = new Set(catalogue.map((t) => t.key));
    const quick = [...new Set([...(kindOf(folderKinds[0])?.make ?? []).filter((k) => k !== 'kf').slice(0, 2), 'f_raport', 'f_report'])].filter((k) => can.has(k)).slice(0, 3);
    return `<section class="card hero">${UI.emblem(s.faction)}<div class="grow"><small>${esc(meta.factions[s.faction].full)}</small><h1>${esc(s.full)}</h1><p>${esc(s.about)}</p>
      <div class="row">${folderKinds.slice(0, 1).map((k) => `<button class="btn pri" data-newfolder="${esc(k)}">${UI.icon('plus')}${esc(kindOf(k).add)}</button>`).join('')}${quick.map((k) => `<button class="btn" data-quick="${esc(k)}">${esc(typeTitle(k))}</button>`).join('')}</div></div>
      <button class="linkcard" data-links title="Посилання на канали відділу">${UI.icon('link')}<b>${channels.filter((c) => c.link).length} з ${channels.length}</b><small>каналів мають посилання в Discord</small></button></section>`;
  };
  /** Справи в роботі — під «Сьогодні». */
  UI.deptWorks = () => {
    const open = UI.state.folders.filter((x) => !ended(x.kind, x.stage));
    return `${open.length ? `<div class="group"><h2>У роботі</h2></div><div class="works">${open.slice(0, 6).map((x) => folderCard(x)).join('')}</div>` : ''}`;
  };
  UI.wireHero = (root) => {
    for (const b of $$('[data-newfolder]', root)) b.onclick = () => newFolder(b.dataset.newfolder);
    for (const b of $$('[data-quick]', root)) b.onclick = () => UI.go('edit', { type: b.dataset.quick });
    for (const b of $$('.works [data-folder]', root)) b.onclick = () => UI.go('folder', { id: b.dataset.folder });
    const m = $('[data-links]', root);
    if (m) m.onclick = async () => { if (await UI.links()) UI.redraw(); };
  };
  const folderCard = (x, stage = true) => `<button class="card work1" data-folder="${esc(x.id)}" data-drag="${esc(x.id)}"><span class="row"><span class="code">${esc(x.no)}</span><span class="grow"></span>${dueChip(x)}</span><b>${esc(x.title)}</b><small>${esc([stage && stageName(x.kind, x.stage), x.article, x.lead, x.docs ? `документів: ${x.docs}` : ''].filter(Boolean).join(' · '))}</small></button>`;

  const newFolder = async (kind) => { const id = await UI.folderModal(kind); if (id) UI.go('folder', { id }); };

  // ───────── канал ─────────
  const view = { tab: {}, count: 30 };
  /** Смуга Discord під назвою каналу: посилання, скільки ще не продубльовано. */
  const discordBar = (c, { left, next }) => (c.link
    ? `<div class="dbar on">${UI.icon('link')}<span class="grow">${left ? `Ще не в Discord: <b>${left}</b>` : 'Усе з цього каналу вже в Discord'}</span>${left ? `<button class="btn sm pri" data-next>${next.folder ? 'Скопіювати картку справи' : 'Скопіювати наступний'}</button><button class="btn sm ghost" data-all title="Позначити всі як уже продубльовані">Позначити всі</button>` : ''}<button class="btn sm ghost" data-link title="Змінити посилання" aria-label="Змінити посилання">${UI.icon('pen')}</button></div>`
    : `<div class="dbar off">${UI.icon('link')}<span class="grow">Додайте посилання на цей канал у Discord, і кнопка «У Discord» копіюватиме картинку й одразу його відкриватиме. Прав на сервері не треба.</span><button class="btn sm pri" data-link>Додати посилання</button></div>`);

  Pages.channel = async (root, { key }) => {
    const c = channel(key);
    if (!c) { UI.go('create'); return; }
    const feed = await UI.call('feed', { key, count: view.count });
    if (!feed || !root.isConnected) return;
    const board = c.folder ? UI.state.folders.filter((x) => x.kind === c.folder) : [];
    const tab = c.folder ? view.tab[key] ?? 'board' : 'feed';
    root.innerHTML = `<div class="head chan"><div class="grow"><h1>${UI.icon(c.folder ? c.icon : 'hash')}${esc(c.name)}</h1></div>${c.folder ? `<div class="tabs2"><button class="btn sm${tab === 'board' ? ' on' : ''}" data-tab="board">Дошка</button><button class="btn sm${tab === 'feed' ? ' on' : ''}" data-tab="feed">Стрічка</button></div>${board.length ? `<button class="btn" data-csv title="Вивантажити в Excel" aria-label="Вивантажити в Excel">${UI.icon('save')}</button>` : ''}<button class="btn pri" data-newfolder>${UI.icon('plus')}${esc(kindOf(c.folder).add)}</button>` : ''}</div>
      ${discordBar(c, feed)}
      ${c.write.length ? `<div class="compose">${c.write.map((k) => `<button class="btn sm" data-new="${esc(k)}">${UI.icon('plus')}${esc(typeTitle(k))}</button>`).join('')}</div>` : ''}
      <div data-body></div>`;
    if (c.folder) UI.wireCsv(root, 'folders', c.folder);
    const body = $('[data-body]', root);
    const from = ['channel', { key }];
    const drawFeed = (items, title) => {
      body.insertAdjacentHTML('beforeend', `${title && items.length ? `<div class="group"><h2>${title}</h2></div>` : ''}<div class="feed">${items.map((m) => message(m)).join('')}</div>`);
      wireMessages(body, from);
    };
    if (tab === 'board') {
      body.innerHTML = board.length ? boardHtml(c.folder, board) : UI.empty(`Тут будуть ${kindOf(c.folder).many.toLowerCase()}`, 'Кожна справа збирає свої документи, веде строк і стан.', `<button class="btn pri" data-newfolder>${UI.icon('plus')}${esc(kindOf(c.folder).add)}</button>`);
      if (board.length) wireBoard(body, c.folder);
      drawFeed(feed.items.filter((m) => !m.folder), 'Документи без справи');
    } else if (!feed.items.length) {
      body.innerHTML = UI.empty('Тут ще порожньо', c.write.length ? 'Підпишіть перший документ, і він з’явиться в каналі.' : 'Документи цього каналу видає керівництво відділу.');
    } else {
      drawFeed(feed.items);
      if (feed.total > feed.items.length) {
        body.insertAdjacentHTML('beforeend', `<p class="loadmore"><button class="btn" data-more>Показати ще (${feed.total - feed.items.length})</button></p>`);
        $('[data-more]', body).onclick = () => { view.count += 30; UI.redraw(); };
      }
    }
    for (const b of $$('[data-tab]', root)) b.onclick = () => { view.tab[key] = b.dataset.tab; UI.redraw(); };
    for (const b of $$('[data-newfolder]', root)) b.onclick = () => newFolder(c.folder);
    for (const b of $$('[data-new]', root)) b.onclick = () => UI.go('edit', { type: b.dataset.new });
    for (const b of $$('[data-link]', root)) b.onclick = async () => { if (await UI.links(c.key)) UI.redraw(); };
    const next = $('[data-next]', root);
    if (next) next.onclick = () => UI.busy(next, async () => { if (await UI.post(feed.next)) UI.redraw(); });
    const all = $('[data-all]', root);
    if (all) all.onclick = () => UI.busy(all, async () => { if ((await UI.call('postedAll', { key })) !== undefined) UI.redraw(); });
  };

  // ───────── дошка справ ─────────
  const DONE_MAX = 12;
  const boardHtml = (kind, rows) => {
    const def = kindOf(kind);
    return `<div class="board">${def.stages.map(([k, name]) => {
      const list = rows.filter((x) => x.stage === k);
      const done = def.end.includes(k);
      return `<section class="col${done ? ' done' : ''}" data-stage="${esc(k)}"><header><b>${esc(name)}</b><i>${list.length || ''}</i></header>${(done ? list.slice(0, DONE_MAX) : list).map((x) => folderCard(x, false)).join('')}${done && list.length > DONE_MAX ? `<p class="small muted">І ще ${list.length - DONE_MAX}: у «Стрічці».</p>` : ''}</section>`;
    }).join('')}</div>`;
  };
  /** Картку можна перетягнути в іншу колонку (без HTML5-перетягування: його перехоплює вікно застосунку). */
  function wireBoard(root, kind) {
    for (const card of $$('.board [data-drag]', root)) {
      let start = null;
      let ghost = null;
      let moved = false;
      // Колонка — за місцем уздовж дошки: у порожню чи коротку можна кинути картку будь-де під її назвою
      const over = (e) => (e.clientY < card.closest('.board').getBoundingClientRect().top - 24 ? null : $$('.col', root).find((c) => { const r = c.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right; }) ?? null);
      const clear = () => { ghost?.remove(); ghost = null; start = null; card.classList.remove('lift'); for (const c of $$('.col.drop', root)) c.classList.remove('drop'); };
      card.onpointerdown = (e) => { if (e.button === 0) { start = [e.clientX, e.clientY]; moved = false; } };
      card.onpointermove = (e) => {
        if (!start) return;
        if (!ghost) {
          if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 7) return;
          card.setPointerCapture(e.pointerId);
          const r = card.getBoundingClientRect();
          ghost = card.cloneNode(true);
          ghost.className += ' ghost2';
          Object.assign(ghost.style, { width: `${r.width}px`, left: `${r.left}px`, top: `${r.top}px` });
          document.body.append(ghost);
          card.classList.add('lift');
          moved = true;
        }
        ghost.style.transform = `translate(${e.clientX - start[0]}px, ${e.clientY - start[1]}px) rotate(1.5deg)`;
        const col = over(e);
        for (const c of $$('.col', root)) c.classList.toggle('drop', c === col);
      };
      card.onpointerup = async (e) => {
        const col = ghost && over(e);
        clear();
        const row = UI.state.folders.find((x) => x.id === card.dataset.drag);
        if (!col || !row || col.dataset.stage === row.stage) return;
        if ((await UI.call('moveFolder', { id: row.id, stage: col.dataset.stage })) !== undefined) { UI.toast(`${row.no}: ${stageName(kind, col.dataset.stage)}.`); UI.redraw(); }
      };
      card.onpointercancel = clear;
      card.onclick = () => { if (!moved) UI.go('folder', { id: card.dataset.folder }); };
    }
  }

  // ───────── сторінка справи ─────────
  // Заголовок гілки в Discord — до 100 знаків
  const threadName = (x) => `${x.no} · ${x.title}`.slice(0, 100).trim();
  Pages.folder = async (root, { id }) => {
    const x = await UI.call('folder', { id });
    if (!x || !root.isConnected) { if (!x) UI.go('create'); return; }
    const def = kindOf(x.kind);
    const c = channel(x.channel);
    const [first, rest] = [x.make.slice(0, 4), x.make.slice(4)];
    const lines = [...x.messages.map((m) => [m.card.at, message(m, { folder: false })]), ...x.log.map((l) => [l.at, `<div class="sys">${UI.icon('swap')}<span>${esc(l.text)}</span><time>${esc(dt(l.at))}</time></div>`])].sort((a, b) => a[0] - b[0]);
    root.innerHTML = `<div class="doc"><section class="card pane"><div class="top"><button class="btn sm ghost" data-back title="До каналу" aria-label="До каналу">${UI.icon('back')}</button><h2><span class="muted">${c ? `# ${esc(c.name)} › ` : ''}</span>${esc(x.no)}</h2><span class="chip${ended(x.kind, x.stage) ? ' dim' : ''}">${esc(stageName(x.kind, x.stage))}</span></div>
      <div class="scroll thread" data-thread><article class="msg"><span class="ava">${UI.emblem(x.card.brand)}</span><div><div class="head2"><b>${esc(x.card.author)}</b><time>${esc(dt(x.createdAt))}</time>${postedMark(x.posted, id, 'folder')}</div>${UI.embed(x.card)}<div class="row">${UI.postRow({ folder: id }, x.posted && !x.stale)}${x.stale ? '<span class="small warntext">Справа змінилася: оновіть картку в Discord</span>' : ''}</div></div></article>${lines.map((l) => l[1]).join('')}</div>
      <div class="bot make">${first.length ? `<span class="small muted">Створити в справі:</span>${first.map((t) => `<button class="btn sm" data-make="${esc(t.key)}">${esc(t.title)}</button>`).join('')}${rest.length ? `<select data-more aria-label="Інший документ">${UI.opts(rest.map((t) => [t.key, t.title]), '', 'Ще…')}</select>` : ''}` : '<span class="small muted">Ваша посада документів у таких справах не видає.</span>'}</div></section>
      <section class="card pane"><div class="top"><h2>${esc(def.one)}</h2></div><div class="scroll"><div class="stages">${def.stages.map(([k, name]) => `<button data-stage="${esc(k)}" class="${k === x.stage ? 'on' : ''}">${esc(name)}</button>`).join('')}</div>
        <dl class="kv">${x.card.rows.filter((r) => !['Стан', 'Документів'].includes(r.name)).map((r) => `<dt>${esc(r.name)}</dt><dd>${val(r)}</dd>`).join('')}</dl>${x.f.note ? `<p class="notes">${esc(x.f.note).replace(/\n/g, '<br>')}</p>` : ''}
        <label class="f thread1"><span class="l">Гілка справи в Discord</span><input data-thread-link maxlength="500" autocomplete="off" placeholder="https://discord.com/channels/…" value="${esc(x.link)}"><span class="h">Правий клік на гілці → «Копіювати посилання». Кнопка «У Discord» відкриватиме її, а не весь канал.</span></label>
        ${x.link ? '' : `<button class="btn sm ghost" data-title title="${esc(threadName(x))}">${UI.icon('copy')}Скопіювати назву для гілки</button>`}
        <div class="acts"><button class="btn" data-edit>${UI.icon('pen')}Змінити дані</button><button class="btn" data-attach>${UI.icon('doc')}Додати документ із журналу</button><button class="btn ghost" data-remove>${UI.icon('bin')}Видалити справу</button></div></div></section></div>`;
    const thread = $('[data-thread]', root);
    thread.scrollTop = thread.scrollHeight;
    wireMessages(thread, ['folder', { id }]);
    $('[data-back]', root).onclick = () => (c ? UI.go('channel', { key: c.key }) : UI.go('create'));
    const make = async (type) => { const input = await UI.call('fromFolder', { type, folder: id }); if (input) UI.go('edit', { type, input, options: { folder: id }, from: ['folder', { id }] }); };
    for (const b of $$('[data-make]', root)) b.onclick = () => make(b.dataset.make);
    const more = $('select[data-more]', root);
    if (more) more.onchange = () => { if (more.value) make(more.value); };
    for (const b of $$('[data-stage]', root)) b.onclick = () => UI.busy(b, async () => { if (b.dataset.stage !== x.stage && (await UI.call('moveFolder', { id, stage: b.dataset.stage })) !== undefined) UI.redraw(); });
    const link = $('[data-thread-link]', root);
    link.onchange = async () => { if ((await UI.call('linkFolder', { id, url: link.value })) !== undefined) { UI.toast(link.value.trim() ? 'Гілку запам’ятовано.' : 'Посилання прибрано.'); UI.redraw(); } else link.value = x.link; };
    const name = $('[data-title]', root);
    if (name) name.onclick = async () => { if ((await UI.call('copyText', { text: threadName(x) })) !== undefined) UI.toast('Назву скопійовано: вставте її в заголовок нового допису чи гілки.'); };
    $('[data-edit]', root).onclick = async () => { if (await UI.folderModal(x.kind, x)) UI.redraw(); };
    $('[data-attach]', root).onclick = async () => { if (await attach(x)) UI.redraw(); };
    $('[data-remove]', root).onclick = async () => {
      if (!(await UI.confirm(`Видалити ${x.no}?`, 'Справа зникне, а її документи лишаться в журналі.', 'Видалити', true))) return;
      if ((await UI.call('removeFolder', { id })) !== undefined) { if (c) UI.go('channel', { key: c.key }); else UI.go('create'); }
    };
  };

  async function attach(x) {
    const inside = new Set(x.messages.map((m) => m.id));
    const docs = UI.state.docs.filter((d) => !inside.has(d.id) && d.type !== 'act').slice(0, 200);
    if (!docs.length) { UI.toast('У журналі немає інших документів.', { bad: true }); return false; }
    return UI.modal({
      title: `Додати документ до ${x.no}`, ok: 'Додати', html: `<label class="f"><span class="l">Документ із журналу</span><select>${UI.opts(docs.map((d) => [d.id, `${d.regNo} — ${d.title || d.typeName}`]), '')}</select></label>`,
      onOk: async (b) => (await UI.call('fileDoc', { id: $('select', b).value, folder: x.id })) !== undefined,
    });
  }

  /** Нова справа або зміна її даних. Повертає id. */
  UI.folderModal = async (kind, x = null) => {
    const def = kindOf(kind);
    const input = structuredClone(x?.f ?? {});
    let id = null;
    const ok = await UI.modal({
      title: x ? `${def.one} ${x.no}` : def.add, wide: true, ok: x ? 'Зберегти' : 'Створити', html: `<div data-form></div><label class="f"><span class="l">Номер</span><input name="no" maxlength="40" value="${esc(x?.no)}" placeholder="Порожньо — наступний по порядку"></label>`,
      onOpen: (b) => { UI.form($('[data-form]', b), def.fields, input, () => {}); $('[data-form] input, [data-form] textarea', b)?.focus(); },
      onOk: async (b) => { const r = await UI.call('saveFolder', { ...input, id: x?.id, kind, no: $('[name=no]', b).value }); id = r?.id ?? null; return Boolean(id); },
    });
    return ok ? id : null;
  };

  // ───────── посилання на канали ─────────
  const URLS = /^\s*(?:[-•]\s*)?#?\s*(.+?)\s*[:—–]\s*(https:\/\/\S*discord\S*\/channels\/\d+\/\S+)\s*$/;
  /** Де в Discord канали відділу. key — на якому поставити курсор. Список можна передати колегам одним повідомленням. */
  UI.links = async (key = '') => {
    const { channels, settings } = UI.state;
    const title = UI.unitTitle(settings.side);
    return UI.modal({
      title: 'Канали відділу в Discord', wide: true, html: `<p>Правий клік на каналі в Discord → «Копіювати посилання» → вставте сюди. Кнопка «У Discord» копіюватиме картинку документа й відкриватиме саме його, а вставите ви від свого імені. Прав на сервері не треба.</p>
        <div class="links">${channels.map((c) => `<label><span># ${esc(c.name)}</span><input data-l="${esc(c.key)}" maxlength="500" autocomplete="off" placeholder="https://discord.com/channels/…" value="${esc(c.link)}"></label>`).join('')}</div>
        <div class="row" style="margin-top:14px"><button type="button" class="btn sm ghost" data-share>${UI.icon('copy')}Скопіювати список для колег</button><span class="small muted grow" data-said>Колега вставляє весь список у будь-яке поле, і заповнюються всі.</span></div>`,
      onOpen: (b) => {
        const inputs = $$('[data-l]', b);
        const say = (text, bad = false) => { const el = $('[data-said]', b); el.textContent = text; el.className = `small grow ${bad ? 'warntext' : 'oktext'}`; };
        for (const el of inputs) {
          el.addEventListener('paste', (e) => {
            const rows = (e.clipboardData?.getData('text') ?? '').split('\n').map((l) => l.match(URLS)).filter(Boolean);
            if (!rows.length) return;
            e.preventDefault();
            let n = 0;
            for (const [, name, url] of rows) { const c = channels.find((x) => x.name.toLowerCase() === name.toLowerCase()); if (c) { $(`[data-l="${c.key}"]`, b).value = url; n += 1; } }
            say(n ? `Заповнено каналів: ${n}. Лишилося зберегти.` : 'У списку немає каналів цього відділу.', !n);
          });
        }
        $('[data-share]', b).onclick = async () => {
          const rows = inputs.filter((x) => x.value.trim()).map((x) => `${channels.find((c) => c.key === x.dataset.l).name}: ${x.value.trim()}`);
          if (!rows.length) { say('Спершу додайте хоч одне посилання.', true); return; }
          if ((await UI.call('copyText', { text: [`Феміда NG · канали ${title}`, ...rows].join('\n') })) !== undefined) say('Список скопійовано: надішліть його колегам.');
        };
        setTimeout(() => $(`[data-l="${key}"]`, b)?.focus());
      },
      onOk: async (b) => (await UI.call('saveLinks', { links: Object.fromEntries($$('[data-l]', b).map((x) => [x.dataset.l, x.value])) })) !== undefined,
    });
  };
})();
