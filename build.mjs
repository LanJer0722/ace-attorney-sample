import fs from 'node:fs/promises';

const root = new URL('./', import.meta.url);
const readText = rel => fs.readFile(new URL(rel, root), 'utf8');
const stripBom = text => text.replace(/^\uFEFF/, '');
const fail = message => { throw new Error(message); };

const catalog = JSON.parse(stripBom(await readText('data/catalog.json')));
if (!catalog || !Array.isArray(catalog.games) || !catalog.games.length) fail('data/catalog.json 缺少 games 列表');

const games = [];
const content = {};
const seenIds = new Set();
let caseCount = 0;
let cardCount = 0;
let stepCount = 0;

for (const [index, entry] of catalog.games.entries()) {
  const where = `data/catalog.json games[${index}]`;
  if (!entry || typeof entry.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/i.test(entry.id)) fail(`${where} 的 id 必须是字母、数字或连字符`);
  if (seenIds.has(entry.id)) fail(`${where} 的 id 重复：${entry.id}`);
  seenIds.add(entry.id);
  if (typeof entry.title !== 'string' || !entry.title.trim()) fail(`${where} 缺少 title`);
  if (typeof entry.data !== 'string' || !entry.data.trim()) fail(`${where} 缺少 data 路径`);

  let guide;
  try {
    guide = JSON.parse(stripBom(await readText(entry.data)));
  } catch (error) {
    fail(`${where} 的攻略数据无法读取：${entry.data}（${error.message}）`);
  }
  if (!Array.isArray(guide.cases) || !guide.cases.length) fail(`${entry.data} 缺少 cases`);

  const caseIds = new Set();
  for (const [caseIndex, c] of guide.cases.entries()) {
    const cw = `${entry.data} cases[${caseIndex}]`;
    if (c.id === undefined || c.id === null || caseIds.has(String(c.id))) fail(`${cw} 的 id 缺失或重复`);
    caseIds.add(String(c.id));
    if (typeof c.title !== 'string' || !c.title.trim()) fail(`${cw} 缺少 title`);
    if (!Array.isArray(c.sections) || !c.sections.length) fail(`${cw} 缺少 sections`);
    if (!Array.isArray(c.sources) || !c.sources.length) fail(`${cw} 缺少 sources`);
    for (const [sectionIndex, section] of c.sections.entries()) {
      const sw = `${cw} sections[${sectionIndex}]`;
      if (typeof section.title !== 'string' || !section.title.trim()) fail(`${sw} 缺少 title`);
      if (typeof section.type !== 'string' || !section.type.trim()) fail(`${sw} 缺少 type`);
      if (!Array.isArray(section.cards) || !section.cards.length) fail(`${sw} 缺少 cards`);
      for (const [cardIndex, card] of section.cards.entries()) {
        const kw = `${sw} cards[${cardIndex}]`;
        if (typeof card.title !== 'string' || !card.title.trim()) fail(`${kw} 缺少 title`);
        if (!Array.isArray(card.steps) || !card.steps.length) fail(`${kw} 缺少 steps`);
        for (const step of card.steps) {
          if (typeof step !== 'string' || !step.trim()) fail(`${kw} 含空步骤`);
        }
        cardCount++;
        stepCount += card.steps.length;
      }
    }
    caseCount++;
  }

  content[entry.id] = guide;
  games.push({
    id: entry.id,
    title: entry.title.trim(),
    subtitle: typeof entry.subtitle === 'string' ? entry.subtitle.trim() : '',
    cases: guide.cases.map(c => ({ id: c.id, title: c.title, special: c.special === true }))
  });
}

const template = await readText('src/template.html');
const css = await readText('src/styles.css');
const app = await readText('src/app.js');
const serialize = value => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');
const data = `const GAMES=${serialize(games)};\nconst CONTENT=${serialize(content)};`;

for (const token of ['/*__STYLES__*/', '/*__DATA__*/', '/*__APP__*/']) {
  if (!template.includes(token)) fail(`src/template.html 缺少占位符 ${token}`);
}

let html = template
  .replace('/*__STYLES__*/', () => css.trim())
  .replace('/*__DATA__*/', () => data)
  .replace('/*__APP__*/', () => app.trim());

await fs.writeFile(new URL('游戏攻略.html', root), html);
console.log(`Built 游戏攻略.html: ${games.length} games, ${caseCount} cases, ${cardCount} operation cards, ${stepCount} steps, ${Buffer.byteLength(html)} bytes`);
