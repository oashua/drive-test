(() => {
'use strict';

const VER = 'v4';
const LBL = 'ABCD';
const TYPE = { 1: '判断', 2: '单选', 3: '多选' };
const TYPECLS = { 1: 'judge', 2: 'single', 3: 'multi' };
const MODE = { order: '顺序练习', random: '随机练习', recite: '背题模式', wrong: '错题本', fav: '我的收藏' };
const SUBJ = { k1: '科目一', k4: '科目四', all: '全题库' };

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (s) => String(s).split('').sort().join('');
const ansText = (a) => a.split('').map((n) => LBL[Number(n) - 1]).join('');
const shuffle = (arr) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

// ---------- localStorage ----------
const KEY = 'dt.v1';
const DEFAULTS = () => ({ progress: {}, favs: [], wrong: {}, settings: { autoNext: false } });
const S = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s && typeof s === 'object' ? Object.assign(DEFAULTS(), s) : DEFAULTS();
  } catch {
    return DEFAULTS();
  }
})();
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
const isFav = (id) => S.favs.includes(id);
const toggleFav = (id) => {
  S.favs = isFav(id) ? S.favs.filter((x) => x !== id) : [...S.favs, id];
  save();
};

// ---------- data ----------
const cache = {};
const getJSON = (p) => (cache[p] ||= fetch(p).then((r) => {
  if (!r.ok) throw new Error(p);
  return r.json();
}));
const manifest = () => getJSON('data/manifest.json');
const allQs = () => getJSON('data/all.json');

async function loadSet(ch) {
  if (ch === 'k1' || ch === 'k4' || ch === 'all') {
    const m = await manifest();
    const cs = m.chapters.filter((c) => ch === 'all' || c.subject === Number(ch[1]));
    return (await Promise.all(cs.map((c) => getJSON(c.file)))).flat();
  }
  return getJSON(`data/${ch}.json`);
}

// ---------- 题目渲染（做题页与专题页共用） ----------
function qBody(q, { picks = new Set(), done = false, readonly = false } = {}) {
  const correct = new Set(q.a.split('').map(Number));
  const opts = q.o.map((text, i) => {
    const n = i + 1;
    let cls = 'opt';
    if (done) {
      if (correct.has(n)) cls += ' right';
      else if (picks.has(n)) cls += ' wrong';
      else cls += ' dim';
    } else if (picks.has(n)) cls += ' sel';
    return readonly
      ? `<div class="${cls.replace('opt', 'opt ro')}"><span class="k">${LBL[i]}</span><span class="v">${esc(text)}</span></div>`
      : `<button type="button" class="${cls}" data-n="${n}"><span class="k">${LBL[i]}</span><span class="v">${esc(text)}</span></button>`;
  }).join('');
  const img = q.i ? `<img class="qimg" src="${esc(q.i)}" alt="题图" loading="lazy">` : '';
  return `${img}<p class="qtext">${esc(q.q)}</p><div class="opts">${opts}</div>`;
}

function explainHTML(q, ok) {
  const blocks = [];
  if (ok === true) blocks.push('<div class="verdict ok"><span class="dot">✓</span>答对了</div>');
  if (ok === false) blocks.push(`<div class="verdict bad"><span class="dot">✗</span>答错了<small>正确答案 ${ansText(q.a)}</small></div>`);
  blocks.push(`<div class="exp-block"><b>答案</b><p>${ansText(q.a)}</p></div>`);
  if (q.e) blocks.push(`<div class="exp-block"><b>解析</b><p>${esc(q.e)}</p></div>`);
  if (q.k) blocks.push(`<div class="exp-block tip"><b>技巧</b><p>${esc(q.k)}</p></div>`);
  return `<div class="explain">${blocks.join('')}</div>`;
}

const emptyHTML = (msg, link = 'index.html', text = '返回首页') =>
  `<div class="empty"><p>${esc(msg)}</p><a class="btn" href="${link}">${text}</a></div>`;

