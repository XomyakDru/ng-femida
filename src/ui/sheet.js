/* Викликає exporter.js: draw(doc) — скільки вийшло аркушів, rect(i) — де на сторінці починається аркуш */
(() => {
  const root = document.getElementById('r');
  const frame = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 400); });
  window.draw = async (doc) => {
    root.innerHTML = Paper.paper(doc);
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
    Paper.show(root, doc);
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
    await frame();
    return document.querySelectorAll('article.sheet').length;
  };
  window.rect = (i) => {
    const r = document.querySelectorAll('article.sheet')[i].getBoundingClientRect();
    return { y: r.top + window.scrollY };
  };
})();
