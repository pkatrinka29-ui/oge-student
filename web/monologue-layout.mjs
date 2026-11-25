const flow=s=>String(s).replace(/\s+/g,' ').trim();
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function monologueParts(text){
 const marker=/Remember\s+to\s+say\s*:/i.exec(text);
 if(!marker)throw new Error('Monologue plan heading is missing');
 const intro=flow(text.slice(0,marker.index));
 let body=text.slice(marker.index+marker[0].length),footer='';
 const tail=/You have to talk continuously\./i.exec(body);
 if(tail){footer=flow(body.slice(tail.index));body=body.slice(0,tail.index)}
 const points=(/[\u2022\u00b7]/.test(body)?body.split(/[\u2022\u00b7]/):body.split(/(?<=;)\s*/)).map(flow).filter(Boolean);
 if(points.length!==4)throw new Error('Expected four source monologue points');
 return {intro,points,footer};
}
export function renderMonologue(text){
 return `<div class="document oral-document monologue-document">${monologueGroups(text).map(({intro,points,footer})=>`<section class="monologue-block"><p class="monologue-intro">${escape(intro)}</p><p class="monologue-lead">Remember to say:</p><ul class="monologue-points">${points.map(point=>`<li>${escape(point)}</li>`).join('')}</ul>${footer?`<p>${escape(footer)}</p>`:''}</section>`).join('')}</div>`;
}
export function monologueGroups(text){
 return text.split(/(?=[T\u0422]ask\s+3\.)/).filter(s=>s.trim()).map(monologueParts);
}
