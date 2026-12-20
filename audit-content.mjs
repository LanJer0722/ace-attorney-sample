import fs from 'node:fs/promises';

const root = new URL('./', import.meta.url);
const readJson = async rel => JSON.parse((await fs.readFile(new URL(rel, root), 'utf8')).replace(/^\uFEFF/, ''));
const catalog = await readJson('data/catalog.json');
const report = [];
const issues = [];
const seenGames = new Set();
const assetPaths = new Map();
const imagePathPattern = /^data\/guides\/assets\/[a-z0-9][a-z0-9._/-]*$/i;

async function inspectImage(image, where, illustrated) {
  if (!image || typeof image !== 'object') {
    issues.push(`invalid image object ${where}`);
    return false;
  }
  if (typeof image.src !== 'string' || !imagePathPattern.test(image.src) || image.src.includes('..')) {
    issues.push(`invalid image src ${where}`);
    return false;
  }
  if (typeof image.alt !== 'string' || !image.alt.trim()) issues.push(`missing image alt ${where}`);
  if (illustrated && (typeof image.caption !== 'string' || !image.caption.trim())) issues.push(`missing image caption ${where}`);
  if (!assetPaths.has(image.src)) {
    let valid = false;
    try {
      const stat = await fs.stat(new URL(image.src, root));
      valid = stat.isFile() && stat.size > 0;
    } catch {
      valid = false;
    }
    assetPaths.set(image.src, valid);
  }
  if (!assetPaths.get(image.src)) issues.push(`missing or empty image file ${where}: ${image.src}`);
  return true;
}

for (const [index, entry] of catalog.games.entries()) {
  if (!entry || typeof entry.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/i.test(entry.id)) {
    issues.push(`invalid catalog id at games[${index}]`);
    continue;
  }
  if (seenGames.has(entry.id)) issues.push(`duplicate catalog id ${entry.id}`);
  seenGames.add(entry.id);
  if (!entry.title || !entry.data) {
    issues.push(`incomplete catalog entry ${entry.id}`);
    continue;
  }
  if (entry.format !== undefined && entry.format !== 'illustrated') {
    issues.push(`unsupported format ${entry.id}: ${entry.format}`);
  }
  const illustrated = entry.format === 'illustrated';

  let guide;
  try {
    guide = await readJson(entry.data);
  } catch (error) {
    issues.push(`unreadable guide ${entry.id}: ${error.message}`);
    continue;
  }
  if (String(guide.game) !== entry.id) issues.push(`wrong game id in ${entry.data}: ${guide.game}`);
  if (!Array.isArray(guide.cases) || !guide.cases.length) {
    issues.push(`no cases ${entry.id}`);
    continue;
  }

  const seenCases = new Set();
  for (const c of guide.cases) {
    if (seenCases.has(String(c.id))) issues.push(`duplicate case ${entry.id}-${c.id}`);
    seenCases.add(String(c.id));
    let steps = 0;
    let characters = 0;
    let cards = 0;
    let images = 0;
    const cardSignatures = new Set();

    if (!Array.isArray(c.sections) || !c.sections.length) issues.push(`empty case ${entry.id}-${c.id}`);
    if (!c.limitations) issues.push(`missing limitations ${entry.id}-${c.id}`);
    if (!Array.isArray(c.sources) || !c.sources.length) issues.push(`missing source ${entry.id}-${c.id}`);

    if (c.cover) {
      if (await inspectImage(c.cover, `${entry.id}-${c.id}.cover`, illustrated)) images++;
    } else if (illustrated) {
      issues.push(`missing cover ${entry.id}-${c.id}`);
    }

    for (const [sectionIndex, s] of (c.sections || []).entries()) {
      if (!s.title) issues.push(`invalid stage ${entry.id}-${c.id}`);
      if (!Array.isArray(s.cards) || !s.cards.length) issues.push(`empty section ${entry.id}-${c.id}`);
      for (const [cardIndex, card] of (s.cards || []).entries()) {
        cards++;
        if (!card.title || !card.place) issues.push(`missing title/place ${entry.id}-${c.id}`);
        if (!Array.isArray(card.steps) || !card.steps.length) issues.push(`missing steps ${entry.id}-${c.id} ${card.title}`);
        for (const step of card.steps || []) {
          if (typeof step !== 'string' || !step.trim()) issues.push(`non-string/empty step ${entry.id}-${c.id}`);
          steps++;
          characters += String(step).length;
        }
        const signature = JSON.stringify(card.steps);
        if (cardSignatures.has(signature)) issues.push(`duplicate card ${entry.id}-${c.id} ${card.title}`);
        cardSignatures.add(signature);
        const text = JSON.stringify(card);
        if (/\uFFFD|TODO|待补充|待编写|未核实每一步|下一步依证言继续|来源摘要不足|搜索片段未给出|未能.*核实|当前抓取|当前检索|按后续提问继续/.test(text)) {
          issues.push(`unresolved content ${entry.id}-${c.id} ${card.title}`);
        }
        const where = `${entry.id}-${c.id}.sections[${sectionIndex}].cards[${cardIndex}]`;
        if (illustrated && (!Array.isArray(card.images) || !card.images.length)) issues.push(`missing card images ${where}`);
        if (card.images !== undefined && !Array.isArray(card.images)) {
          issues.push(`invalid card images ${where}`);
        } else {
          for (const [imageIndex, image] of (card.images || []).entries()) {
            if (await inspectImage(image, `${where}.images[${imageIndex}]`, illustrated)) images++;
          }
        }
      }
    }

    for (const source of c.sources || []) {
      try {
        if (!/^https?:$/.test(new URL(source.url).protocol)) throw new Error('protocol');
      } catch {
        issues.push(`invalid URL ${entry.id}-${c.id}`);
      }
    }

    report.push({
      game: entry.id,
      gameTitle: entry.title,
      case: c.id,
      title: c.title,
      sections: c.sections.length,
      cards,
      steps,
      images,
      characters,
      sources: (c.sources || []).length,
      limitations: c.limitations || ''
    });
  }
}

const summary = {
  games: catalog.games.length,
  cases: report.length,
  cards: report.reduce((sum, item) => sum + item.cards, 0),
  steps: report.reduce((sum, item) => sum + item.steps, 0),
  images: report.reduce((sum, item) => sum + item.images, 0),
  characters: report.reduce((sum, item) => sum + item.characters, 0),
  sources: report.reduce((sum, item) => sum + item.sources, 0),
  issues: issues.length
};
await fs.writeFile(new URL('content-audit.json', root), JSON.stringify({ summary, report, issues }, null, 2));
console.log(JSON.stringify({ summary, issues }, null, 2));
if (issues.length) process.exitCode = 1;