// ---------- 首页 ----------
async function initHome() {
  const [m, t] = await Promise.all([manifest(), getJSON('data/topics.json')]);
  const st = m.stats;
  $('#stats').innerHTML = [
    [st.total, '道题目'], [m.chapters.length, '个章节'], [t.topics.length, '个专题'], [st.withImage, '张题图'],
  ].map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('');

  $('#topics').innerHTML = t.topics.map((x) => `
    <a class="topic-card" href="topic.html?t=${x.id}">
      <span class="arrow">›</span><div class="em">${x.em}</div>
      <b>${esc(x.title)}</b><small>${esc(x.desc)}</small>
    </a>`).join('');
  $('.sec-head a[href^="topics.html"]').textContent = `全部 ${t.topics.length} 个 ›`;

  for (const km of [1, 4]) {
    const cs = m.chapters.filter((c) => c.subject === km);
    const n = cs.reduce((a, c) => a + c.count, 0);
    const rows = cs.map((c) => {
      const p = S.progress[c.key];
      const done = p ? Object.keys(p.answers || {}).length : 0;
      const pct = Math.round((done / c.count) * 100);
      return `<a class="chapter" href="practice.html?ch=${c.key}&mode=order">
        <span class="idx">${c.key.slice(3)}</span>
        <span class="meta"><b>${esc(c.title)}</b>
          <span class="bar"><i style="width:${pct}%"></i></span></span>
        <span class="pct">${pct ? pct + '%' : c.count + ' 题'}</span>
      </a>`;
    }).join('');
    $('#chapters').insertAdjacentHTML('beforeend',
      `<div class="group"><b>科目${km === 1 ? '一' : '四'}</b><span>${n} 题</span>
        <a href="practice.html?ch=k${km}&mode=random">随机练习 ›</a></div>${rows}`);
  }

  const wrong = Object.keys(S.wrong).length;
  $('#wrong-count').textContent = wrong ? `${wrong} 题` : '暂无';
  $('#fav-count').textContent = S.favs.length ? `${S.favs.length} 题` : '暂无';
}

