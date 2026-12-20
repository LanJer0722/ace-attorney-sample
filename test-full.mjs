import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('./', import.meta.url);
const guideUrl = new URL('游戏攻略.html', root).href;
const indexUrl = new URL('index.html', root).href;
const legacyUrl = new URL('逆转裁判1-6-全案件文字攻略.html', root).href;
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const catalog = JSON.parse((await fs.readFile(new URL('data/catalog.json', root), 'utf8')).replace(/^\uFEFF/, ''));
const titles = catalog.games.map(game => game.title);
const expectedCaseIds = [];
const guides = [];
for (const entry of catalog.games) {
  const guide = JSON.parse((await fs.readFile(new URL(entry.data, root), 'utf8')).replace(/^\uFEFF/, ''));
  expectedCaseIds.push(guide.cases.map(item => item.id));
  guides.push(guide);
}
const errors = [];
const consoleErrors = [];
const requests = [];

function attach(page) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('request', request => {
    if (/^https?:/i.test(request.url())) requests.push(request.url());
  });
}

const browser = await chromium.launch({ executablePath: edge, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
ctx.on('page', attach);
let p = await ctx.newPage();

async function ready(page = p) {
  await page.waitForSelector('html[data-ready="true"]', { timeout: 15000 });
}

async function waitAt(href, page = p) {
  const raw = href.replace(/^#/, '');
  await page.waitForFunction(raw => {
    return location.hash === '#' + raw
      && document.documentElement.dataset.ready === 'true'
      && document.documentElement.dataset.hash === raw;
  }, raw, { timeout: 15000 });
}

async function go(hash, page = p) {
  await page.evaluate(h => { location.hash = h; }, hash);
  await waitAt(hash, page);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.route), hash.split('~')[0]);
}

async function fillSearch(query, page = p) {
  await page.locator('#search-input').fill(query);
  await page.waitForFunction(() => !document.getElementById('search-results').hidden, null, { timeout: 5000 });
}

async function searchTotal(page = p) {
  const text = await page.locator('.search-summary strong').textContent();
  return Number(text);
}

const report = { counts: [], search: {}, geometry: {}, redirects: [], tests: [] };

/* ---------- 重定向与首页首屏 ---------- */
await p.goto(indexUrl);
await ready();
assert.equal(new URL(p.url()).pathname.split('/').pop(), '%E6%B8%B8%E6%88%8F%E6%94%BB%E7%95%A5.html');
assert.equal(await p.title(), '游戏攻略');
report.redirects.push('index.html → 游戏攻略.html');

const redirectCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const redirectPage = await redirectCtx.newPage();
attach(redirectPage);
await redirectPage.goto(legacyUrl + '#case-2-1');
await redirectPage.waitForFunction(() => document.documentElement.dataset.ready === 'true' && document.documentElement.dataset.route === 'case-2-1' && document.documentElement.dataset.hash === 'case-2-1');
assert.ok(redirectPage.url().includes('%E6%B8%B8%E6%88%8F%E6%94%BB%E7%95%A5.html#case-2-1'));
assert.equal(await redirectPage.locator('h1').textContent(), '失去的逆转');
report.redirects.push('旧攻略地址 + #case-2-1 → 新地址并保留深链');
await redirectCtx.close();

await p.goto(guideUrl);
await ready();
assert.equal(await p.locator('.game-card').count(), titles.length);
assert.equal(await p.locator('h1').textContent(), '游戏攻略');
assert.equal((await p.locator('.brand').textContent()).replace(/\s+/g, ''), '攻游戏攻略');
const homeText = await p.locator('body').innerText();
for (const forbidden of ['ACE ATTORNEY', 'GUIDE COLLECTION', '每一次逆转', '从这里开始', '六部作品', '按案件收录', '部作品', '篇攻略已收录', '个案件，含特别篇']) {
  assert.ok(!homeText.includes(forbidden), '首页仍出现已删除文案：' + forbidden);
}
assert.equal(await p.locator('.hero, .stats, .placeholder, .home-eyebrow').count(), 0);
assert.deepEqual(await p.locator('#game-nav a').allTextContents(), titles);
assert.deepEqual(await p.locator('.game-card .game-title').allTextContents(), titles);
const asideText = await p.locator('aside').innerText();
assert.ok(!/CONTENTS|全部作品|案|纯文字|按作品/.test(asideText), '目录不应有计数、说明或案件信息：' + asideText);
assert.equal(await p.locator('aside a').count(), titles.length);
assert.equal(await p.locator('aside > *').count(), 2);

const homeGeometry = await p.evaluate(() => {
  const rect = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  return {
    cards: [...document.querySelectorAll('.game-card')].map(rect),
    aside: rect(document.querySelector('aside')),
    main: rect(document.querySelector('main')),
    input: rect(document.querySelector('#search-input')),
    search: rect(document.querySelector('#search')),
    placeholder: document.querySelector('#search-input').placeholder,
    mainTop: document.querySelector('.game-card').getBoundingClientRect().top
  };
});
report.geometry.desktopHome = homeGeometry;
assert.ok(homeGeometry.aside.width <= 180, '桌面目录应收窄到 180px 以内，实际 ' + homeGeometry.aside.width);
assert.ok(homeGeometry.cards.every(card => card.height <= 62), '桌面作品卡片高度应紧凑');
for (let i = 0; i < homeGeometry.cards.length; i++) {
  const card = homeGeometry.cards[i];
  assert.ok(card.x > homeGeometry.aside.x + homeGeometry.aside.width, '卡片应在目录右侧');
  assert.ok(Math.abs(card.x - homeGeometry.cards[0].x) < 1, '作品卡片应一行一个');
  assert.ok(Math.abs(card.width - homeGeometry.cards[0].width) < 1, '作品卡片行宽应一致');
  assert.ok(card.height < homeGeometry.main.width * 0.12, '卡片应明显小于旧版大卡片');
  if (i > 0) assert.ok(card.y > homeGeometry.cards[i - 1].y + 40, '作品卡片应按行向下排列');
}
assert.ok(homeGeometry.input.top < homeGeometry.aside.top && homeGeometry.input.bottom < homeGeometry.mainTop, '搜索框应位于页面上方');
assert.ok(homeGeometry.input.width >= 400, '桌面搜索框应有足够输入宽度');
assert.match(homeGeometry.placeholder, /搜索/);
assert.equal(await p.locator('#search-input').isVisible(), true);
report.tests.push('首页直接显示目录，旧主视觉与统计文案全部移除');

/* ---------- 清单内全部作品、案件与完整内容 ---------- */
for (let gi = 0; gi < catalog.games.length; gi++) {
  const game = catalog.games[gi];
  const guide = guides[gi];
  const illustrated = game.format === 'illustrated';
  await go('game-' + game.id);
  assert.equal(await p.title(), titles[gi] + ' · 游戏攻略');
  assert.equal(await p.locator('h1').textContent(), titles[gi]);
  assert.equal(await p.locator('.case-row').count(), expectedCaseIds[gi].length);
  if (illustrated) {
    assert.equal(await p.locator('.case-row .badge').first().textContent(), '图文攻略');
    assert.match(await p.locator('.lead').textContent(), /图文攻略/);
  }
  assert.equal(await p.locator('#game-nav a.active').textContent(), titles[gi]);
  assert.equal(await p.locator('aside .chapter-links, #case-side-nav').count(), 0);
  for (const [caseIndex, caseId] of expectedCaseIds[gi].entries()) {
    const caseBody = guide.cases[caseIndex];
    const expectedImages = illustrated
      ? (caseBody.cover ? 1 : 0) + caseBody.sections.reduce((sum, section) => sum + section.cards.reduce((count, card) => count + (card.images || []).length, 0), 0)
      : 0;
    await go('case-' + game.id + '-' + caseId);
    const n = await p.locator('.step').count();
    assert.ok(n >= (illustrated ? 1 : 5), 'steps ' + game.id + '-' + caseId + ' = ' + n);
    const chapters = await p.locator('.chapter').count();
    assert.equal(await p.locator('.chapter-links a[href*="~chapter-"]').count(), chapters);
    assert.ok(await p.locator('.case-sources a').count() >= 1);
    assert.ok((await p.locator('.case-tags').textContent()).includes(n + ' 个操作小节'));
    assert.equal(await p.locator('.placeholder').count(), 0);
    if (illustrated) {
      assert.ok(expectedImages >= 2, 'illustrated case should contain a cover and card images');
      assert.equal(await p.locator('main img').count(), expectedImages, 'all illustrated assets render');
      assert.equal(await p.locator('.guide-cover img').count(), 1);
      assert.equal(await p.locator('.guide-shot img').count(), expectedImages - 1);
      assert.equal(await p.locator('main svg, main canvas').count(), 0);
      assert.ok((await p.locator('.case-tags').textContent()).includes(expectedImages + ' 张实机截图'));
      const alts = await p.locator('main img').evaluateAll(images => images.map(image => image.alt.trim()));
      assert.ok(alts.length === expectedImages && alts.every(Boolean), 'every image has alt text');
      const captions = await p.locator('main figcaption').allTextContents();
      assert.equal(captions.length, expectedImages);
      assert.ok(captions.every(caption => caption.trim()), 'every image has a caption');
      await p.evaluate(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += 600) {
          scrollTo(0, y);
          await new Promise(resolve => setTimeout(resolve, 40));
        }
      });
      await p.waitForFunction(() => [...document.querySelectorAll('main img')].every(image => image.complete && image.naturalWidth > 0), null, { timeout: 15000 });
      const singleWidth = await p.locator('.guide-gallery.is-single').first().evaluate(el => el.getBoundingClientRect().width);
      assert.ok(singleWidth <= 640.5, 'single-image gallery should be capped at 640px: ' + singleWidth);
      const multiColumns = await p.locator('.guide-gallery:not(.is-single)').first().evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').filter(width => parseFloat(width) > 0).length);
      assert.ok(multiColumns >= 2, 'multi-image gallery should use multiple columns: ' + multiColumns);
    } else {
      assert.equal(await p.locator('main img, main svg, main canvas').count(), 0);
    }
    assert.equal(await p.locator('#case-side-nav').count(), 0);
    assert.match(await p.title(), / · 游戏攻略$/);
    const ids = await p.locator('[id]').evaluateAll(elements => elements.map(el => el.id));
    assert.equal(new Set(ids).size, ids.length, 'unique IDs ' + game.id + '-' + caseId);
    report.counts.push({ game: game.id, case: caseId, cards: n, sections: chapters, images: expectedImages });
  }
}
const totalCases = report.counts.length;
const totalCards = report.counts.reduce((sum, item) => sum + item.cards, 0);
const totalImages = report.counts.reduce((sum, item) => sum + item.images, 0);
assert.ok(titles.length > 0 && totalCases > 0);
report.tests.push(titles.length + ' 部作品、' + totalCases + ' 个案件/章节、' + totalCards + ' 个操作小节全部可读，' + totalImages + ' 张图文图片完整加载，来源与唯一 ID 正常');

