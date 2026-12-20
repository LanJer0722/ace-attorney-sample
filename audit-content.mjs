import fs from 'node:fs/promises';
const report=[];const issues=[];for(let g=1;g<=6;g++){const v=JSON.parse((await fs.readFile(new URL('./volumes/volume'+g+'.json',import.meta.url),'utf8')).replace(/^\uFEFF/,''));const seen=new Set();for(const c of v.cases){if(seen.has(c.id))issues.push('duplicate case '+g+'-'+c.id);seen.add(c.id);let steps=0,chars=0,cards=0;for(const s of c.sections){if(!s.cards?.length)issues.push('empty section '+g+'-'+c.id);for(const card of s.cards){cards++;if(!Array.isArray(card.steps)||!card.steps.length)issues.push('missing steps '+g+'-'+c.id+' '+card.title);for(const step of card.steps||[]){if(typeof step!=='string')issues.push('non-string step '+g+'-'+c.id);steps++;chars+=String(step).length;}}}for(const source of c.sources||[]){try{if(!/^https?:$/.test(new URL(source.url).protocol))throw 0}catch{issues.push('invalid URL '+g+'-'+c.id)}}if(!c.sources?.length)issues.push('missing source '+g+'-'+c.id);report.push({game:g,case:c.id,title:c.title,sections:c.sections.length,cards,steps,characters:chars,sources:c.sources.length,limitations:c.limitations||''})}}
for(let g=1;g<=6;g++){
 const v=JSON.parse((await fs.readFile(new URL('./volumes/volume'+g+'.json',import.meta.url),'utf8')).replace(/^\uFEFF/,''));
  if(v.game!==g||v.cases.length!==[5,4,5,4,6,6][g-1])issues.push('wrong volume/case count '+g);
  if(v.cases.some((c,i)=>c.id!==i+1))issues.push('nonsequential cases '+g);
  for(const c of v.cases){
   const cardSignatures=new Set();
  if(!c.limitations)issues.push('missing limitations '+g+'-'+c.id);
  for(const s of c.sections){
   if(!s.title||!['调查','法庭'].includes(s.type))issues.push('invalid stage '+g+'-'+c.id);
    for(const card of s.cards){
     if(!card.title||!card.place)issues.push('missing title/place '+g+'-'+c.id);
     const signature=JSON.stringify(card.steps);
     if(cardSignatures.has(signature))issues.push('duplicate card '+g+'-'+c.id+' '+card.title);
     cardSignatures.add(signature);
    const text=JSON.stringify(card);
    if(/\uFFFD|TODO|待补充|待编写|未核实每一步|下一步依证言继续|来源摘要不足|搜索片段未给出|未能.*核实|当前抓取|当前检索|按后续提问继续/.test(text))issues.push('unresolved content '+g+'-'+c.id+' '+card.title);
   }
  }
 }
}
await fs.writeFile(new URL('./content-audit.json',import.meta.url),JSON.stringify({report,issues},null,2));console.log(JSON.stringify({report,issues},null,2));if(issues.length)process.exitCode=1;
