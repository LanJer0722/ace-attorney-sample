'use strict';

const KEY = 'aa-six-full-v1';
const SEARCH_PAGE_SIZE = 20;
const TYPE_LABEL = { game: '游戏', case: '案件', section: '阶段', step: '步骤' };
const TYPE_WEIGHT = { game: 30, case: 24, section: 14, step: 0 };

const main = document.getElementById('main');
const nav = document.getElementById('game-nav');
const fontBtn = document.getElementById('font-size');
const statusEl = document.getElementById('save-status');
const searchEl = document.getElementById('search');
const searchInput = document.getElementById('search-input');
const searchClear = document.getElementById('search-clear');
const panel = document.getElementById('search-results');

let store = { route: 'home', positions: {}, large: false, lastCase: null };
let storageOK = true;
let ready = false;
let renderToken = 0;

try {
  const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (raw && typeof raw === 'object') {
    store = {
      route: typeof raw.route === 'string' && raw.route ? raw.route : 'home',
      positions: raw.positions && typeof raw.positions === 'object' ? raw.positions : {},
      large: raw.large === true,
      lastCase: typeof raw.lastCase === 'string' && raw.lastCase ? raw.lastCase : null
    };
  }
  localStorage.setItem(KEY, JSON.stringify(store));
} catch (error) {
  storageOK = false;
  statusEl.textContent = '浏览器未允许保存';
}

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

