import fs from 'node:fs/promises';

const root = new URL('./', import.meta.url);
const readText = rel => fs.readFile(new URL(rel, root), 'utf8');
const stripBom = text => text.replace(/^\uFEFF/, '');
const fail = message => { throw new Error(message); };

const MIME = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif'
};
const inlineImages = {};

async function addImage(image, where, illustrated) {
  if (!image || typeof image !== 'object') fail(`${where} 缺少图片对象`);
  if (typeof image.src !== 'string' || !/^data\/guides\/assets\/[a-z0-9][a-z0-9._/-]*$/i.test(image.src) || image.src.includes('..')) {
    fail(`${where}.src 必须是 data/guides/assets/ 下的相对路径`);
  }
  if (typeof image.alt !== 'string' || !image.alt.trim()) fail(`${where}.alt 不能为空`);
  if (illustrated && (typeof image.caption !== 'string' || !image.caption.trim())) fail(`${where}.caption 不能为空`);
  if (!(image.src in inlineImages)) {
    const ext = image.src.slice(image.src.lastIndexOf('.')).toLowerCase();
    if (!MIME[ext]) fail(`${where}.src 图片格式不支持：${ext}`);
    let bytes;
    try {
      bytes = await fs.readFile(new URL(image.src, root));
    } catch (error) {
      fail(`${where}.src 无法读取：${image.src}（${error.message}）`);
    }
    inlineImages[image.src] = `data:${MIME[ext]};base64,${bytes.toString('base64')}`;
  }
  return {
    src: image.src,
    alt: image.alt.trim(),
    caption: typeof image.caption === 'string' ? image.caption.trim() : ''
  };
}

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
  if (entry.format !== undefined && entry.format !== 'illustrated') fail(`${where} 的 format 仅支持 illustrated（留空即纯文字攻略）`);
  const illustrated = entry.format === 'illustrated';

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

    if (c.cover) {
      await addImage(c.cover, `${cw}.cover`, illustrated);
    } else if (illustrated) {
      fail(`${cw} 缺少 cover（图文攻略需要封面图）`);
    }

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
        if (illustrated) {
          if (typeof card.place !== 'string' || !card.place.trim()) fail(`${kw} 缺少 place`);
          if (!Array.isArray(card.images) || !card.images.length) fail(`${kw} 缺少 images（图文攻略每张操作卡至少一张图）`);
        }
        if (card.images !== undefined) {
          if (!Array.isArray(card.images)) fail(`${kw}.images 必须是数组`);
          for (const [imageIndex, image] of card.images.entries()) {
            await addImage(image, `${kw}.images[${imageIndex}]`, illustrated);
          }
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
    format: illustrated ? 'illustrated' : 'text',
    cases: guide.cases.map(c => ({
      id: c.id,
      title: c.title,
      special: c.special === true,
      subtitle: typeof c.subtitle === 'string' ? c.subtitle.trim() : ''
    }))
  });
}

const template = await readText('src/template.html');
const css = await readText('src/styles.css');
const app = await readText('src/app.js');
const serialize = value => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');
const data = `const GAMES=${serialize(games)};\nconst IMAGES=${serialize(inlineImages)};\nconst CONTENT=${serialize(content)};`;

for (const token of ['/*__STYLES__*/', '/*__DATA__*/', '/*__APP__*/']) {
  if (!template.includes(token)) fail(`src/template.html 缺少占位符 ${token}`);
}

let html = template
  .replace('/*__STYLES__*/', () => css.trim())
  .replace('/*__DATA__*/', () => data)
  .replace('/*__APP__*/', () => app.trim());

await fs.writeFile(new URL('游戏攻略.html', root), html);
console.log(`Built 游戏攻略.html: ${games.length} games, ${caseCount} cases, ${cardCount} operation cards, ${stepCount} steps, ${Object.keys(inlineImages).length} inlined images, ${Buffer.byteLength(html)} bytes`);