/* ---------- 图文样板：封面、章节、搜索与大字号 ---------- */
const illustratedGame = catalog.games.find(game => game.format === 'illustrated');
if (illustratedGame) {
  const illustratedGuide = guides[catalog.games.indexOf(illustratedGame)];
  const illustratedCase = illustratedGuide.cases[0];
  const illustratedRoute = 'case-' + illustratedGame.id + '-' + illustratedCase.id;
  const illustratedCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const ip = await illustratedCtx.newPage();
  attach(ip);
  await ip.goto(guideUrl);
  await ready(ip);
  await go('home', ip);
  const illustratedCard = ip.locator('.game-card[href="#game-' + illustratedGame.id + '"]');
  assert.equal(await illustratedCard.count(), 1);
  assert.match(await illustratedCard.locator('.game-meta').textContent(), /图文/);
  await illustratedCard.click();
  await waitAt('game-' + illustratedGame.id, ip);
  assert.equal(await ip.locator('h1').textContent(), illustratedGame.title);
  assert.equal(await ip.locator('.case-row .badge').first().textContent(), '图文攻略');
  await go(illustratedRoute, ip);
  await ip.evaluate(() => scrollTo(0, 0));
  assert.equal(await ip.locator('.guide-cover').count(), 1);
  assert.equal(await ip.locator('.guide-step').count(), report.counts.find(item => item.game === illustratedGame.id && String(item.case) === String(illustratedCase.id)).cards);
  assert.ok((await ip.locator('.guide-notice').textContent()).length > 20);
  assert.ok(await ip.locator('.case-sources a').count() >= 2);
  assert.ok(await ip.locator('.guide-step').first().locator('.guide-gallery img').count() >= 1);

  const chapterNo = Math.min(4, illustratedCase.sections.length);
  await go(illustratedRoute + '~chapter-' + chapterNo, ip);
  const chapterTop = await ip.locator('#chapter-' + chapterNo).evaluate(el => el.getBoundingClientRect().top);
  assert.ok(Math.abs(chapterTop - 24) < 5, 'illustrated chapter jump top=' + chapterTop);

  await ip.locator('#search-input').fill('Madderpillar');
  await ip.waitForFunction(() => !document.getElementById('search-results').hidden);
  let result = ip.locator('.search-result').first();
  assert.equal(await result.locator('.result-kind').textContent(), '步骤');
  const bossHref = await result.getAttribute('href');
  assert.ok(bossHref.startsWith('#' + illustratedRoute + '~step-'), bossHref);
  await result.click();
  await waitAt(bossHref, ip);
  const bossTarget = bossHref.split('~')[1];
  await ip.waitForFunction(id => {
    const target = document.getElementById(id);
    return target && [...target.querySelectorAll('img')].every(image => image.complete && image.naturalWidth > 0);
  }, bossTarget, { timeout: 15000 });
  const bossTop = await ip.locator('#' + bossTarget).evaluate(el => el.getBoundingClientRect().top);
  assert.ok(bossTop >= 0 && bossTop < 300, 'illustrated search deep link top=' + bossTop);

  await ip.locator('#search-input').fill('艾泽罗的台词');
  await ip.waitForFunction(() => !document.getElementById('search-results').hidden);
  result = ip.locator('.search-result').first();
  assert.equal(await result.locator('.result-kind').textContent(), '步骤');
  const captionHref = await result.getAttribute('href');
  assert.ok(captionHref.startsWith('#' + illustratedRoute + '~step-'), captionHref);
  assert.ok((await result.locator('mark').allTextContents()).some(text => text.includes('艾泽罗')));

  await ip.locator('#search-input').fill('缩小帽');
  await ip.waitForFunction(() => !document.getElementById('search-results').hidden);
  result = ip.locator('.search-result').first();
  assert.equal(await result.locator('.result-kind').textContent(), '游戏');
  assert.equal((await result.locator('.result-title').textContent()).trim(), illustratedGame.title);
  await ip.locator('#search-input').press('Escape');

  await go(illustratedRoute, ip);
  await ip.locator('#font-size').click();
  assert.equal(await ip.locator('#font-size').getAttribute('aria-pressed'), 'true');
  const illustratedFont = await ip.locator('.guide-step').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  const illustratedCaptionFont = await ip.locator('.guide-shot figcaption').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  assert.ok(illustratedFont >= 18 && illustratedCaptionFont >= 14, 'large text should enlarge illustrated steps and captions');
  assert.equal(await ip.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  report.tests.push('图文样板：封面、步骤图、章节跳转、关键词/截图说明搜索与大字号均正常');
  await illustratedCtx.close();
}

/* ---------- 关键词搜索 ---------- */
await go('home');
await fillSearch('逆转姐妹');
assert.equal(await p.locator('#search-input').getAttribute('aria-expanded'), 'true');
let first = p.locator('.search-result').first();
assert.equal(await first.locator('.result-kind').textContent(), '案件');
assert.equal((await first.locator('.result-title').textContent()).trim(), '逆转姐妹');
assert.ok(await first.locator('mark').count() >= 1, '命中词应高亮');
assert.equal(await first.getAttribute('href'), '#case-1-2');
report.search.sister = await searchTotal();
await first.click();
await waitAt('case-1-2');
assert.equal(await p.locator('h1').textContent(), '逆转姐妹');
assert.equal(await p.locator('#search-results').isHidden(), true);
report.tests.push('搜索“逆转姐妹”首条为案件并可点击进入');

await fillSearch('律师徽章');
assert.ok(await searchTotal() > 0);
assert.ok((await p.locator('.search-result mark').allTextContents()).some(text => text.includes('律师徽章')));
report.search.badge = await searchTotal();
report.tests.push('证物关键词“律师徽章”可检索并高亮');

await fillSearch('Larry');
assert.ok(await searchTotal() > 0);
assert.ok((await p.locator('.search-result mark').allTextContents()).some(text => text.toLowerCase() === 'larry'));
report.search.larry = await searchTotal();
report.tests.push('英文关键词不区分大小写');

await fillSearch('勾玉');
assert.ok(await searchTotal() > 0);
report.search.magatama = await searchTotal();

await fillSearch('特别篇');
const specialHrefs = await p.locator('.search-result').evaluateAll(elements => elements.map(el => el.getAttribute('href')));
assert.ok(specialHrefs.includes('#case-5-6') && specialHrefs.includes('#case-6-6'), '特别篇应可搜索：' + specialHrefs.join(','));
report.search.specials = await searchTotal();
report.tests.push('“特别篇”可定位 5-6 与 6-6');

await fillSearch('逆转裁判1');
first = p.locator('.search-result').first();
assert.equal(await first.locator('.result-kind').textContent(), '游戏');
assert.equal((await first.locator('.result-title').textContent()).trim(), '逆转裁判 1');
await fillSearch('逆转裁判 1');
first = p.locator('.search-result').first();
assert.equal(await first.locator('.result-kind').textContent(), '游戏');
assert.equal((await first.locator('.result-title').textContent()).trim(), '逆转裁判 1');
report.tests.push('游戏名搜索支持有无空格');

await fillSearch('成步堂 勾玉');
assert.ok(await searchTotal() > 0, '多关键词应同时命中');
report.search.multi = await searchTotal();
report.tests.push('多关键词空格分隔');

await fillSearch('指纹');
const fingerprintTotal = await searchTotal();
assert.ok(fingerprintTotal > 20, '“指纹”结果应足够验证分页：' + fingerprintTotal);
assert.equal(await p.locator('.search-result').count(), 20);
assert.equal(await p.locator('#search-more').isVisible(), true);
await p.locator('#search-more').click();
const afterMore = await p.locator('.search-result').count();
assert.equal(afterMore, Math.min(40, fingerprintTotal));
assert.ok(afterMore > 20);
assert.equal(await p.locator('#search-more').count(), fingerprintTotal > 40 ? 1 : 0);
report.search.fingerprint = fingerprintTotal;
report.search.fingerprintAfterMore = afterMore;
report.tests.push('结果超过 20 条时“显示更多”正常加载');

await p.locator('#search-input').focus();
await p.locator('#search-input').press('ArrowDown');
assert.equal(await p.locator('#search-input').getAttribute('aria-activedescendant'), 'search-option-1');
assert.equal(await p.locator('#search-option-1').getAttribute('aria-selected'), 'true');
await p.locator('#search-input').press('ArrowUp');
assert.equal(await p.locator('#search-input').getAttribute('aria-activedescendant'), 'search-option-0');
const keyboardHref = await p.locator('.search-result').first().getAttribute('href');
await p.locator('#search-input').press('Enter');
await waitAt(keyboardHref);
assert.ok(keyboardHref.startsWith('#case-') && keyboardHref.includes('~step-'), '键盘应打开操作小节：' + keyboardHref);
assert.equal(await p.locator('#search-results').isHidden(), true);
report.tests.push('方向键选择、Enter 打开命中步骤');

await fillSearch('沉思者');
const deepHref = await p.locator('.search-result').first().getAttribute('href');
assert.ok(deepHref.includes('~step-'), '沉思者应命中操作小节：' + deepHref);
assert.equal(await p.locator('.search-result').first().locator('.result-kind').textContent(), '步骤');
await p.locator('.search-result').first().click();
await waitAt(deepHref);
const targetId = deepHref.split('~')[1];
const targetPosition = await p.locator('#' + targetId).evaluate(el => el.getBoundingClientRect().top);
assert.ok(targetPosition >= 0 && targetPosition < 300, '搜索深链应滚动到目标步骤，top=' + targetPosition);
report.search.deepLink = deepHref;
report.tests.push('搜索步骤直达并定位到对应卡片');

await fillSearch('zzzz-无此攻略-98765');
assert.equal(await p.locator('.search-result').count(), 0);
assert.equal(await p.locator('.search-empty').isVisible(), true);
assert.match(await p.locator('.search-empty').textContent(), /未找到/);
assert.equal(await p.locator('#search-input').getAttribute('aria-expanded'), 'true');
await p.locator('#search-input').press('Escape');
assert.equal(await p.locator('#search-results').isHidden(), true);
assert.equal(await p.locator('#search-input').getAttribute('aria-expanded'), 'false');
await p.locator('#search-input').press('ArrowDown');
assert.equal(await p.locator('#search-results').isVisible(), true);
report.tests.push('无结果提示、Esc 关闭与键盘重新打开');

await fillSearch('勾玉');
assert.equal(await p.locator('#search-clear').isVisible(), true);
await p.locator('#search-clear').click();
assert.equal(await p.locator('#search-input').inputValue(), '');
assert.equal(await p.locator('#search-results').isHidden(), true);
assert.equal(await p.locator('#search-clear').isHidden(), true);
report.tests.push('清除按钮恢复空搜索状态');

await p.setViewportSize({ width: 390, height: 844 });
await go('home');
await fillSearch('律师徽章');
const mobilePanel = await p.locator('#search-results').boundingBox();
assert.ok(mobilePanel.x >= 0 && mobilePanel.x + mobilePanel.width <= 390.5, '移动端搜索面板不应超出视口：' + JSON.stringify(mobilePanel));
assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
await p.locator('#search-input').press('Escape');
report.geometry.mobileSearchPanel = mobilePanel;
report.tests.push('移动端搜索面板完整落在视口内');

/* ---------- 阅读位置、字号与跨宽度恢复 ---------- */
await p.setViewportSize({ width: 1440, height: 1000 });
await go('case-1-2');
await p.locator('#step-14').evaluate(el => scrollTo(0, el.getBoundingClientRect().top + scrollY + 65));
await p.waitForTimeout(180);
const y = await p.evaluate(() => scrollY);
assert.ok(y > 100);
await go('game-2');
await go('case-1-2');
await p.waitForTimeout(80);
assert.ok(Math.abs(await p.evaluate(() => scrollY) - y) < 4, 'per-case position');
await p.close();

p = await ctx.newPage();
await p.goto(guideUrl);
await ready();
assert.equal(await p.locator('h1').textContent(), '逆转姐妹');
assert.ok(Math.abs(await p.evaluate(() => scrollY) - y) < 4, 'reopen position');
await p.reload();
await ready();
assert.ok(Math.abs(await p.evaluate(() => scrollY) - y) < 4, 'reload position');
await p.locator('#font-size').click();
assert.equal(await p.locator('#font-size').getAttribute('aria-pressed'), 'true');
assert.equal(await p.evaluate(() => document.body.classList.contains('large-text')), true);
const largeSize = await p.locator('.step').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
assert.ok(largeSize >= 18, '大字号应实际放大正文：' + largeSize);
await p.reload();
await ready();
assert.equal(await p.locator('#font-size').getAttribute('aria-pressed'), 'true');
assert.equal(await p.locator('.step').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize)), largeSize);
report.tests.push('阅读位置自动保存、重开/刷新恢复，大字号设置持久化');

