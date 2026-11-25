import {escapeHTML as e} from './student-layout.mjs';

// Long silent response windows, rather than equal divisions of track duration.
export function findResponseWindows(samples,sampleRate){
 const step=Math.max(1,Math.round(sampleRate*.1)),windows=[];let start=null;
 for(let offset=0;offset<samples.length;offset+=step){
  let energy=0,count=0;
  for(let j=offset;j<Math.min(offset+step,samples.length);j+=8){energy+=samples[j]*samples[j];count++}
  const quiet=Math.sqrt(energy/Math.max(1,count))<.003;
  if(quiet&&start===null)start=offset/sampleRate;
  if((!quiet||offset+step>=samples.length)&&start!==null){
   const end=Math.min(offset+(!quiet?0:step),samples.length)/sampleRate;
   if(end-start>=20)windows.push({start,end});start=null;
  }
 }
 return windows.length===6?windows:[];
}
export function questionProgress(windows,time){
 return Array.from({length:6},(_,i)=>({asked:!!windows[i]&&time>=windows[i].start,answering:!!windows[i]&&time>=windows[i].start&&time<windows[i].end}));
}
const timingCache=new Map();
export function loadResponseWindows(url){
 if(!timingCache.has(url))timingCache.set(url,(async()=>{
  const response=await fetch(url);if(!response.ok)throw Error('Audio unavailable');
  const context=new OfflineAudioContext(1,1,16000);
  const buffer=await context.decodeAudioData(await response.arrayBuffer());
  return findResponseWindows(buffer.getChannelData(0),buffer.sampleRate);
 })().catch(()=>[]));
 return timingCache.get(url);
}
const criteria={
 aloud:[['Фонетическая сторона речи · максимум 2',[
  ['2','Речь воспринимается легко, нет необоснованных пауз; ударение, интонация и произношение практически без нарушений. Не более 5 фонетических ошибок, в том числе 1–2, искажающих смысл.'],
  ['1','Речь достаточно понятна, но есть необоснованные паузы. Не более 7 фонетических ошибок, в том числе 3, искажающих смысл.'],
  ['0','Речь воспринимается с трудом из-за пауз, запинок и произношения; либо более 7 фонетических ошибок; либо 4 и более ошибки, искажающие смысл.']
 ]]],
 interview:[['Каждый ответ оценивается отдельно · всего 6',[
  ['1','Полный ответ на заданный вопрос. Отдельные фонетические, лексические и грамматические погрешности не мешают пониманию.'],
  ['0','Ответ отсутствует, не соответствует вопросу, дан словом или словосочетанием; и/или ошибки мешают пониманию.']
 ]]],
 talk:[['К1 · Решение коммуникативной задачи · максимум 3',[
  ['3','Все 4 аспекта раскрыты полно, точно и развёрнуто. Объём: 10–12 фраз.'],
  ['2','Цель общения достигнута, один аспект раскрыт неполностью. Объём: 8–9 фраз.'],
  ['1','Задание выполнено частично: случаи, не соответствующие 3, 2 и 0 баллам. Объём: 6–7 фраз.'],
  ['0','Цель общения не достигнута: 3 аспекта не раскрыты. Объём: 5 и менее фраз.']
 ]],['К2 · Организация высказывания · максимум 2',[
  ['2','Логичное завершённое высказывание, есть вступление и заключение; средства логической связи использованы правильно.'],
  ['1','Высказывание в основном логично; нет вступления ИЛИ заключения; есть 1–3 ошибки в логике / средствах связи.'],
  ['0','Нет вступления И заключения; и/или 4 и более ошибки в логике / средствах связи.']
 ]],['К3 · Языковое оформление · максимум 2',[
  ['2','Словарь и грамматика соответствуют задаче. Не более 4 негрубых лексико-грамматических и/или не более 3 негрубых фонетических ошибок.'],
  ['1','Не более 5 негрубых лексико-грамматических и/или не более 4 негрубых фонетических ошибок.'],
  ['0','Ошибки затрудняют понимание: 6 и более лексико-грамматических и/или 5 и более фонетических; либо более 3 грубых ошибок.']
 ]]]
};
export function renderOralCriteria(type,scorePanel=''){
 return `<section class="oral-criteria"><details><summary>Критерии оценивания · ${type==='aloud'?'2 балла':type==='interview'?'6 баллов':'7 баллов'}</summary><p class="source-meta">По предоставленной демоверсии ОГЭ 2027, устная часть, печатные страницы 6–8. Краткая памятка.</p>${criteria[type].map(([title,rows])=>`<h4>${e(title)}</h4><table><thead><tr><th>Баллы</th><th>Как оценить ответ</th></tr></thead><tbody>${rows.map(([n,text])=>`<tr><th>${n}</th><td>${e(text)}</td></tr>`).join('')}</tbody></table>`).join('')}${type==='talk'?'<p class="notice info">При К1 = 0 всё задание оценивается в 0 баллов. Между всеми частями высказывания нужны логические связки.</p>':''}${scorePanel}</details></section>`;
}
