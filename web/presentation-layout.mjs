import {flowText,headingList,cleanDocument} from './document-layout.mjs';
import {escapeHTML as e,examInput} from './student-layout.mjs';
export function markedText(text){return e(text).replace(/(^|\n)(\s*)([A-F]|\d{1,2})([.)])(?=\s)/g,'$1$2<span class="source-marker">$3$4</span>').replace(/\bTask (\d)\./g,'Task <span class="source-marker">$1.</span>');}
function itemState(result,number){const r=result?.results.find(x=>x.number===number);return r?(r.pending?'pending':r.correct?'correct':'wrong'):''}
function mark(result,number){const r=result?.results.find(x=>x.number===number);return r?`<span class="inline-mark ${itemState(result,number)}" aria-label="${r.pending?'Ожидает проверки':r.correct?'Верно':'Неверно'}">${r.pending?'…':r.correct?'✓':'×'}</span>`:''}
export function renderPresentation(b,values={},result=null){
 const locked=false;
 if(b.type==='grammar'||b.type==='wordformation'){
  const gapHTML=text=>markedText(flowText(text)).replace(/\[(\d+)\]/g,(_,number)=>`<span class="embedded-gap ${itemState(result,number)}"><label><span class="source-marker">${number}</span><input data-answer="${number}" data-exam-word value="${e(String(values[number]??'').toUpperCase())}" aria-label="Ответ ${number}" autocomplete="off" spellcheck="false" ${locked?'disabled':''}></label>${mark(result,number)}</span>`);
  return `<div class="presentation-instruction">Преобразуйте слова справа. Ответы пишите ЗАГЛАВНЫМИ БУКВАМИ, без пробелов.</div><div class="transformation-table"><div class="transformation-head"><span>Текст и ответы</span><span>Исходное слово</span></div>${transformationRows(b.text).map(text=>`<div class="transformation-row"><div class="transformation-sentence">${gapHTML(text)}</div><div class="transformation-bases">${[...text.matchAll(/\[(\d+)\]/g)].map(m=>`<div class="transform-word"><span class="source-marker">${m[1]}</span><strong>${e(b.items.find(it=>it.number===m[1])?.prompt??'').toUpperCase()}</strong></div>`).join('')}</div></div>`).join('')}</div>`;
 }
 if(b.type==='headings'){
  const matches=[...b.text.matchAll(/(?:^|\n)\s*([A-F])\.\s*/g)];
  const intro=matches.length?b.text.slice(0,matches[0].index):b.text;
  const paragraphs=matches.map((m,i)=>({letter:m[1],text:b.text.slice(m.index+m[0].length,matches[i+1]?.index??b.text.length).replace(/\n\s*Text\s+A\s+B[\s\S]*$/,'').trim()}));
  return `<div class="presentation-instruction">Прочитайте текст и выберите подходящий заголовок. Один заголовок лишний.</div><div class="document heading-intro">${headingList(b)}</div><div class="embedded-readings">${paragraphs.map(p=>{
   const it=b.items.find(x=>x.number==='12'+p.letter);if(!it)return '';
   const value=values[it.number]??'';
   return `<section class="embedded-reading ${itemState(result,it.number)}"><h3>Текст <span class="source-marker">${p.letter}</span> ${mark(result,it.number)}</h3><p>${e(p.text.replace(/\s+/g,' '))}</p><label class="embedded-heading-label">Заголовок для текста <span class="source-marker">${p.letter}</span><select data-answer="${it.number}" aria-label="Ответ ${it.number}" ${locked?'disabled':''}><option value="">Выберите заголовок…</option>${it.choices.map((choice,i)=>`<option value="${i+1}" ${String(value)===String(i+1)?'selected':''}>${e(choice)}</option>`).join('')}</select></label>${value?`<div class="selected-heading">${e(it.choices[+value-1])}</div>`:''}</section>`;
  }).join('')}</div>`;
 }
 if(b.type==='reading'){
  const story=b.text.split(/\n\s*13\.\s/)[0];
  return `<div class="document">${cleanDocument(story)}</div><section class="embedded-readings">${b.items.map(it=>`<fieldset class="listening-question ${itemState(result,it.number)}"><legend><span class="source-marker">${it.number}.</span> ${e(it.prompt)} ${mark(result,it.number)}</legend><div class="inline-choices">${it.choices.map((text,i)=>`<label class="answer-choice"><span><b>${i+1})</b> ${e(text)}</span><input type="radio" data-answer="${it.number}" name="answer-${it.number}" value="${i+1}" ${String(values[it.number]??'')===String(i+1)?'checked':''} ${locked?'disabled':''} aria-label="${it.number}: ${i+1}. ${e(text)}"><span class="square-check" aria-hidden="true"></span></label>`).join('')}</div></fieldset>`).join('')}</section>`;
 }
 return `<div class="document">${cleanDocument(b.text)}</div>`;
}

export function transformationRows(text){
 const rows=[];let pending='';
 for(const part of text.match(/[^.!?]+[.!?]+[”"’]?|[^.!?]+$/g)??[]){
  pending+=part;
  if(/\[\d+\]/.test(pending)&&!/\b(?:Mr|Mrs|Ms|Dr|Prof|St)\.$/.test(pending.trim())){rows.push(pending);pending=''}
 }
 if(pending){if(rows.length)rows[rows.length-1]+=pending;else rows.push(pending)}
 return rows;
}