await p.locator('#font-size').click();
await p.setViewportSize({ width: 1440, height: 1000 });
await go('case-6-5');
await p.locator('#step-20').evaluate(el => scrollTo(0, el.getBoundingClientRect().top + scrollY + 30));
await p.waitForTimeout(160);
await go('home');
await p.setViewportSize({ width: 390, height: 844 });
await go('case-6-5');
await p.waitForTimeout(120);
const crossTop = await p.locator('#step-20').evaluate(el => el.getBoundingClientRect().top);
assert.ok(crossTop < 150, '跨宽度恢复应贴近原步骤：top=' + crossTop);
report.tests.push('桌面↔移动端切换后按步骤锚点恢复位置');

await p.setViewportSize({ width: 1440, height: 1000 });
await go('case-1-2~chapter-2');
const chapterTop = await p.locator('#chapter-2').evaluate(el => el.getBoundingClientRect().top);
assert.ok(Math.abs(chapterTop - 24) < 5, 'chapter jump top=' + chapterTop);
report.tests.push('案件阶段目录深链跳转正常');

/* ---------- 五种宽度全路由无横向溢出 ---------- */
const allRoutes = ['home', ...catalog.games.map(game => 'game-' + game.id), ...report.counts.map(item => 'case-' + item.game + '-' + item.case)];
for (const width of [360, 390, 768, 1024, 1440]) {
  await p.setViewportSize({ width, height: 844 });
  for (const hash of allRoutes) {
    await go(hash);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'overflow ' + width + ' ' + hash);
    assert.deepEqual(await p.locator('#game-nav a').allTextContents(), titles);
  }
}
report.tests.push('360/390/768/1024/1440 五种宽度 × ' + allRoutes.length + ' 个路由无横向溢出，目录始终仅游戏名');