// ---------- 做题页 ----------
async function initPractice() {
  const P = new URLSearchParams(location.search);
  const ch = P.get('ch') || 'k1';
  const mode = MODE[P.get('mode')] ? P.get('mode') : 'order';
  const m = await manifest();
  const isChapter = m.chapters.some((c) => c.key === ch);
  if (!isChapter && !SUBJ[ch]) {
    $('#view').innerHTML = emptyHTML('没有这个章节');
    return;
  }
  const title = isChapter ? m.chapters.find((c) => c.key === ch).title : SUBJ[ch];
  $('#title').textContent = title;
  $('#sub').textContent = MODE[mode];
  document.title = `${title} · ${MODE[mode]}`;
  $('#modes').innerHTML = ['order', 'random', 'recite']
    .map((x) => `<a href="practice.html?ch=${ch}&mode=${x}" class="${x === mode ? 'on' : ''}">${MODE[x]}</a>`).join('')
    + (isChapter ? '' : `<a href="practice.html?ch=${ch}&mode=wrong" class="${mode === 'wrong' ? 'on' : ''}">错题本</a>
      <a href="practice.html?ch=${ch}&mode=fav" class="${mode === 'fav' ? 'on' : ''}">收藏</a>`);

  let qs = await loadSet(ch);
  if (mode === 'wrong') qs = qs.filter((q) => S.wrong[q.id]);
  if (mode === 'fav') qs = qs.filter((q) => isFav(q.id));
  if (mode === 'random' || mode === 'wrong' || mode === 'fav') qs = shuffle(qs.slice());

  const pg = (mode === 'order' && isChapter) ? (S.progress[ch] ||= { idx: 0, answers: {} }) : null;
  const sess = new Map();
  if (pg) {
    for (const [id, r] of Object.entries(pg.answers)) sess.set(Number(id), { picks: new Set(r.s.split('').map(Number)), done: true, ok: r.ok });
  }
  let i = 0;
  if (pg) i = Math.min(pg.idx, qs.length - 1);

  const view = $('#view');
  const cur = () => sess.get(qs[i].id) || { picks: new Set(), done: false, ok: false };

  function record(st) {
    const q = qs[i];
    st.done = true;
    st.ok = norm([...st.picks].join('')) === norm(q.a);
    sess.set(q.id, st);
    if (pg) {
      pg.answers[q.id] = { s: [...st.picks].join(''), ok: st.ok };
      pg.idx = Math.max(pg.idx, i + 1);
    }
    if (st.ok) delete S.wrong[q.id];
    else S.wrong[q.id] = (S.wrong[q.id] || 0) + 1;
    save();
  }

  function result() {
    const stats = qs.reduce((a, q) => {
      const st = sess.get(q.id);
      if (!st || !st.done) a.skip++;
      else if (st.ok === false) a.bad++;
      else a.ok++;
      return a;
    }, { ok: 0, bad: 0, skip: 0 });
    const answered = stats.ok + stats.bad;
    const pct = answered ? Math.round((stats.ok / answered) * 100) : 0;
    const lines = mode === 'wrong' || mode === 'fav'
      ? `<a class="btn lime block" href="practice.html?ch=${ch}&mode=${mode}">重新载入</a>`
      : `<a class="btn lime block" href="practice.html?ch=${ch}&mode=random">再来一组随机</a>`;
    view.innerHTML = `<div class="result">
        <div class="big ${pct < 90 ? 'bad' : ''}">${pct}<small style="font-size:18px">%</small></div>
        <p>正确 ${stats.ok} · 错误 ${stats.bad} · 未答 ${stats.skip}</p>
        <p>90% 以上为合格</p>
      </div>
      ${stats.bad ? `<a class="btn block" href="practice.html?ch=all&mode=wrong">只练错题</a>` : ''}
      ${lines}
      <a class="btn block" href="index.html">返回首页</a>`;
    window.scrollTo(0, 0);
  }

  function render() {
    if (!qs.length) {
      view.innerHTML = emptyHTML(mode === 'wrong' ? '错题本是空的，答对的题会自动移出' : '这里还没有题目',
        'index.html', '去做题');
      return;
    }
    const q = qs[i];
    let st = cur();
    const recite = mode === 'recite';
    if (recite && !st.done) {
      st = { picks: new Set(q.a.split('').map(Number)), done: true, ok: null };
      sess.set(q.id, st);
    }
    const fav = isFav(q.id);
    const last = i === qs.length - 1;
    view.innerHTML = `
      <div class="progress-row">
        <div class="track"><i style="width:${Math.round(((i + (st.done ? 1 : 0)) / qs.length) * 100)}%"></i></div>
        <span>${i + 1} / ${qs.length}</span>
      </div>
      <div class="qcard">
        <div class="qmeta">
          <span class="tag ${TYPECLS[q.t]}">${TYPE[q.t]}</span>
          <span class="no">#${q.id}</span>
          <span class="spacer"></span>
          <button type="button" class="icon-btn" data-fav aria-label="收藏">${fav ? '★' : '☆'}</button>
        </div>
        <div class="qmain">${qBody(q, st)}</div>
        ${st.done ? explainHTML(q, st.ok) + `
          <div class="navrow">
            ${i > 0 ? '<button type="button" class="btn" data-go="-1">上一题</button>' : ''}
            <button type="button" class="btn primary" data-go="1">${last ? '查看结果' : '下一题'}</button>
          </div>`
        : q.t === 3 ? '<button type="button" class="btn primary block" data-submit disabled>确定</button>' : ''}
      </div>
      <div class="navrow">
        <button type="button" class="btn" data-go="-1" ${i === 0 ? 'disabled' : ''}>‹ 上一题</button>
        <button type="button" class="btn" data-sheet>题号面板</button>
        <button type="button" class="btn" data-go="1" ${last ? 'disabled' : ''}>下一题 ›</button>
      </div>`;
  }

  function go(d) {
    const n = i + d;
    if (n < 0 || n >= qs.length) return;
    i = n;
    if (pg) { pg.idx = Math.max(pg.idx, i); save(); }
    render();
    window.scrollTo(0, 0);
  }

  function openSheet() {
    $('#scrim').hidden = false;
    $('#sheet').hidden = false;
    $('#qgrid').innerHTML = qs.map((q, k) => {
      const st = sess.get(q.id);
      const cls = [k === i ? 'cur' : '', st && st.done ? (st.ok ? 'ok' : 'bad') : ''].join(' ');
      return `<button type="button" class="${cls}" data-jump="${k}">${k + 1}</button>`;
    }).join('');
    $('#autonext').checked = !!S.settings.autoNext;
  }
  const closeSheet = () => { $('#scrim').hidden = true; $('#sheet').hidden = true; };

  document.querySelector('[data-sheet]')?.addEventListener('click', openSheet);
  view.addEventListener('click', (e) => {
    const o = e.target.closest('[data-n]');
    if (o) {
      const st = cur();
      if (st.done) return;
      const n = Number(o.dataset.n);
      st.picks.has(n) ? st.picks.delete(n) : st.picks.add(n);
      if (qs[i].t !== 3) { record(st); render(); return; }
      const b = $('[data-submit]', view);
      b.disabled = st.picks.size < 1;
      o.classList.toggle('sel');
      return;
    }
    if (e.target.closest('[data-submit]')) { record(cur()); render(); return; }
    if (e.target.closest('[data-fav]')) {
      toggleFav(qs[i].id);
      $('[data-fav]', view).textContent = isFav(qs[i].id) ? '★' : '☆';
      return;
    }
    const g = e.target.closest('[data-go]');
    if (g) {
      if (Number(g.dataset.go) === 1 && i === qs.length - 1 && cur().done) { result(); return; }
      go(Number(g.dataset.go));
    }
  });
  $('#qgrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-jump]');
    if (!b) return;
    i = Number(b.dataset.jump);
    if (pg) { pg.idx = Math.max(pg.idx, i); save(); }
    closeSheet();
    render();
    window.scrollTo(0, 0);
  });
  $('#autonext').addEventListener('change', (e) => { S.settings.autoNext = e.target.checked; save(); });
  $('#scrim').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => {
    if (!$('#sheet').hidden) { if (e.key === 'Escape') closeSheet(); return; }
    if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const st = cur();
    if (st.done) {
      if (e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); i === qs.length - 1 ? result() : go(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      return;
    }
    const n = Number(e.key);
    if (n >= 1 && n <= qs[i].o.length) {
      const b = $(`[data-n="${n}"]`, view);
      if (b) b.click();
    }
    if (e.key === 'Enter' && qs[i].t === 3) { e.preventDefault(); const b = $('[data-submit]', view); if (b && !b.disabled) b.click(); }
  });

  render();
  if (pg && pg.idx >= qs.length && Object.keys(pg.answers).length >= qs.length) {
    view.insertAdjacentHTML('afterbegin',
      `<div class="donebar">本章已全部做完 <a href="practice.html?ch=${ch}&mode=random">随机再练</a> ·
       <button type="button" class="linkbtn" data-showresult>查看结果</button></div>`);
    $('[data-showresult]').addEventListener('click', result);
  }
}

