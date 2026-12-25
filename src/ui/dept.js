/* Відділ фракції: шапка з швидкими діями, канали як у Discord, справи (дошка й сторінка справи), підключення каналів */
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

  // ───────── картка документа чи справи — як вбудоване повідомлення Discord ─────────
  const val = (r) => (r.at ? esc(r.day ? dt(r.at).split(' ')[0] : dt(r.at)) : esc(r.value).replace(/\n/g, '<br>'));
  UI.embed = (c) => `<div class="embed${c.gone ? ' gone' : ''}" style="--c:${esc(c.color)}"><div class="k">${esc(c.kind)} № <span class="code">${esc(c.no)}</span></div>${c.title ? `<b>${esc(c.title)}</b>` : ''}${c.gone ? `<p class="why">${esc(c.gone)}</p>` : ''}
    ${c.rows.length ? `<div class="rows">${c.rows.map((r) => `<div class="${r.short ? 'short' : ''}"><small>${esc(r.name)}</small><span>${val(r)}</span></div>`).join('')}</div>` : ''}${c.sign || c.code ? `<footer>${esc([c.sign, c.code && `код ${c.code}`].filter(Boolean).join(' · '))}</footer>` : ''}</div>`;
  const MAIL = {
    sent: (m) => `<span class="mail ok" title="${esc(`У Discord: ${m.to.join(', ')}`)}">${UI.icon('check')}у Discord</span>`,
    wait: (m) => `<span class="mail" title="${esc(m.error || 'Надсилається')}">${UI.icon('wait')}${m.error ? 'чекає на зв’язок' : 'надсилається'}</span>`,
    failed: (m) => `<span class="mail bad" title="${esc(m.error)}">${UI.icon('alert')}не надіслано</span><button class="btn sm ghost" data-retry="${esc(m.id)}">Ще раз</button>`,
    none: () => '',
  };
  /** Повідомлення стрічки: хто, коли, картка, дії. live — канал дублюється в Discord. */
  const message = (m, { live = false, folder = true } = {}) => { const card = folder ? m.card : { ...m.card, rows: m.card.rows.filter((r) => r.name !== 'Справа') }; return `<article class="msg" data-id="${esc(m.id)}"><span class="ava">${UI.emblem(m.card.brand)}</span><div><div class="head2"><b>${esc(m.card.author)}</b><time>${esc(dt(m.card.at))}</time>${MAIL[m.mail.state](m.mail)}</div>
    ${UI.embed(card)}<div class="row"><button class="btn sm" data-open="${esc(m.id)}">Відкрити бланк</button>${folder && m.folder ? `<button class="btn sm ghost" data-folder="${esc(m.folder.id)}">${UI.icon('folder')}${esc(m.folder.no)}</button>` : ''}${live && m.mail.state === 'none' ? `<button class="btn sm ghost" data-post="${esc(m.id)}">${UI.icon('send')}У Discord</button>` : ''}</div></div></article>`; };
  const wireMessages = (root, from) => {
    for (const b of $$('[data-open]', root)) b.onclick = () => UI.go('doc', { id: b.dataset.open, from });
    for (const b of $$('.msg [data-folder]', root)) b.onclick = () => UI.go('folder', { id: b.dataset.folder });
    for (const b of $$('[data-retry]', root)) b.onclick = () => UI.busy(b, async () => { if ((await UI.call('mirrorRetry', { id: b.dataset.retry })) !== undefined) UI.redraw(); });
    for (const b of $$('[data-post]', root)) b.onclick = () => UI.busy(b, async () => { if ((await UI.call('mirrorDoc', { id: b.dataset.post })) !== undefined) UI.redraw(); });
  };

  // ───────── шапка відділу на першій сторінці ─────────
  UI.deptHero = () => {
    const { settings, meta, channels, targets, folderKinds, catalogue } = UI.state;
    const s = meta.sides[settings.side];
    const live = channels.filter((c) => targets.some((t) => t.channel === c.key && t.auto && t.ready)).length;
    // Найчастіше для цього відділу: документи його справ, потім рапорт (керівництву — наказ)
    const can = new Set(catalogue.map((t) => t.key));
    const quick = [...new Set([...(kindOf(folderKinds[0])?.make ?? []).filter((k) => k !== 'kf').slice(0, 2), 'f_raport', 'f_report'])].filter((k) => can.has(k)).slice(0, 3);
    return `<section class="card hero">${UI.emblem(s.faction)}<div class="grow"><small>${esc(meta.factions[s.faction].full)}</small><h1>${esc(s.full)}</h1><p>${esc(s.about)}</p>
      <div class="row">${folderKinds.slice(0, 1).map((k) => `<button class="btn pri" data-newfolder="${esc(k)}">${UI.icon('plus')}${esc(kindOf(k).add)}</button>`).join('')}${quick.map((k) => `<button class="btn" data-quick="${esc(k)}">${esc(typeTitle(k))}</button>`).join('')}</div></div>
      <button class="mirror" data-mirror title="Канали відділу">${UI.icon('link')}<b>${live} з ${channels.length}</b><small>каналів дублюються в Discord</small></button></section>`;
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
    const m = $('[data-mirror]', root);
    if (m) m.onclick = () => { const c = UI.state.channels.find((x) => !x.targets.length) ?? UI.state.channels[0]; if (c) UI.go('channel', { key: c.key }); };
  };
  const folderCard = (x, stage = true) => `<button class="card work1" data-folder="${esc(x.id)}" data-drag="${esc(x.id)}"><span class="row"><span class="code">${esc(x.no)}</span><span class="grow"></span>${dueChip(x)}</span><b>${esc(x.title)}</b><small>${esc([stage && stageName(x.kind, x.stage), x.article, x.lead, x.docs ? `документів: ${x.docs}` : ''].filter(Boolean).join(' · '))}</small></button>`;

  const newFolder = async (kind) => { const id = await UI.folderModal(kind); if (id) UI.go('folder', { id }); };

  // ───────── канал ─────────
  const view = { tab: {}, count: 30 };
  const targetsOf = (c) => UI.state.targets.filter((t) => t.channel === c.key);
  /** Смуга Discord під назвою каналу: підключено, ще не надіслано, помилки. */
  const discordBar = (c, missing) => {
    const list = targetsOf(c);
    const fails = UI.state.mirror.filter((r) => list.some((t) => t.id === r.target) && r.state === 'failed');
    if (!list.length) return `<div class="dbar off">${UI.icon('link')}<span class="grow">Канал є лише тут. Підключіть свій канал Discord, і кожен підписаний документ з’явиться там сам.</span><button class="btn sm pri" data-connect>Підключити Discord</button></div>`;
    return `${list.map((t) => {
      const n = missing.find((m) => m.target === t.id)?.n ?? 0;
      return `<div class="dbar${t.auto && t.ready ? ' on' : ''}">${UI.icon('link')}<span class="grow">${!t.ready ? `«${esc(t.name)}»: впишіть адресу каналу ще раз` : t.auto ? `Дублюється в Discord: <b>${esc(t.name)}</b>` : `Канал «${esc(t.name)}» підключено, але самі документи туди не йдуть`}</span>${n && t.auto ? `<button class="btn sm" data-fill="${esc(t.id)}">Надіслати попередні: ${n}</button>` : ''}<button class="btn sm ghost" data-connect="${esc(t.id)}">Змінити</button></div>`;
    }).join('')}${fails.length ? `<div class="dbar bad">${UI.icon('alert')}<span class="grow">${fails.map((r) => `<b>${esc(r.no)}</b>: ${esc(r.error)}`).join('<br>')}</span><button class="btn sm" data-again>Надіслати ще раз</button><button class="btn sm ghost" data-forget>Прибрати</button></div>` : ''}`;
  };

  Pages.channel = async (root, { key }) => {
    const c = channel(key);
    if (!c) { UI.go('create'); return; }
    const feed = await UI.call('feed', { key, count: view.count });
    if (!feed || !root.isConnected) return;
    const live = targetsOf(c).some((t) => t.auto && t.ready);
    const board = c.folder ? UI.state.folders.filter((x) => x.kind === c.folder) : [];
    const tab = c.folder ? view.tab[key] ?? 'board' : 'feed';
    root.innerHTML = `<div class="head chan"><div class="grow"><h1>${UI.icon(c.folder ? c.icon : 'hash')}${esc(c.name)}</h1></div>${c.folder ? `<div class="tabs2"><button class="btn sm${tab === 'board' ? ' on' : ''}" data-tab="board">Дошка</button><button class="btn sm${tab === 'feed' ? ' on' : ''}" data-tab="feed">Стрічка</button></div>${board.length ? `<button class="btn" data-csv title="Вивантажити в Excel" aria-label="Вивантажити в Excel">${UI.icon('save')}</button>` : ''}<button class="btn pri" data-newfolder>${UI.icon('plus')}${esc(kindOf(c.folder).add)}</button>` : ''}</div>
      ${discordBar(c, feed.missing)}
      ${c.write.length ? `<div class="compose">${c.write.map((k) => `<button class="btn sm" data-new="${esc(k)}">${UI.icon('plus')}${esc(typeTitle(k))}</button>`).join('')}</div>` : ''}
      <div data-body></div>`;
    if (c.folder) UI.wireCsv(root, 'folders', c.folder);
    const body = $('[data-body]', root);
    const from = ['channel', { key }];
    const drawFeed = (items, title) => {
      body.insertAdjacentHTML('beforeend', `${title && items.length ? `<div class="group"><h2>${title}</h2></div>` : ''}<div class="feed">${items.map((m) => message(m, { live })).join('')}</div>`);
      wireMessages(body, from);
    };
    if (tab === 'board') {
      body.innerHTML = board.length ? boardHtml(c.folder, board) : UI.empty(`Тут будуть ${kindOf(c.folder).many.toLowerCase()}`, `Кожна справа збирає свої документи, веде строк і стан. ${live ? 'У форум-каналі Discord вона матиме окрему гілку.' : ''}`, `<button class="btn pri" data-newfolder>${UI.icon('plus')}${esc(kindOf(c.folder).add)}</button>`);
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
    for (const b of $$('[data-connect]', root)) b.onclick = async () => { if (await UI.connect(c, UI.state.targets.find((t) => t.id === b.dataset.connect) ?? null)) UI.redraw(); };
    for (const b of $$('[data-fill]', root)) b.onclick = () => UI.busy(b, async () => { const r = await UI.call('mirrorFill', { target: b.dataset.fill }); if (r) { UI.toast(`Надсилаю в Discord: ${r.n}.`); UI.redraw(); } });
    const fails = () => UI.state.mirror.filter((r) => targetsOf(c).some((t) => t.id === r.target) && r.state === 'failed');
    for (const [sel, name] of [['[data-again]', 'mirrorRetry'], ['[data-forget]', 'mirrorDrop']]) {
      const b = $(sel, root);
      if (b) b.onclick = () => UI.busy(b, async () => { for (const r of fails()) await UI.call(name, { id: r.id }); UI.redraw(); });
    }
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
      const clear = () => { UI.dragging = false; ghost?.remove(); ghost = null; start = null; card.classList.remove('lift'); for (const c of $$('.col.drop', root)) c.classList.remove('drop'); };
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
          // Подія з Discord не перемальовує дошку під рукою
          UI.dragging = true;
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
  Pages.folder = async (root, { id }) => {
    const x = await UI.call('folder', { id });
    if (!x || !root.isConnected) { if (!x) UI.go('create'); return; }
    const def = kindOf(x.kind);
    const c = channel(x.channel);
    const live = c && targetsOf(c).some((t) => t.auto && t.ready);
    const [first, rest] = [x.make.slice(0, 4), x.make.slice(4)];
    const lines = [...x.messages.map((m) => [m.card.at, message(m, { live, folder: false })]), ...x.log.map((l) => [l.at, `<div class="sys">${UI.icon('swap')}<span>${esc(l.text)}</span><time>${esc(dt(l.at))}</time></div>`])].sort((a, b) => a[0] - b[0]);
    root.innerHTML = `<div class="doc"><section class="card pane"><div class="top"><button class="btn sm ghost" data-back title="До каналу" aria-label="До каналу">${UI.icon('back')}</button><h2><span class="muted">${c ? `# ${esc(c.name)} › ` : ''}</span>${esc(x.no)}</h2><span class="chip${ended(x.kind, x.stage) ? ' dim' : ''}">${esc(stageName(x.kind, x.stage))}</span></div>
      <div class="scroll thread" data-thread><article class="msg"><span class="ava">${UI.emblem(x.card.brand)}</span><div><div class="head2"><b>${esc(x.card.author)}</b><time>${esc(dt(x.createdAt))}</time>${x.posted ? `<span class="mail ok">${UI.icon('check')}гілка в Discord</span>` : ''}</div>${UI.embed(x.card)}</div></article>${lines.map((l) => l[1]).join('')}</div>
      <div class="bot make">${first.length ? `<span class="small muted">Створити в справі:</span>${first.map((t) => `<button class="btn sm" data-make="${esc(t.key)}">${esc(t.title)}</button>`).join('')}${rest.length ? `<select data-more aria-label="Інший документ">${UI.opts(rest.map((t) => [t.key, t.title]), '', 'Ще…')}</select>` : ''}` : '<span class="small muted">Ваша посада документів у таких справах не видає.</span>'}</div></section>
      <section class="card pane"><div class="top"><h2>${esc(def.one)}</h2></div><div class="scroll"><div class="stages">${def.stages.map(([k, name]) => `<button data-stage="${esc(k)}" class="${k === x.stage ? 'on' : ''}">${esc(name)}</button>`).join('')}</div>
        <dl class="kv">${x.card.rows.filter((r) => !['Стан', 'Документів'].includes(r.name)).map((r) => `<dt>${esc(r.name)}</dt><dd>${val(r)}</dd>`).join('')}</dl>${x.f.note ? `<p class="notes">${esc(x.f.note).replace(/\n/g, '<br>')}</p>` : ''}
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
    $('[data-edit]', root).onclick = async () => { if (await UI.folderModal(x.kind, x)) UI.redraw(); };
    $('[data-attach]', root).onclick = async () => { if (await attach(x)) UI.redraw(); };
    $('[data-remove]', root).onclick = async () => {
      if (!(await UI.confirm(`Видалити ${x.no}?`, `Справа зникне, а її документи лишаться в журналі.${x.posted ? ' Гілка в Discord теж лишиться.' : ''}`, 'Видалити', true))) return;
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

  // ───────── підключення каналу Discord ─────────
  /** c — канал відділу; t — уже підключене місце. true — щось змінилося. */
  UI.connect = async (c, t = null) => {
    let ref = '';
    let attempt = 0;
    let removed = false;
    const types = c.types.filter((k) => UI.state.catalogue.some((x) => x.key === k));
    const ok = await UI.modal({
      title: t ? `# ${t.name}` : `Підключити #${c.name}`, wide: true, ok: t ? 'Зберегти' : 'Підключити',
      html: `<p>Документи цього каналу з’являтимуться у вашому Discord карткою з аркушем, щойно ви їх підпишете. ${c.folder ? 'Найкраще підходить <b>форум-канал</b>: кожна справа матиме свою гілку, а її стан оновлюватиметься в першому повідомленні.' : c.by === 'person' ? 'У <b>форум-каналі</b> кожна людина матиме свою гілку.' : 'Підходить і звичайний канал, і форум.'}</p>
        <div class="way"><div class="f${UI.state.discord ? '' : ' hidden'}"><div class="row"><button type="button" class="btn pri" data-login>${UI.icon('send')}${t?.ready ? 'Обрати інший канал' : 'Увійти через Discord і обрати канал'}</button><span class="small" data-who>${t?.ready ? 'Канал підключено.' : ''}</span></div><span class="h">Потрібне право «Керувати вебхуками» на сервері. Пароля застосунок не бачить.</span></div>
        <label class="f"><span class="l">${UI.state.discord ? 'Або адреса вебхука від керівника сервера' : 'Адреса вебхука'}</span><input name="url" maxlength="500" autocomplete="off" placeholder="${t?.ready ? 'Збережено. Впишіть нову, щоб замінити' : 'https://discord.com/api/webhooks/…'}"><span class="h">Налаштування каналу → Інтеграції → Вебхуки → Копіювати URL. Нікому її не показуйте: хто має адресу, той може писати в канал.</span></label></div>
        <label class="f"><span class="l">Назва каналу у вашому Discord</span><input name="name" maxlength="80" value="${esc(t?.name ?? c.name)}"></label>
        <label class="check"><input type="checkbox" data-auto${t?.auto === false ? '' : ' checked'}><span>Дублювати сюди кожен документ одразу після підписання</span></label>
        ${types.length > 1 ? `<details class="more"${t?.types.length ? ' open' : ''}><summary>Лише певні документи</summary><div>${types.map((k) => `<label class="check"><input type="checkbox" data-type="${esc(k)}"${t?.types.includes(k) ? ' checked' : ''}><span>${esc(typeTitle(k))}</span></label>`).join('')}<p class="small muted">Нічого не позначено — усі. Так один канал застосунку можна розвести на кілька каналів Discord.</p></div></details>` : ''}
        ${t ? `<div class="row" style="margin-top:14px"><button type="button" class="btn sm" data-check>Перевірити зв’язок</button><button type="button" class="btn sm ghost" data-another>${UI.icon('plus')}Ще один канал Discord</button><button type="button" class="btn sm ghost bad" data-off>${UI.icon('bin')}Відключити</button></div>` : ''}`,
      onOpen: (b, close) => {
        $('[data-login]', b).onclick = async () => {
          const n = (attempt += 1);
          const who = $('[data-who]', b);
          who.textContent = 'Чекаю на вибір каналу у браузері…';
          const r = await UI.ask('discordLogin');
          if (n !== attempt || !b.isConnected) return;
          who.textContent = r.ok ? 'Канал обрано.' : r.error;
          if (r.ok) { ref = r.value.ref; $('[name=url]', b).value = ''; }
        };
        if (!t) return;
        $('[data-check]', b).onclick = async () => { if (await UI.call('checkTarget', { target: t.id })) UI.toast('Працює: канал приймає документи.'); };
        $('[data-another]', b).onclick = async () => { close(false); if (await UI.connect(c)) UI.redraw(); };
        $('[data-off]', b).onclick = async () => {
          if (!(await UI.confirm('Відключити канал?', 'Нові документи туди більше не йтимуть. Уже надіслані повідомлення лишаться.', 'Відключити', true))) return;
          if ((await UI.call('removeRow', { list: 'targets', id: t.id })) !== undefined) { removed = true; close(true); }
        };
      },
      onOk: async (b) => {
        const url = $('[name=url]', b).value.trim();
        const r = await UI.call('saveTarget', { id: t?.id, kind: 'webhook', channel: c.key, auto: $('[data-auto]', b).checked, name: $('[name=name]', b).value.replace(/^#\s*/, ''), url, ref: url ? '' : ref, text: '', thread: '', on: true, author: t?.author ?? '', avatar: t?.avatar ?? '', types: $$('[data-type]:checked', b).map((x) => x.dataset.type) });
        return Boolean(r);
      },
    });
    if (ok && !removed) UI.toast(t ? 'Збережено.' : 'Канал підключено. Нові документи з’являтимуться там самі.');
    return ok;
  };
})();