function esc(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function rich(value) {
  return esc(value).replace(/【/g, '<strong class="evidence">【').replace(/】/g, '】</strong>');
}

function save() {
  if (!storageOK) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch (error) {
    storageOK = false;
    statusEl.textContent = '浏览器未允许保存';
  }
}

function applyFont() {
  document.body.classList.toggle('large-text', store.large);
  fontBtn.setAttribute('aria-pressed', String(store.large));
}

function getGameByRoute(route) {
  if (typeof route !== 'string' || !route.startsWith('game-')) return null;
  const id = route.slice(5);
  return GAMES.find(g => String(g.id) === id) || null;
}

function getCase(route) {
  if (typeof route !== 'string' || !route.startsWith('case-')) return null;
  const rest = route.slice(5);
  for (const g of GAMES) {
    const prefix = g.id + '-';
    if (rest.startsWith(prefix)) {
      const cid = rest.slice(prefix.length);
      const c = g.cases.find(x => String(x.id) === cid);
      if (c) return { g, c };
    }
  }
  return null;
}

function validRoute(route) {
  return route === 'home' || !!getCase(route) || !!getGameByRoute(route);
}

function updateNav(activeGame) {
  nav.querySelectorAll('a').forEach(a => {
    const on = !!activeGame && a.dataset.game === String(activeGame.id);
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

function footer() {
  return '<footer>游戏攻略 · 文字与图文通关攻略<br>内容依据第三方资料整理，尚未逐段实机通关验证，各篇附资料来源。浏览记录仅保存在当前浏览器，清理数据、无痕模式或移动文件可能导致记录丢失。</footer>';
}

function gameCard(g, index) {
  return '<a class="game-card" href="#game-' + esc(g.id) + '">'
    + '<span class="game-index" aria-hidden="true">' + String(index + 1).padStart(2, '0') + '</span>'
    + '<span class="game-main"><strong class="game-title">' + esc(g.title) + '</strong>'
    + (g.subtitle ? '<span class="game-subtitle">' + esc(g.subtitle) + '</span>' : '')
    + '</span>'
    + '<span class="game-meta">' + (g.format === 'illustrated' ? g.cases.length + ' 篇图文' : g.cases.length + ' 个案件') + '</span>'
    + '<span class="arrow" aria-hidden="true">→</span>'
    + '</a>';
}

function home() {
  const last = getCase(store.lastCase);
  return '<h1 class="sr-only">游戏攻略</h1>'
    + '<div class="home">'
    + '<div class="game-list">' + GAMES.map(gameCard).join('') + '</div>'
    + (last ? '<a class="resume" href="#' + esc(store.lastCase) + '"><small>上次读到</small><strong>' + esc(last.g.title) + ' · ' + esc(last.c.title) + '</strong><span class="resume-go">继续阅读 →</span></a>' : '')
    + '<div class="notice">站内既有纯文字攻略，也有图文攻略，均直接展示通关操作与答案，含完整剧透。可在页面上方按游戏、章节、道具、机关或步骤关键词搜索，阅读位置会自动保存在当前浏览器。</div>'
    + footer()
    + '</div>';
}

function caseRows(g) {
  const illustrated = g.format === 'illustrated';
  return '<ol class="case-list">' + g.cases.map(c =>
    '<li><a class="case-row" href="#case-' + esc(g.id) + '-' + esc(c.id) + '">'
    + '<span class="case-no">' + (illustrated ? '第 ' + esc(c.id) + ' 章' : (c.special ? '特别篇' : '第 ' + esc(c.id) + ' 话')) + '</span>'
    + '<span class="case-info"><strong>' + esc(c.title) + '</strong><small>' + esc(illustrated ? (c.subtitle || '图文流程攻略') : '调查 / 法庭 · 详细通关流程') + '</small></span>'
    + '<span class="badge">' + (illustrated ? '图文攻略' : '文字攻略') + '</span><span class="arrow" aria-hidden="true">→</span>'
    + '</a></li>').join('') + '</ol>';
}

function gamePage(g) {
  const illustrated = g.format === 'illustrated';
  const lead = illustrated
    ? (g.subtitle ? esc(g.subtitle) + '。' : '') + '本篇为图文攻略，共 ' + g.cases.length + ' 个章节，按攻略顺序排列。选择章节开始阅读。'
    : esc(g.subtitle) + (g.subtitle ? '。' : '') + '共 ' + g.cases.length + ' 个案件，按游戏目录顺序排列。选择案件开始阅读。';
  return '<div class="page">'
    + '<nav class="crumb" aria-label="面包屑"><a href="#home">全部游戏</a> / ' + esc(g.title) + '</nav>'
    + '<div class="eyebrow">游戏攻略</div>'
    + '<h1>' + esc(g.title) + '</h1>'
    + '<p class="lead">' + lead + '</p>'
    + '<div class="section-heading"><h2>' + (illustrated ? '章节目录' : '案件目录') + '</h2><span>' + g.cases.length + (illustrated ? ' 篇图文攻略' : ' 篇文字攻略') + '</span></div>'
    + caseRows(g)
    + footer()
    + '</div>';
}

function casePage(g, c) {
  const route = 'case-' + g.id + '-' + c.id;
  const body = (CONTENT[g.id]?.cases || []).find(x => String(x.id) === String(c.id));
  if (!body) {
    return '<div class="page"><h1>' + esc(c.title) + '</h1><p>此案内容未能加载，请返回游戏目录。</p><p><a href="#game-' + esc(g.id) + '">← 返回 ' + esc(g.title) + '</a></p>' + footer() + '</div>';
  }
  if (g.format === 'illustrated') return illustratedCasePage(g, c, body);
  const index = g.cases.findIndex(x => String(x.id) === String(c.id));
  const prev = g.cases[index - 1];
  const next = g.cases[index + 1];
  const cardCount = body.sections.reduce((sum, s) => sum + s.cards.length, 0);
  const eyebrow = (g.title + ' ' + (c.special ? '特别篇' : '第 ' + c.id + ' 话') + ' · 纯文字攻略').toUpperCase();
  let stepNo = 0;

  const chapters = body.sections.map((s, si) => {
    const num = String(si + 1).padStart(2, '0');
    const cards = s.cards.map(card => {
      stepNo++;
      const no = String(stepNo).padStart(3, '0');
      const steps = card.steps.map(step => '<li>' + rich(step) + '</li>').join('');
      return '<article class="step" id="step-' + stepNo + '">'
        + '<div class="step-number">STEP ' + no + '</div>'
        + (card.place ? '<div class="place">' + esc(card.place) + '</div>' : '')
        + '<h3>' + esc(card.title) + '</h3>'
        + (card.quote ? '<div class="testimony"><strong>证言：</strong>' + rich(card.quote) + '</div>' : '')
        + '<ol>' + steps + '</ol>'
        + (card.answer ? '<div class="answer">答案：' + rich(card.answer) + '</div>' : '')
        + (card.gain ? '<div class="gain"><strong>获得：</strong>' + rich(card.gain) + '</div>' : '')
        + (card.note ? '<div class="step-note">注意：' + rich(card.note) + '</div>' : '')
        + '</article>';
    }).join('');
    return '<section class="chapter" id="chapter-' + (si + 1) + '">'
      + '<header class="chapter-head"><span class="num">' + num + '</span><h2>' + esc(s.title) + '</h2><small>' + s.cards.length + ' 个操作小节 · ' + esc(s.type) + '</small></header>'
      + cards
      + '</section>';
  }).join('');

  const chapterLinks = '<nav class="chapter-links" aria-label="本章目录">'
    + body.sections.map((s, si) => '<a href="#' + route + '~chapter-' + (si + 1) + '"><span>' + String(si + 1).padStart(2, '0') + '</span> ' + esc(s.title) + '</a>').join('')
    + '<a href="#' + route + '~case-sources">资料来源</a></nav>';

  const sources = '<section class="case-sources" id="case-sources"><h2>资料来源</h2><ol>'
    + body.sources.map(s => '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + '</a><div class="source-meta">' + esc(s.url) + '</div></li>').join('')
    + '</ol></section>';

  const prevLink = prev ? '<a href="#case-' + esc(g.id) + '-' + esc(prev.id) + '">← ' + esc(prev.title) + '</a>' : '<a href="#game-' + esc(g.id) + '">← 返回游戏目录</a>';
  const nextLink = next ? '<a href="#case-' + esc(g.id) + '-' + esc(next.id) + '">' + esc(next.title) + ' →</a>' : '<a href="#game-' + esc(g.id) + '">返回游戏目录 →</a>';

  return '<div class="page">'
    + '<nav class="crumb" aria-label="面包屑"><a href="#home">全部游戏</a> / <a href="#game-' + esc(g.id) + '">' + esc(g.title) + '</a> / ' + esc(c.title) + '</nav>'
    + '<div class="eyebrow">' + esc(eyebrow) + '</div>'
    + '<h1>' + esc(c.title) + '</h1>'
    + '<p class="lead">按顺序完成调查、追问与举证。直接展示通关操作与答案，包含全案剧透。</p>'
    + '<div class="case-tags"><span>' + body.sections.length + ' 个阶段</span><span>' + cardCount + ' 个操作小节</span><span>' + (storageOK ? '自动保存阅读位置' : '浏览器未允许保存') + '</span></div>'
    + (body.limitations ? '<div class="notice">' + rich(body.limitations) + '</div>' : '')
    + chapterLinks
    + chapters
    + sources
    + '<nav class="pagination" aria-label="案件翻页">' + prevLink + nextLink + '</nav>'
    + footer()
    + '</div>';
}

function imageHtml(image, eager) {
  const src = IMAGES[image.src];
  if (!src) return '';
  return '<img src="' + src + '" alt="' + esc(image.alt) + '" width="640" height="427" loading="' + (eager ? 'eager' : 'lazy') + '" decoding="async">';
}

function illustratedCasePage(g, c, body) {
  const route = 'case-' + g.id + '-' + c.id;
  const index = g.cases.findIndex(x => String(x.id) === String(c.id));
  const prev = g.cases[index - 1];
  const next = g.cases[index + 1];
  const cardCount = body.sections.reduce((sum, s) => sum + s.cards.length, 0);
  const imageCount = (body.cover ? 1 : 0) + body.sections.reduce((sum, s) => sum + s.cards.reduce((n, card) => n + (card.images ? card.images.length : 0), 0), 0);
  const eyebrow = (g.title + ' · ' + (c.subtitle || '图文攻略')).toUpperCase();
  let stepNo = 0;

  const chapters = body.sections.map((s, si) => {
    const num = String(si + 1).padStart(2, '0');
    const cards = s.cards.map(card => {
      stepNo++;
      const no = String(stepNo).padStart(3, '0');
      const steps = card.steps.map(step => '<li>' + rich(step) + '</li>').join('');
      const images = (card.images || []).filter(image => IMAGES[image.src]);
      const gallery = images.length
        ? '<div class="guide-gallery' + (images.length === 1 ? ' is-single' : '') + '">' + images.map(image =>
            '<figure class="guide-shot">' + imageHtml(image, false)
            + (image.caption ? '<figcaption>' + esc(image.caption) + '</figcaption>' : '') + '</figure>').join('') + '</div>'
        : '';
      return '<article class="step guide-step" id="step-' + stepNo + '">'
        + '<div class="step-number">STEP ' + no + '</div>'
        + (card.place ? '<div class="place">' + esc(card.place) + '</div>' : '')
        + '<h3>' + esc(card.title) + '</h3>'
        + gallery
        + '<ol>' + steps + '</ol>'
        + (card.gain ? '<div class="gain"><strong>获得：</strong>' + rich(card.gain) + '</div>' : '')
        + (card.note ? '<div class="step-note">注意：' + rich(card.note) + '</div>' : '')
        + '</article>';
    }).join('');
    return '<section class="chapter" id="chapter-' + (si + 1) + '">'
      + '<header class="chapter-head"><span class="num">' + num + '</span><h2>' + esc(s.title) + '</h2><small>' + s.cards.length + ' 个操作小节 · ' + esc(s.type) + '</small></header>'
      + cards
      + '</section>';
  }).join('');

  const cover = body.cover
    ? '<figure class="guide-cover">' + imageHtml(body.cover, true)
      + (body.cover.caption ? '<figcaption>' + esc(body.cover.caption) + '</figcaption>' : '') + '</figure>'
    : '';
  const chapterLinks = '<nav class="chapter-links" aria-label="章节导航">'
    + body.sections.map((s, si) => '<a href="#' + route + '~chapter-' + (si + 1) + '"><span>' + String(si + 1).padStart(2, '0') + '</span> ' + esc(s.title) + '</a>').join('')
    + '<a href="#' + route + '~case-sources">资料来源</a></nav>';
  const sources = '<section class="case-sources" id="case-sources"><h2>资料来源</h2><ol>'
    + body.sources.map(s => '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + '</a><div class="source-meta">' + esc(s.url) + '</div></li>').join('')
    + '</ol></section>';
  const prevLink = prev ? '<a href="#case-' + esc(g.id) + '-' + esc(prev.id) + '">← ' + esc(prev.title) + '</a>' : '<a href="#game-' + esc(g.id) + '">← 返回游戏目录</a>';
  const nextLink = next ? '<a href="#case-' + esc(g.id) + '-' + esc(next.id) + '">' + esc(next.title) + ' →</a>' : '<a href="#game-' + esc(g.id) + '">返回游戏目录 →</a>';

  return '<div class="page guide-page">'
    + '<nav class="crumb" aria-label="面包屑"><a href="#home">全部游戏</a> / <a href="#game-' + esc(g.id) + '">' + esc(g.title) + '</a> / ' + esc(c.title) + '</nav>'
    + '<div class="eyebrow">' + esc(eyebrow) + '</div>'
    + '<h1>' + esc(c.title) + '</h1>'
    + (body.subtitle ? '<p class="guide-subtitle">' + esc(body.subtitle) + '</p>' : '')
    + (body.intro ? '<p class="lead guide-lead">' + esc(body.intro) + '</p>' : '')
    + '<div class="case-tags"><span>' + body.sections.length + ' 个阶段</span><span>' + cardCount + ' 个操作小节</span><span>' + imageCount + ' 张实机截图</span><span>' + (storageOK ? '自动保存阅读位置' : '浏览器未允许保存') + '</span></div>'
    + cover
    + (body.limitations ? '<div class="notice guide-notice">' + rich(body.limitations) + '</div>' : '')
    + chapterLinks
    + chapters
    + sources
    + '<nav class="pagination" aria-label="章节翻页">' + prevLink + nextLink + '</nav>'
    + footer()
    + '</div>';
}

function renderNav() {
  nav.innerHTML = GAMES.map(g => '<a href="#game-' + esc(g.id) + '" data-game="' + esc(g.id) + '">' + esc(g.title) + '</a>').join('');
}

function remember() {
  if (!ready) return;
  const route = store.route;
  if (!route || route === 'home') return;
  let anchor = null;
  let offset = 0;
  const steps = main.querySelectorAll('.step[id]');
  for (const el of steps) {
    const rect = el.getBoundingClientRect();
    if (rect.top <= 180) { anchor = el.id; offset = rect.top; } else break;
  }
  store.positions[route] = { y: scrollY, width: innerWidth, anchor, offset, ratio: document.documentElement.scrollHeight > 0 ? scrollY / document.documentElement.scrollHeight : 0 };
}

function restorePosition(pos) {
  if (!pos) return 0;
  if (pos.anchor && Math.abs(innerWidth - (pos.width || 0)) > 2) {
    const el = document.getElementById(pos.anchor);
    if (el) return Math.max(0, el.getBoundingClientRect().top + scrollY - (pos.offset || 0));
  }
  return pos.y || 0;
}

async function render() {
  remember();
  ready = false;
  document.documentElement.dataset.ready = 'false';
  const token = ++renderToken;
  let [route, section] = location.hash.slice(1).split('~');
  if (!route) route = validRoute(store.route) ? store.route : 'home';
  if (!validRoute(route)) route = 'home';
  store.route = route;

  const found = getCase(route);
  const game = found ? null : getGameByRoute(route);
  if (found) store.lastCase = route;
  document.body.classList.toggle('case-reading', !!found);
  main.innerHTML = route === 'home' ? home() : found ? casePage(found.g, found.c) : gamePage(game);
  updateNav(found ? found.g : game);
  document.title = found ? found.c.title + ' · 游戏攻略' : game ? game.title + ' · 游戏攻略' : '游戏攻略';
  applyFont();
  save();
  closeSearch();

  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (token !== renderToken) return;

  const target = section ? document.getElementById(section) : null;
  if (target) target.scrollIntoView();
  else scrollTo(0, restorePosition(store.positions[route]));

  ready = true;
  document.documentElement.dataset.route = route;
  document.documentElement.dataset.hash = location.hash.slice(1);
  document.documentElement.dataset.ready = 'true';
}

/* ============================================================
   关键词搜索：游戏 / 案件 / 阶段 / 操作小节，逐字中文索引
   ============================================================ */

function normalizeWithMap(raw) {
  const source = String(raw ?? '');
  let text = '';
  const map = [];
  const mapEnd = [];
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (/\s/.test(ch)) continue;
    const normalized = ch.normalize('NFKC').toLowerCase();
    for (let j = 0; j < normalized.length; j++) {
      text += normalized[j];
      map.push(i);
      mapEnd.push(i + 1);
    }
  }
  return { text, map, mapEnd };
}

function normalizeQuery(raw) {
  return String(raw ?? '').normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean).map(term => term.replace(/\s+/g, ''));
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let from = 0;
  while (count < 100) {
    const index = haystack.indexOf(needle, from);
    if (index === -1) break;
    count++;
    from = index + needle.length;
  }
  return count;
}

let searchIndex = null;

function getSearchIndex() {
  if (searchIndex) return searchIndex;
  const entries = [];
  let order = 0;
  const add = entry => {
    entry.titleNorm = normalizeWithMap(entry.title);
    entry.fields = entry.fields
      .filter(field => field.text !== undefined && field.text !== null && String(field.text).trim())
      .map(field => {
        const text = String(field.text);
        return { label: field.label || '', text, norm: normalizeWithMap(text) };
      });
    entry.contentNorm = entry.titleNorm.text + '\u0001' + entry.fields.map(field => field.norm.text).join('\u0001');
    entry.contextNorm = normalizeWithMap(entry.context).text;
    entry.fullNorm = entry.contentNorm + '\u0001' + entry.contextNorm;
    entry.order = order++;
    entries.push(entry);
  };

  for (const g of GAMES) {
    const illustrated = g.format === 'illustrated';
    add({
      type: 'game', title: g.title, context: '游戏', href: '#game-' + g.id,
      fields: [{ label: '简介', text: g.subtitle || '' }, { label: '收录', text: '共 ' + g.cases.length + (illustrated ? ' 个章节' : ' 个案件') }]
    });
    const guide = CONTENT[g.id];
    if (!guide || !Array.isArray(guide.cases)) continue;
    for (const c of guide.cases) {
      const route = 'case-' + g.id + '-' + c.id;
      const label = illustrated ? '第 ' + c.id + ' 章' : (c.special ? '特别篇' : '第 ' + c.id + ' 话');
      const body = guide.cases.find(x => String(x.id) === String(c.id)) || c;
      const sections = Array.isArray(body.sections) ? body.sections : [];
      const cardCount = sections.reduce((sum, s) => sum + s.cards.length, 0);
      const caseFields = [{ label: '收录', text: '共 ' + sections.length + ' 个阶段 · ' + cardCount + ' 个操作小节' }, { label: '篇章', text: label }];
      if (c.subtitle) caseFields.push({ label: '副标题', text: c.subtitle });
      if (body.intro) caseFields.push({ label: '简介', text: body.intro });
      if (body.cover?.caption) caseFields.push({ label: '封面说明', text: body.cover.caption });
      if (body.cover?.alt) caseFields.push({ label: '封面描述', text: body.cover.alt });
      add({
        type: 'case', title: c.title, context: g.title + ' › ' + label, href: '#' + route,
        kindLabel: illustrated ? '章节' : '案件', fields: caseFields
      });
      let stepNo = 0;
      sections.forEach((s, si) => {
        add({
          type: 'section', title: s.title, context: g.title + ' › ' + c.title, href: '#' + route + '~chapter-' + (si + 1),
          fields: [{ label: '阶段', text: '第 ' + (si + 1) + ' 阶段 · ' + s.type + ' · ' + s.cards.length + ' 个操作小节' }]
        });
        for (const card of s.cards) {
          stepNo++;
          const fields = card.steps.map((text, i) => ({ label: '步骤 ' + (i + 1), text }));
          if (card.answer) fields.push({ label: '答案', text: card.answer });
          if (card.quote) fields.push({ label: '证言要点', text: card.quote });
          if (card.gain) fields.push({ label: illustrated ? '获得' : '获得证物', text: card.gain });
          if (card.note) fields.push({ label: '注意', text: card.note });
          if (card.place) fields.push({ label: '地点', text: card.place });
          for (const image of card.images || []) {
            if (image.caption) fields.push({ label: '图片说明', text: image.caption });
            if (image.alt) fields.push({ label: '图片描述', text: image.alt });
          }
          add({
            type: 'step', title: card.title, context: g.title + ' › ' + c.title + ' › ' + s.title,
            href: '#' + route + '~step-' + stepNo, fields
          });
        }
      });
    }
  }
  searchIndex = entries;
  return entries;
}

function runSearch(raw) {
  const terms = [...new Set(normalizeQuery(raw))].slice(0, 12);
  if (!terms.length) return { terms: [], results: [] };
  const phrase = terms.join('');
  const results = [];
  for (const entry of getSearchIndex()) {
    let inContent = 0;
    for (const term of terms) if (entry.contentNorm.includes(term)) inContent++;
    let contextOnly = false;
    if (inContent !== terms.length) {
      if (terms.length < 2 || inContent === 0) continue;
      if (!terms.every(term => entry.fullNorm.includes(term))) continue;
      contextOnly = true;
    }
    let score = TYPE_WEIGHT[entry.type] || 0;
    for (const term of terms) {
      if (entry.titleNorm.text.includes(term)) {
        score += 120;
        if (entry.titleNorm.text === term) score += 80;
        else if (entry.titleNorm.text.startsWith(term)) score += 24;
      } else if (entry.contentNorm.includes(term)) {
        score += 18;
        let count = 0;
        for (const field of entry.fields) count += countOccurrences(field.norm.text, term);
        score += Math.min(count, 6) * 3;
      } else {
        score += 2;
      }
    }
    if (terms.length > 1 && entry.titleNorm.text.includes(phrase)) score += 60;
    if (contextOnly) score -= 2;
    results.push({ entry, score });
  }
  results.sort((a, b) => b.score - a.score || a.entry.order - b.entry.order);
  return { terms, results: results.map(item => item.entry) };
}

function highlightRaw(raw, terms) {
  const source = String(raw ?? '');
  const normalized = normalizeWithMap(source);
  const ranges = [];
  for (const term of terms) {
    if (!term) continue;
    let from = 0;
    while (ranges.length < 80) {
      const index = normalized.text.indexOf(term, from);
      if (index === -1) break;
      const start = normalized.map[index];
      const end = normalized.mapEnd[index + term.length - 1];
      if (start !== undefined && end !== undefined) ranges.push([start, end]);
      from = index + term.length;
    }
  }
  if (!ranges.length) return esc(source);
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  let html = '';
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) html += esc(source.slice(cursor, start));
    html += '<mark>' + esc(source.slice(start, end)) + '</mark>';
    cursor = end;
  }
  html += esc(source.slice(cursor));
  return html;
}

function makeSnippet(field, terms) {
  const raw = field.text;
  const norm = field.norm;
  let bestIndex = -1;
  let bestTerm = '';
  for (const term of terms) {
    const index = norm.text.indexOf(term);
    if (index !== -1 && (bestIndex === -1 || index < bestIndex)) {
      bestIndex = index;
      bestTerm = term;
    }
  }
  if (bestIndex === -1) {
    const short = raw.length > 96 ? raw.slice(0, 96) + '…' : raw;
    return highlightRaw(short, terms);
  }
  const rawStart = norm.map[bestIndex];
  const rawEnd = norm.mapEnd[bestIndex + bestTerm.length - 1];
  const start = Math.max(0, rawStart - 38);
  const end = Math.min(raw.length, rawEnd + 66);
  return highlightRaw((start > 0 ? '…' : '') + raw.slice(start, end) + (end < raw.length ? '…' : ''), terms);
}

let searchState = { terms: [], results: [], shown: 0, active: -1, query: '' };

function updateClearButton() {
  searchClear.hidden = !searchInput.value;
}

function closeSearch() {
  panel.hidden = true;
  searchInput.setAttribute('aria-expanded', 'false');
  searchInput.removeAttribute('aria-activedescendant');
  searchState.active = -1;
}

function renderSearchResult(entry, index, terms, active) {
  const field = entry.fields.find(f => terms.some(term => f.norm.text.includes(term))) || entry.fields[0];
  const snippet = field
    ? '<span class="result-snippet">' + (field.label ? '<span class="snippet-label">' + esc(field.label) + '</span>' : '') + makeSnippet(field, terms) + '</span>'
    : '';
  return '<a class="search-result' + (index === active ? ' is-active' : '') + '" id="search-option-' + index + '" role="option" aria-selected="' + (index === active) + '" href="' + esc(entry.href) + '" data-index="' + index + '" tabindex="-1">'
    + '<span class="result-kind kind-' + entry.type + '">' + esc(entry.kindLabel || TYPE_LABEL[entry.type]) + '</span>'
    + '<span class="result-body"><strong class="result-title">' + highlightRaw(entry.title, terms) + '</strong>'
    + '<span class="result-context">' + esc(entry.context) + '</span>' + snippet + '</span>'
    + '<span class="result-arrow" aria-hidden="true">→</span></a>';
}

function renderSearchPanel() {
  const { results, terms, shown, active, query } = searchState;
  if (!results.length) {
    panel.innerHTML = '<div class="search-empty" role="status">未找到与“<strong>' + esc(query.trim()) + '</strong>”相关的内容<small>试试更短的关键词，或搜索游戏名、章节名、道具、机关与步骤</small></div>';
    panel.hidden = false;
    searchInput.setAttribute('aria-expanded', 'true');
    searchInput.removeAttribute('aria-activedescendant');
    return;
  }
  let html = '<div class="search-summary" role="status"><span class="summary-text">找到 <strong>' + results.length + '</strong> 条与“' + esc(query.trim()) + '”相关的结果</span><span class="summary-hint">多个关键词请用空格分隔</span></div>';
  html += '<div class="search-list">';
  results.slice(0, shown).forEach((entry, index) => { html += renderSearchResult(entry, index, terms, active); });
  html += '</div>';
  if (results.length > shown) html += '<button type="button" class="search-more" id="search-more">显示更多<span>还有 ' + (results.length - shown) + ' 条</span></button>';
  html += '<div class="search-foot">↑ ↓ 选择 · Enter 打开 · Esc 关闭</div>';
  panel.innerHTML = html;
  panel.hidden = false;
  searchInput.setAttribute('aria-expanded', 'true');
  if (active >= 0) searchInput.setAttribute('aria-activedescendant', 'search-option-' + active);
  else searchInput.removeAttribute('aria-activedescendant');
}

function renderSearch(resetPaging) {
  updateClearButton();
  if (!searchInput.value.trim()) {
    closeSearch();
    return;
  }
  const { terms, results } = runSearch(searchInput.value);
  if (resetPaging) {
    searchState = { terms, results, shown: Math.min(SEARCH_PAGE_SIZE, results.length), active: results.length ? 0 : -1, query: searchInput.value };
  } else {
    searchState.terms = terms;
    searchState.results = results;
    searchState.shown = Math.min(results.length, searchState.shown + SEARCH_PAGE_SIZE);
    searchState.active = Math.min(searchState.active, results.length - 1);
  }
  renderSearchPanel();
}

function setSearchActive(index) {
  const count = Math.min(searchState.shown, searchState.results.length);
  if (!count) return;
  searchState.active = ((index % count) + count) % count;
  panel.querySelectorAll('.search-result').forEach((el, i) => {
    const on = i === searchState.active;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-selected', String(on));
  });
  searchInput.setAttribute('aria-activedescendant', 'search-option-' + searchState.active);
  const activeEl = panel.querySelector('.search-result.is-active');
  if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
}

function openSearchResult(index) {
  const entry = searchState.results[index];
  if (!entry) return;
  const href = entry.href;
  closeSearch();
  if (location.hash === href) {
    const targetId = href.split('~')[1];
    if (targetId && document.getElementById(targetId)) document.getElementById(targetId).scrollIntoView();
    else if (!targetId) scrollTo(0, 0);
  } else {
    location.hash = href;
  }
}

function initSearch() {
  getSearchIndex();

  searchInput.addEventListener('input', () => {
    updateClearButton();
    if (searchInput.value.trim()) renderSearch(true);
    else closeSearch();
  });

  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim() && panel.hidden) renderSearch(true);
  });

  searchInput.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!searchInput.value.trim()) return;
      const wasHidden = panel.hidden;
      if (wasHidden) renderSearch(true);
      const count = Math.min(searchState.shown, searchState.results.length);
      if (!count) return;
      event.preventDefault();
      if (wasHidden && event.key === 'ArrowDown') return;
      setSearchActive(searchState.active + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Enter') {
      if (!panel.hidden && searchState.active >= 0) {
        event.preventDefault();
        openSearchResult(searchState.active);
      }
    } else if (event.key === 'Escape') {
      if (!panel.hidden) {
        event.preventDefault();
        closeSearch();
      }
    }
  });

  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    updateClearButton();
    closeSearch();
    searchInput.focus();
  });

  panel.addEventListener('click', event => {
    const more = event.target.closest('#search-more');
    if (more) {
      renderSearch(false);
      const nextMore = document.getElementById('search-more');
      if (nextMore) nextMore.focus();
      else searchInput.focus();
      return;
    }
    const link = event.target.closest('.search-result');
    if (!link) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openSearchResult(Number(link.dataset.index));
  });

  searchEl.addEventListener('focusout', event => {
    const next = event.relatedTarget;
    if (next && searchEl.contains(next)) return;
    setTimeout(() => {
      if (!searchEl.contains(document.activeElement)) closeSearch();
    }, 0);
  });

  document.addEventListener('pointerdown', event => {
    if (!searchEl.contains(event.target)) closeSearch();
  });

  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      searchInput.focus();
      searchInput.select();
      if (searchInput.value.trim()) renderSearch(true);
    }
  });
}

/* ============================================================
   启动与事件
   ============================================================ */

fontBtn.addEventListener('click', () => {
  store.large = !store.large;
  applyFont();
  remember();
  save();
});

window.addEventListener('hashchange', render);
window.addEventListener('pagehide', remember);
document.addEventListener('visibilitychange', () => { if (document.hidden) remember(); });

let scrollScheduled = false;
window.addEventListener('scroll', () => {
  if (scrollScheduled) return;
  scrollScheduled = true;
  requestAnimationFrame(() => {
    scrollScheduled = false;
    remember();
  });
}, { passive: true });

renderNav();
initSearch();
render();