// ---------- 专题 ----------
async function initTopics() {
  const t = await getJSON('data/topics.json');
  $('#topics').innerHTML = t.topics.map((x) => `
    <a class="topic-card" href="topic.html?t=${x.id}">
      <span class="arrow">›</span><div class="em">${x.em}</div>
      <b>${esc(x.title)}</b><small>${esc(x.desc)}</small>
    </a>`).join('');
}

async function initTopic() {
  const id = new URLSearchParams(location.search).get('t');
  const [t, all] = await Promise.all([getJSON('data/topics.json'), allQs()]);
  const tp = t.topics.find((x) => x.id === (id === 'fine' ? 'score' : id)) || t.topics[0];
  document.title = `${tp.title} · 专题速记`;
  $('.topic-hero').innerHTML = `<div class="em">${tp.em}</div><h1>${esc(tp.title)}</h1><p>${esc(tp.desc)}</p>`;
  const byId = new Map(all.map((q) => [q.id, q]));
  const seen = new Set();
  const used = new Set();
  $('#cards').innerHTML = tp.cards.map((c, k) => {
    const qids = c.qids.filter((x) => byId.has(x));
    const rows = qids.filter((x) => !seen.has(x) && seen.add(x)).map((x) => {
      used.add(x);
      const q = byId.get(x);
      return `<details class="qrow" id="q-${x}">
        <summary><span class="qn">#${x} · ${TYPE[q.t]}</span><span class="qt">${esc(q.q)}</span><span class="qa">${ansText(q.a)}</span></summary>
        <div class="body">
          ${q.i ? `<img class="img qimg" src="${esc(q.i)}" loading="lazy" alt="题图">` : ''}
          <div class="opts">${q.o.map((o, i) => `<div class="${q.a.includes(String(i + 1)) ? 'on' : ''}">${LBL[i]} ${esc(o)}</div>`).join('')}</div>
          <div class="exp">${esc(q.e)}${q.k ? `<br><b>技巧：</b>${esc(q.k)}` : ''}</div>
        </div></details>`;
    }).join('');
    return `<section class="kcard" id="c-${k}">
      <h3><span class="n">${k + 1}</span>${esc(c.h)}</h3>
      ${c.items?.length ? `<ul>${c.items.map((it) => `<li>${esc(it)}</li>`).join('')}</ul>` : ''}
      ${c.tip ? `<div class="mnem"><b>速记</b>　${esc(c.tip)}</div>` : ''}
      ${qids.length ? `<div class="qref">${qids.map((x) => `<button type="button" data-open="${x}">真题 #${x}</button>`).join('')}</div>` : ''}
      <div class="qlist">${rows}</div>
    </section>`;
  }).join('');
  const uniq = used.size;
  $('#tp-meta').textContent = `${tp.cards.length} 张知识卡 · ${uniq} 道真题`;
  $('#toc').innerHTML = tp.cards.map((c, k) =>
    `<a href="#c-${k}">${k + 1} ${esc(c.h.length > 10 ? c.h.slice(0, 10) + '…' : c.h)}</a>`).join('');
  $('#expand').addEventListener('click', () => {
    const anyClosed = [...document.querySelectorAll('.qrow')].some((d) => !d.open);
    document.querySelectorAll('.qrow').forEach((d) => { d.open = anyClosed; });
  });
  $('#cards').addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]');
    if (!b) return;
    const d = document.getElementById(`q-${b.dataset.open}`);
    if (!d) return;
    d.open = true;
    d.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}

// ---------- 更新检查 ----------
async function checkUpdate(manual) {
  const el = $('#status');
  try {
    const r = await fetch('./version.txt?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error();
    const v = (await r.text()).trim();
    if (/^v\d+$/.test(v) && v !== VER) { location.replace('./?v=' + v); return; }
    if (manual && el) el.textContent = '当前已是最新版本';
  } catch {
    if (el) el.textContent = '暂时无法检查更新';
  }
}
$('#check')?.addEventListener('click', () => checkUpdate(true));
if ($('#status')) {
  setInterval(() => { if (!document.hidden) checkUpdate(false); }, 45000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(false); });
}

// ---------- 分发 ----------
const init = { home: initHome, practice: initPractice, topics: initTopics, topic: initTopic }[document.body.dataset.page];
init?.().catch((err) => {
  console.error(err);
  const v = $('#view') || $('#cards') || $('#chapters');
  if (v) v.innerHTML = emptyHTML('加载失败，请检查网络后刷新');
});
})();