await p.setViewportSize({ width: 390, height: 844 });
await go('home');
const mobileCards = await p.locator('.game-card').evaluateAll(elements => elements.map(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
report.geometry.mobileHomeCards = mobileCards;
assert.ok(mobileCards.every(card => card.height <= 68), '移动端作品卡片仍应紧凑');
for (let i = 0; i < mobileCards.length; i++) {
  assert.ok(Math.abs(mobileCards[i].x - mobileCards[0].x) < 1);
  if (i > 0) assert.ok(mobileCards[i].y > mobileCards[i - 1].y + 40);
}
report.tests.push('移动端作品卡片保持一行一个');

/* ---------- 禁用 localStorage 的降级 ---------- */
const blocked = await browser.newContext({ viewport: { width: 390, height: 844 } });
await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw Error('disabled'); } }));
const bp = await blocked.newPage();
attach(bp);
await bp.goto(guideUrl);
await ready(bp);
assert.match(await bp.locator('#save-status').textContent(), /未允许保存/);
await go('case-1-2', bp);
assert.match(await bp.locator('.case-tags').textContent(), /未允许保存/);
assert.equal(await bp.locator('.step').count() >= 5, true);
await blocked.close();
report.tests.push('浏览器禁用存储时正常阅读并显示未允许保存');

