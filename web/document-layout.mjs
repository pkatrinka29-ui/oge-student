import {escapeHTML as e} from './student-layout.mjs';
export const flowText=s=>String(s??'').replace(/\s+/g,' ').trim();
export function paragraphs(text){
 return String(text).trim().split(/\n\s*\n|\n(?= {3,}\S)/).map(flowText).filter(Boolean);
}
export function headingParts(b){
 const matches=[...b.text.matchAll(/(?:^|\n)\s*([A-F])\.\s*/g)];
 return matches.map((m,i)=>({letter:m[1],text:flowText(b.text.slice(m.index+m[0].length,matches[i+1]?.index??b.text.length).replace(/\n\s*Text\s+A\s+B[\s\S]*$/,''))}));
}
export function headingList(b){
 return `<ol class="heading-options">${b.items[0].choices.map(t=>`<li>${e(flowText(t.replace(/^\d+\.\s*/,'')))}</li>`).join('')}</ol>`;
}
export function cleanDocument(text){
 return paragraphs(text).map(t=>`<p${/^(Read the text and decide|Determine which|Task [13]\.|You have received an email|Write (a message|100)|Remember the rules)/i.test(t)?' class="document-instruction"':''}>${e(t)}</p>`).join('');
}