/* ---------- 截图（使用全新上下文，不带上次阅读记录） ---------- */
const shotCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const shot = await shotCtx.newPage();
attach(shot);
await shot.goto(guideUrl);
await ready(shot);
await shot.screenshot({ path: fileURLToPath(new URL('full-home-desktop.png', root)), fullPage: true });
await shot.setViewportSize({ width: 390, height: 844 });
await go('home', shot);
await shot.evaluate(() => scrollTo(0, 0));
await shot.screenshot({ path: fileURLToPath(new URL('full-home-mobile.png', root)), fullPage: true });
await shot.setViewportSize({ width: 1440, height: 1000 });
await shot.evaluate(() => scrollTo(0, 0));
await fillSearch('指纹', shot);
await shot.screenshot({ path: fileURLToPath(new URL('full-search-desktop.png', root)), fullPage: false });
await shot.locator('#search-clear').click();
await shot.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
await go('case-1-2', shot);
await shot.evaluate(() => scrollTo(0, 0));
await shot.screenshot({ path: fileURLToPath(new URL('full-case-desktop.png', root)), fullPage: false });
await shot.setViewportSize({ width: 390, height: 844 });
await go('home', shot);
await go('case-1-2', shot);
await shot.evaluate(() => scrollTo(0, 0));
await shot.screenshot({ path: fileURLToPath(new URL('full-case-mobile.png', root)), fullPage: false });
if (illustratedGame) {
  const previewRoute = 'case-' + illustratedGame.id + '-' + guides[catalog.games.indexOf(illustratedGame)].cases[0].id;
  await shot.setViewportSize({ width: 1440, height: 1000 });
  await go(previewRoute, shot);
  await shot.evaluate(() => scrollTo(0, 0));
  await shot.mouse.move(1435, 995);
  await shot.waitForTimeout(250);
  await shot.screenshot({ path: fileURLToPath(new URL('zelda-preview-desktop.png', root)), fullPage: false });
  await shot.setViewportSize({ width: 390, height: 844 });
  await go(previewRoute, shot);
  await shot.evaluate(() => scrollTo(0, 0));
  await shot.mouse.move(385, 839);
  await shot.waitForTimeout(250);
  await shot.screenshot({ path: fileURLToPath(new URL('zelda-preview-mobile.png', root)), fullPage: false });
}
await shotCtx.close();

assert.deepEqual(errors, [], 'page errors');
assert.deepEqual(consoleErrors, [], 'console errors');
assert.deepEqual(requests, [], 'external requests');
report.errors = errors;
report.consoleErrors = consoleErrors;
report.requests = requests;
report.screenshots = ['full-home-desktop.png', 'full-search-desktop.png', 'full-home-mobile.png', 'full-case-desktop.png', 'full-case-mobile.png'];
if (illustratedGame) report.screenshots.push('zelda-preview-desktop.png', 'zelda-preview-mobile.png');
report.result = 'all passed';
await fs.writeFile(new URL('full-validation.json', root), JSON.stringify(report, null, 2));
await browser.close();
console.log('PASS ' + report.tests.length + ' groups; ' + totalCases + ' cases, ' + totalCards + ' operation cards, ' + totalImages + ' illustrated images; zero page/console errors and zero external requests.');
console.log(JSON.stringify({ search: report.search, geometry: report.geometry.desktopHome.cards.map(card => ({ height: card.height, width: card.width })), tests: report.tests }, null, 2));
