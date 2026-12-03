import {nextTask,previousTask,skippedTasks} from './skip-navigation.mjs';
import {renderHomeScreen} from './home-screen.mjs';
import {createFloatingPlayer} from './floating-player.mjs';
import {bindAnswerInputs} from './answer-input.mjs';
import {cleanDocument} from './document-layout.mjs';
import {gradeBlock,manualTotal} from './grading.mjs';
import {renderListening,renderOral,oralTitle,examInput} from './student-layout.mjs';
import {renderPresentation,markedText} from './presentation-layout.mjs';
import {beginParallelCapture} from './audio-session.mjs?v=20261203';
import {loadResponseWindows,questionProgress,renderOralCriteria} from './oral-tools.mjs';
import {readRecording,saveRecording} from './recording-store.mjs';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sourceURL=name=>'./sources/'+encodeURIComponent(name);
const safeRead=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}};
const studentMode=true;
if(studentMode)document.body.classList.add('student-mode');
let course,kimId=1,sectionId='listening',blockIndex=0,teacher=false,focus=false,zoom=100;
let attempts=safeRead('oge-student:attempts',{}),keyConfig={},notes=safeRead('oge-student:notes',{}),audioConfig={};
// Clear only obsolete selections that reproduce the former incorrect defaults.
if(!safeRead('oge-student:interview-audit-20261203',false)){
 const obsolete={3:'7 City, town, village.mp3',6:'10 Daily routines.mp3',7:'10 Daily routines.mp3',8:'11 Eating habits.mp3',17:'2 Holidays and special days.mp3',22:'16 Mobile phones.mp3',26:'1 School.mp3'};
 for(const [number,file] of Object.entries(obsolete)){const id='interview-kim-'+number;if(audioConfig[id]?.file===file)delete audioConfig[id]}
 try{localStorage.setItem('oge-student:audio',JSON.stringify(audioConfig));localStorage.setItem('oge-student:interview-audit-20261203','true')}catch{}
}
let currentView='home',timer={left:1800,deadline:null},timerHandle,recorder=null,recStream=null,recChunks=[],recUrls={},recId=null;
let recBusy=false,recStartedAt=0,recMime={},showAssistantQuestions=false,assistantPlaybackBlocked=false;
let recBlobs={},recSaved={},recLoaded=new Set(),responseWindows=[],timingRequest=0;
const player=createFloatingPlayer();
const recordingKey=id=>`${kimId}:${id}`;
const kim=()=>[...course.kims,...(course.practice?[course.practice]:[])].find(k=>k.id===kimId),section=()=>kim().sections.find(s=>s.id===sectionId),block=()=>course.blocks[section().blocks[blockIndex]];
const attempt=()=>attempts[kimId]??=( {values:{},scores:{},manual:{},writing:{}} );
const blockValues=id=>attempt().values[id]??={};
const variantAudioURL=(kind='audio')=>sourceURL(block().audio??'');
const hasAudio=type=>kim().sections.some(s=>s.blocks.some(id=>course.blocks[id].type===type&&!!(audioConfig[id]?.file??course.blocks[id].audio)));
const approved=b=>b.keyStatus!=='draft'||keyConfig[b.id]?.approved===true;
const grade=b=>gradeBlock(b,blockValues(b.id),approved(b),keyConfig[b.id]?.answers);
const store=()=>{localStorage.setItem('oge-student:attempts',JSON.stringify(attempts));localStorage.setItem('oge-student:keys',JSON.stringify(keyConfig));localStorage.setItem('oge-student:notes',JSON.stringify(notes));localStorage.setItem('oge-student:audio',JSON.stringify(audioConfig));};
function toast(t){const n=$('#toast');n.textContent=t;n.style.display='block';setTimeout(()=>n.style.display='none',3200)}
function modal(title,html){const m=$('#modal');$('#modal-content').innerHTML=`<h2>${esc(title)}</h2>${html}`;if(!m.open)m.showModal();return m}
$('#modal .modal-close').onclick=()=>$('#modal').close();
$('#modal').addEventListener('close',()=>{if(recorder?.state==='recording')stopRecording()});
function scoreSummary(s){
 if(studentMode)return null;
 const saved=attempt().scores[s.id];if(!saved)return null;
 if(saved.version===course.version)return saved;
 let score=0,pending=0;const details={};
 for(const id of s.blocks){const b=course.blocks[id];if(b.keyStatus==='manual'){const n=manualTotal(b.type,attempt().manual[id]??{});score+=n??0;pending+=n===null?b.max:0;details[id]={score:n,max:b.max,manual:true}}else{const r=grade(b);score+=r.score;pending+=r.pending;details[id]=r}}
 return attempt().scores[s.id]={...saved,score,pending,details,version:course.version};
}
function render(){
 if(currentView==='home'){document.body.classList.remove('focus');$('#app').innerHTML=renderHomeScreen(course);player.update(null);$$('[data-open-kim]').forEach(el=>el.onclick=()=>openVariant(+el.dataset.openKim));document.documentElement.style.setProperty('--header-height','0px');return;}
 const criteriaOpen=!!$('.oral-criteria details[open]');
 const s=section(),b=block(),a=attempt();
 document.body.classList.toggle('focus',focus);
 $('#app').innerHTML=`<header><div class="brand"><img src="./web/assets/deal-pp-logo.svg" alt="DEAL PP"></div><div class="header-title"><strong>ОГЭ · English</strong><div class="subtitle">Материалы 2026–2027 · презентация для урока</div></div><div class="toolbar lesson-toolbar"><button id="home" class="home-nav-button" title="Выбор варианта">⌂ <span>Меню</span></button><button id="timer" class="timer" title="Таймер раздела">◷ ${timerLabel()}</button><button id="board" class="tool-pill" title="Открыть доску"><span class="pill-icon">▧</span> Доска</button><button id="focus" class="tool-pill ${focus?'active':''}" title="Увеличить материал">${focus?'Вернуть панели':'Презентация'}</button><button id="teacher" title="Инструменты преподавателя" class="tool-pill ${teacher?'active':''}">${teacher?'Учитель ✓':'Учитель'}</button>${focus&&currentView==='lesson'&&b.keyStatus!=='manual'?'<button id="presentation-check" class="primary">Проверить ответы</button>':''}${focus&&oralTitle(b.type)?`<button id="presentation-record" class="${recId===b.id?'recording':'primary'}" ${recBusy&&recId!==b.id?'disabled':''}>${recId===b.id?'■ Остановить запись':b.type==='interview'?'● Начать опрос и запись':'● Записать ответ'}</button><button id="presentation-download" ${!recUrls[recordingKey(b.id)]||recBusy?'disabled':''}>Скачать мою запись</button>`:''}${courseDownloads()}<button id="fullscreen" aria-label="Полный экран">⛶</button></div></header>
 <div class="shell"><aside><div class="course"><div><div class="eyebrow">Ваш курс</div><h2>30 КИМов + практика</h2><span class="badge">Сборка для проверки</span></div><select class="kim-select" aria-label="Выбрать КИМ">${[...course.kims,...(course.practice?[course.practice]:[])].map(k=>`<option value="${k.id}" ${k.id===kimId?'selected':''}>${esc(k.title)}</option>`).join('')}</select></div><nav class="section-nav" aria-label="Разделы КИМа">${kim().sections.map((x,i)=>{const score=scoreSummary(x);return `<button class="nav-item ${x.id===sectionId&&currentView==='lesson'?'active':''}" data-section="${x.id}"><span class="idx">${i+1}</span><span><strong>${esc(x.title)}</strong><small>${score?`${score.score} / ${x.max}${score.pending?' · не всё оценено':''}`:`${kimId===31?x.tasks:`Задания ${x.tasks} · ${x.max} баллов`}`}</small></span></button>`}).join('')}</nav><div class="side-bottom"><div class="eyebrow">Результаты</div><div class="progress-bar"><span style="width:${Object.keys(a.scores).length*100/kim().sections.length}%"></span></div><div class="subtitle">Завершено разделов: ${Object.keys(a.scores).length} / ${kim().sections.length}</div><button id="results">${kimId===31?"Итоги практики":"Итоги КИМа"}</button><button id="audit">Сверка материалов</button><button id="new-attempt" class="ghost">Новая попытка</button><div class="source-meta" style="margin-top:16px">Сохраняется на этом компьютере<br>Работает без интернета</div></div></aside><main>${currentView==='audit'?renderAudit():currentView==='results'?renderResults():renderLesson(s,b)}</main></div>`;
 if(criteriaOpen&&$('.oral-criteria details'))$('.oral-criteria details').open=true;
 if(studentMode){$$('#teacher,#audit,#edit-keys,#board,#focus,#presentation-check,#check-current,#change-answers,#results,#show-results-mobile,[data-source],.embedded-check,.notes,.oral-criteria').forEach(el=>el.remove());$$('#course-downloads a').filter(el=>/\/download\/teacher(?:-pdf)?\//.test(el.getAttribute('href'))).forEach(el=>el.remove());}
 if(studentMode){const button=document.createElement('button');button.id='download-student-answers';button.className='primary';button.textContent='Скачать ответы';$('.lesson-toolbar').append(button);const finish=$('#finish');if(finish)finish.textContent='Скачать ответы';const info=$('.section-finish > div');if(info)info.innerHTML='<strong>Выполните задания КИМа</strong><p>Когда закончите, скачайте ответы и отправьте файл преподавателю.</p>';const progress=$('.side-bottom .progress-bar');progress?.remove();const subtitle=$('.side-bottom > .subtitle');subtitle?.remove();}
 bind();updateTimer();restoreRecording();requestAnimationFrame(()=>document.documentElement.style.setProperty('--header-height',document.querySelector('header').offsetHeight+'px'));
 player.update(currentView==='lesson'?{key:kimId+':'+b.id,file:audioConfig[b.id]?.file??b.audio,source:sourceURL(audioConfig[b.id]?.file??b.audio??''),download:variantAudioURL(b.type==='interview'?'assistant':'listening'),interview:b.type==='interview',teacher,confirmed:audioConfig[b.id]?.confirmed||b.audioStatus!=='candidate-unverified',showQuestions:showAssistantQuestions,onQuestions:()=>{showAssistantQuestions=!showAssistantQuestions;render()},onChoose:chooseAudio,onEnded:()=>{if(recId===block().id&&recorder?.state==='recording')stopRecording()}}:null);
 prepareQuestionProgress();
}
function renderLesson(s,b){
 const done=scoreSummary(s);
 const skipped=skippedTasks(kim(),attempt().skipped);
 const checked=!studentMode&&(done||attempt().checks?.[b.id]);
 const statuses=s.blocks.map(id=>course.blocks[id]).filter(b=>b.keyStatus==='draft'&&!approved(b));
 return `<div class="section-heading"><div><div class="eyebrow">${kim().title} / раздел ${kim().sections.indexOf(s)+1}</div><h1>${esc(s.title)}</h1><p>${kimId===31?`${s.tasks} · без ограничения времени`:`Задания ${s.tasks} · ${s.minutes} минут · максимум ${s.max} баллов`}</p></div><span class="badge blue">Материал из исходного PDF</span></div>
 <div class="summary-strip"><strong>${done?`${done.score} / ${s.max}`:'Работаем с заданиями'}</strong><span>${done?(done.pending?`Ещё не оценено: ${done.pending} баллов`:'Раздел проверен'):'Ответы сохраняются автоматически'}</span><span class="right">${blockIndex+1} / ${s.blocks.length}</span></div>
 ${statuses.length?'<div class="notice">Ключи к грамматике и словообразованию пока предварительные. До подтверждения преподавателем этот раздел не получает автоматический балл.</div>':''}
 ${kimId===31?`<label class="practice-picker">Выбрать задание<select id="practice-block">${s.blocks.map((id,i)=>`<option value="${i}" ${i===blockIndex?'selected':''}>${esc(course.blocks[id].practiceTitle??course.blocks[id].title)}${attempt().skipped?.[id]?' · Пропущено':''}</option>`).join('')}</select></label>`:`<div class="section-tabs ${s.id==='speaking'?'oral-tabs':''}">${s.blocks.map((id,i)=>`<button data-block="${i}" class="${i===blockIndex?'active':''}">${esc(oralTitle(course.blocks[id].type)??course.blocks[id].title)}${attempt().skipped?.[id]?'<span class="skip-tab-mark">Пропущено</span>':''}</button>`).join('')}</div>`}
 <div class="lesson-layout ${oralTitle(b.type)?'oral-layout':b.type==='listening'?'inline-layout':''}"><article class="paper"><div class="paper-title"><h2>${esc(oralTitle(b.type)??b.title)}</h2><span class="page-no">с. ${b.source.page}</span>${b.type!=='interview'||teacher?`<button data-source="${esc(b.source.file)}" data-page="${b.source.page}" class="ghost" title="Посмотреть исходную страницу">Оригинал ↗</button>`:''}</div>
 ${b.type==='interview'&&!(audioConfig[b.id]?.file??b.audio)?`<div class="notice">Для этого набора вопросов не назначена аудиозапись. В PDF напечатаны все шесть исходных вопросов. <button id="choose-missing-audio">Выбрать соответствующее аудио</button><button id="toggle-missing-questions" aria-expanded="${showAssistantQuestions}">${showAssistantQuestions?'Скрыть вопросы':'Показать вопросы'}</button></div>`:''}${b.warning?`<div class="notice" style="margin:15px 22px">${esc(b.warning)}</div>`:''}
 ${b.type==='listening'?renderListening(b,blockValues(b.id),checked?grade(b):null):oralTitle(b.type)?renderOral(b,{showQuestions:showAssistantQuestions}):['headings','reading','grammar','wordformation'].includes(b.type)||focus?renderPresentation(b,blockValues(b.id),checked?grade(b):null):`<div class="document ${['headings','reading'].includes(b.type)?'compact':''}" style="font-size:${18*zoom/100}px">${cleanDocument(b.text).replace(/\[(\d+)\]/g,'<span class="gap">$1</span>')}</div>`}
 ${oralTitle(b.type)?renderOralCriteria(b.type,renderManual(b)):focus&&b.type==='writing'?renderWriting(b):''}
 ${b.keyStatus!=='manual'?renderCheckControls(b,checked):''}
 <div class="notes"><details><summary>Заметки к заданию</summary><textarea id="notes" aria-label="Заметки к заданию">${esc(notes[b.id]??'')}</textarea></details><div class="source-meta" style="margin-top:12px">Источник: ${esc(b.source.file)} · страница ${b.source.page}${b.oldVariant?' · старый вариант '+b.oldVariant:''}</div></div></article>
 ${oralTitle(b.type)?`<section class="oral-tools">${renderRecording(b)}</section>`:['listening','headings','reading','grammar','wordformation'].includes(b.type)||focus?'':b.keyStatus==='manual'?renderManual(b):renderAnswers(b,checked)}</div>
 <div class="task-skip-status">${attempt().skipped?.[b.id]?`<span>↷ Это задание отложено</span><button id="clear-skip" class="ghost">✓ Убрать отметку</button>`:skipped.length?`<span>Отложено заданий: ${skipped.length}</span>`:''}</div><div class="section-finish"><div><strong>${done?'Результат раздела сохранён':'Завершение раздела'}</strong><p>${s.id==='speaking'||s.id==='writing'?'Заполните оценки по критериям для всех заданий раздела.':'Проверьте все ответы перед завершением. Незавершённые ответы будут считаться пропущенными.'}</p></div><div class="toolbar"><button id="prev-block" ${!previousTask(kim(),sectionId,blockIndex)&&!attempt().navigationHistory?.length?'disabled':''}>← Назад к заданию</button><button id="skip-task" class="skip-task">Пропустить задание ↷</button><button id="return-skipped" class="return-skipped" ${skipped.length?'':'disabled'}>К пропущенным${skipped.length?` · ${skipped.length}`:''}</button>${blockIndex<s.blocks.length-1?'<button id="next-block" class="primary">Продолжить →</button>':'<button id="finish" class="primary">Завершить раздел</button>'}</div></div>
 <div class="lesson-footer"><button id="zoom-out" class="ghost" aria-label="Уменьшить шрифт">A−</button><span style="padding:10px">${zoom}%</span><button id="zoom-in" class="ghost" aria-label="Увеличить шрифт">A+</button><button id="show-results-mobile" class="ghost">Итоги</button></div>`;
}
function renderAnswers(b,done){
 const values=blockValues(b.id),r=done?grade(b):null,locked=false;
 return `<section class="answer-panel"><div class="answer-head"><h3>${b.type==='headings'?'Выберите заголовки':'Лист ответов'}</h3><p>${b.type==='headings'?'Для каждого текста выберите один из семи полных заголовков.':['grammar','wordformation'].includes(b.type)?'ЗАГЛАВНЫМИ БУКВАМИ · БЕЗ ПРОБЕЛОВ':'После завершения раздела — автоматическая проверка.'}</p></div><div class="answer-list">${b.items.map((it,i)=>{
 const itemR=r?.results[i],status=itemR?(itemR.pending?'pending':itemR.correct?'correct':'wrong'):'';
 const value=it.kind==='word'?String(values[it.number]??'').toUpperCase():values[it.number]??'';
 let field='';
 if(it.kind==='choice')field=`<div class="radio-options">${it.choices.map((choice,n)=>`<label class="radio-choice"><input data-answer="${esc(it.number)}" type="radio" name="answer-${esc(it.number)}" value="${n+1}" ${String(value)===String(n+1)?'checked':''} ${locked?'disabled':''} aria-label="${n+1}. ${esc(choice)}"><span>${n+1}${b.type==='reading'?' · '+esc(choice):''}</span></label>`).join('')}</div>`;
 else if(it.kind==='select')field=`<select data-answer="${esc(it.number)}" aria-label="Ответ ${esc(it.number)}" ${locked?'disabled':''}><option value="">Выберите заголовок…</option>${it.choices.map((choice,n)=>`<option value="${n+1}" ${String(value)===String(n+1)?'selected':''}>${esc(choice)}</option>`).join('')}</select>${b.type==='headings'&&value?`<div class="selected-heading">${esc(it.choices[Number(value)-1])}</div>`:''}`;
 else field=`<input data-answer="${esc(it.number)}" data-exam-word value="${esc(value)}" aria-label="Ответ ${esc(it.number)}" autocomplete="off" spellcheck="false" placeholder="ВПИШИТЕ ОТВЕТ" ${locked?'disabled':''}>`;
 return `<div class="answer-row ${status}"><div class="question-label"><span class="num">${esc(it.number)}</span><span>${esc(it.prompt)}</span>${itemR?`<span class="result-icon">${itemR.pending?'…':itemR.correct?'✓':'×'}</span>`:''}</div>${field}</div>`;
 }).join('')}</div></section>`;
}
const manualDefs={writing:{labels:['К1 · Решение коммуникативной задачи','К2 · Организация текста','К3 · Лексико-грамматическое оформление','К4 · Орфография и пунктуация'],max:[3,2,3,2]},aloud:{labels:['Фонетическая сторона речи'],max:[2]},interview:{labels:['Ответ на вопрос 1','Ответ на вопрос 2','Ответ на вопрос 3','Ответ на вопрос 4','Ответ на вопрос 5','Ответ на вопрос 6'],max:[1,1,1,1,1,1]},talk:{labels:['К1 · Решение коммуникативной задачи','К2 · Организация высказывания','К3 · Языковое оформление'],max:[3,2,2]}};
function renderWriting(b){
 const text=attempt().writing[b.id]??'',count=text.trim()?text.trim().split(/\s+/).length:0;
 return `<section class="presentation-writing"><h3>Ваше письмо</h3><textarea class="writing-area" id="writing" placeholder="Напишите ответ на английском…" aria-label="Электронное письмо">${esc(text)}</textarea><div id="word-count" class="word-count ${count&&(count<100||count>120)?'warn':''}">Слов: ${count} · задание: 100–120</div></section>`;
}
function renderCheckControls(b,checked){
 if(studentMode)return '';
 const r=checked?grade(b):null;
 return `<div class="embedded-check"><div><strong>${r?`${r.score} / ${b.max}`:'Проверка ответов'}</strong><p>${r?(r.pending?'Часть ответов ожидает проверки':'Верно и неверно отмечены в задании. Ключи не показываются.'):'Введите ответы прямо в задании и нажмите «Проверить ответы».'}</p></div><div class="toolbar">${checked?'<button id="change-answers">Изменить ответы</button>':''}<button id="check-current" class="primary">Проверить ответы</button></div></div>`;
}
function renderRecording(b){
 const key=recordingKey(b.id),active=recId===b.id,busy=recBusy&&!active,interview=b.type==='interview',file=audioConfig[b.id]?.file??b.audio;
 const ready=!!recUrls[key]&&!recBusy,ext=(recMime[key]??'').includes('mp4')?'m4a':(recMime[key]??'').includes('ogg')?'ogg':(recMime[key]??'').includes('wav')?'wav':'webm';
 return `<section class="recording-panel"><div class="task-label">ВАШ УСТНЫЙ ОТВЕТ</div><h3>${interview?'Опрос и запись':'Запись ответа'}</h3><p>${interview?'Слушайте вопрос, после сигнала отвечайте. Микрофон записывает весь опрос непрерывно.':'Прочитайте задание. Нажмите кнопку и произнесите ответ вслух.'}</p><div class="rec-control"><button id="record" class="${active?'recording':'primary'}" ${busy||interview&&!file?'disabled':''}>${active?'■ Остановить запись':interview?'● Начать опрос и запись':'● Записать ответ'}</button><span class="recording-time" role="status">${active?'Идёт запись · 00:00':''}</span>${active&&interview&&assistantPlaybackBlocked?`<button id="resume-assistant" class="primary">▶ Включить вопросы</button><p class="notice">Запись идёт. Нажмите кнопку, чтобы запустить вопросы.</p>`:''}<button id="listen-recording" ${ready?'':'disabled'}>▶ Переслушать свою запись</button>${recUrls[key]?`<audio class="recorded-answer" controls src="${recUrls[key]}" aria-label="Моя запись"></audio>`:''}<button id="save-recording" ${ready&&!recSaved[key]?'':'disabled'}>${recSaved[key]?'✓ Сохранено в приложении':'Сохранить в приложении'}</button><button id="download-recording" ${ready?'':'disabled'} data-recording-name="KIM-${kimId}-${b.id}.${ext}">Скачать мою запись</button></div><p class="source-meta">После записи: переслушайте → сохраните в приложении или скачайте файл. Сохранённый ответ доступен в этом браузере после перезапуска.</p></section>`;
}
async function restoreRecording(){
 const b=block();if(!oralTitle(b.type))return;const key=recordingKey(b.id);
 if(recLoaded.has(key))return;recLoaded.add(key);
 try{const saved=await readRecording(key);if(saved&&!recBlobs[key]){recBlobs[key]=saved.blob;recMime[key]=saved.mime;recUrls[key]=URL.createObjectURL(saved.blob);recSaved[key]=true;if(recordingKey(block().id)===key&&!recBusy)render()}}catch{toast('Не удалось открыть сохранённую запись. Проверьте доступное место в браузере.')}
}
function updateQuestions(){
 const audio=$('#assistant-audio');if(!audio)return;
 const states=questionProgress(responseWindows,audio.currentTime);
 $$('[data-question]').forEach((el,i)=>{el.disabled=!responseWindows.length||recBusy;el.classList.toggle('asked',states[i].asked);el.classList.toggle('answering',states[i].answering);el.setAttribute('aria-label',`Вопрос ${i+1}: ${states[i].asked?'задан':'ожидает'}`);el.querySelector('small').textContent=states[i].answering?'отвечайте':states[i].asked?'задан':'ожидает'});
 const status=$('.question-status');if(status){const current=states.findIndex(x=>x.answering);status.textContent=!responseWindows.length?'В этом аудио не удалось выделить шесть пауз для ответов.':current>=0?`Вопрос ${current+1} задан · отвечайте после сигнала`:`Задано вопросов: ${states.filter(x=>x.asked).length} из 6`}
}
function prepareQuestionProgress(){
 const audio=$('#assistant-audio');const token=++timingRequest;responseWindows=[];
 if(!audio)return;audio.ontimeupdate=updateQuestions;audio.onseeked=updateQuestions;
 $$('[data-question]').forEach((el,i)=>el.onclick=()=>{if(!recBusy&&responseWindows[i]){audio.currentTime=responseWindows[i].start;updateQuestions()}});
 loadResponseWindows(audio.src).then(windows=>{if(token!==timingRequest)return;responseWindows=windows;updateQuestions()});
}

function renderManual(b){
 const def=manualDefs[b.type],cr=attempt().manual[b.id]??{},text=attempt().writing[b.id]??'',words=text.trim()?text.trim().split(/\s+/).length:0;
 return `<section class="answer-panel"><div class="answer-head"><h3>${b.type==='writing'?'Ответ ученика':'Устный ответ'}</h3><p>Оценивает преподаватель · максимум ${b.max} баллов</p></div><div class="manual-body">
 ${b.type==='writing'?`<textarea class="writing-area" id="writing" placeholder="Напишите ответ на английском…" aria-label="Электронное письмо">${esc(text)}</textarea><div id="word-count" class="word-count ${words&& (words<100||words>120)?'warn':''}">Слов: ${words} · задание: 100–120</div>`:`<div class="notice info">${b.type==='aloud'?'Подготовка 1:30 · чтение до 2:00':b.type==='interview'?'Шесть полных ответов · до 40 секунд каждый':'Подготовка 1:30 · монолог до 2:00 · 10–12 фраз'}</div>`}
 <h4 style="margin-bottom:5px">Баллы по критериям</h4>${teacher?def.labels.map((label,i)=>`<label>${esc(label)}<select data-criterion="${i}" aria-label="${esc(label)}"><option value="">—</option>${Array.from({length:def.max[i]+1},(_,n)=>`<option value="${n}" ${cr[i]!==undefined&&+cr[i]===n?'selected':''}>${n}</option>`).join('')}</select></label>`).join(''):'<p class="source-meta">Включите режим «Учитель», чтобы выставить баллы.</p>'}
 ${b.type==='writing'||b.type==='talk'?'<p class="source-meta">При К1 = 0 всё задание оценивается в 0 баллов.</p>':''}
 <strong>Оценка: ${manualTotal(b.type,cr)??'не выставлена'} / ${b.max}</strong><button class="criteria-link ghost" id="criteria">Открыть критерии демоверсии</button></div></section>`;
}
function renderResults(){
 if(studentMode)return `<h1>Ответы сохранены</h1><p>Скачайте ответы и отправьте файл преподавателю.</p><button id="download-student-answers" class="primary">Скачать ответы</button>`;
 const sections=kim().sections;let sum=0,pending=0;for(const s of sections){const r=scoreSummary(s);sum+=r?.score??0;pending+=r?r.pending:s.max;}
 return `<div class="section-heading"><div><div class="eyebrow">${kim().title}</div><h1>Результаты работы</h1><p>Сумма баллов по завершённым разделам</p></div><button id="export-results">Сохранить результат</button></div><div class="summary-strip"><strong>${sum} / ${sections.reduce((n,s)=>n+s.max,0)}</strong><span>${pending?`Результат предварительный · не оценено ${pending} баллов`:'Все разделы оценены'}</span></div><div class="cards">${sections.map(s=>{const r=scoreSummary(s);return `<article class="card"><div class="eyebrow">Задания ${s.tasks}</div><h3>${esc(s.title)}</h3><div class="big">${r?r.score:'—'} <span class="subtitle">/ ${s.max}</span></div><p>${!r?'Раздел ещё не завершён':r.pending?'Часть ответов ожидает проверки':'Раздел оценён'}</p><button data-section="${s.id}">Открыть раздел →</button></article>`}).join('')}</div><div class="notice info" style="margin-top:25px">Баллы не переводятся в школьную отметку: шкала перевода на 2027 год не приложена. Письмо и говорение получают баллы после оценки преподавателем.</div>`;
}
function renderAudit(){const r=course.report;return `<div class="section-heading"><div><div class="eyebrow">Сопоставление источников</div><h1>Сверка материалов</h1><p>Основа — первый сборник 1-OGE_FIPI_.pdf. Нумерация старых вариантов сохранена в связях.</p></div><button id="export-audit">Сохранить отчёт</button></div><div class="cards"><div class="card"><h3>30 КИМов</h3><p>Разные комбинации разделов. Аудирование и часть чтения повторяются между КИМами.</p></div><div class="card"><h3>${r.selectedCounts.listening} комплектов аудирования</h3><p>Один блок исключён по пометке автора. 20 старых MP3 сопоставлены по номеру и тексту заданий; полная проверка прослушиванием ещё требуется.</p></div><div class="card"><h3>Ключи по текущим заданиям</h3>${r.fullSourceAudit?`<p>Все задания из новых материалов: ${r.fullSourceAudit.covered}. Не вошедшие в 30 КИМов доступны в пункте «Дополнительная практика» в списке вариантов.</p>`:""}<p>Старые таблицы чтения и аудирования перенесены. Грамматика проверяется по решениям, проверенным по контексту; авторские ключи для независимой сверки не предоставлены.</p></div></div><div class="report-section"><h2>Что ещё нужно</h2><ul>${r.missing.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div><div class="report-section"><h2>Что исключено из набора</h2><ul>${r.excluded.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><p class="source-meta">Исходные файлы сохранены. Исключение означает, что они не входят в основные КИМы.</p></div><div class="report-section"><h2>Полные дубликаты файлов</h2><table class="report-table"><thead><tr><th>Файлы с одинаковым содержимым</th></tr></thead><tbody>${r.duplicates.map(g=>`<tr><td>${g.map(esc).join(' = ')}</td></tr>`).join('')}</tbody></table></div><div class="report-section"><h2>Новое аудирование → старый вариант</h2><table class="report-table"><thead><tr><th>Новая страница</th><th>Старый вариант / аудио</th><th>Сверка текста 1–4</th><th>Статус</th></tr></thead><tbody>${r.mapping.filter(x=>x.type==='listening').map(x=>`<tr><td>${x.newPage}</td><td>${x.oldVariant}</td><td>${x.choicesIdentical?'Совпадает':'Редакционные различия проверены'}</td><td>${x.excluded?'Исключён автором':'В наборе'}</td></tr>`).join('')}</tbody></table></div><div class="report-section"><h2>Состав КИМов</h2><table class="report-table"><thead><tr><th>КИМ</th><th>Аудио: старый №</th><th>Чтение: старые №</th><th>Грамматика / словообразование</th></tr></thead><tbody>${course.kims.map(k=>`<tr><td>${k.id}</td><td>${course.blocks[k.sections[0].blocks[0]].oldVariant}</td><td>${k.sections[1].blocks.map(id=>course.blocks[id].oldVariant).join(' / ')}</td><td>${k.sections[2].blocks.join(' / ')}</td></tr>`).join('')}</tbody></table></div><div class="report-section"><h2>Границы проверки</h2><ul>${r.limits.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`}
function bind(){
 $$('[id="download-student-answers"]').forEach(el=>el.onclick=exportStudentAnswers);
 $('#home').onclick=()=>{if(!allowNavigate())return;timer.deadline=null;currentView='home';history.replaceState({},'',location.pathname+location.search);render();scrollTo(0,0)};
 const downloads=$('#course-downloads');if(downloads){downloads.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>downloads.open=false));downloads.addEventListener('keydown',e=>{if(e.key==='Escape'){downloads.open=false;downloads.querySelector('summary').focus()}});}
 if($('#practice-block'))$('#practice-block').onchange=e=>{if(!allowNavigate())return;blockIndex=+e.target.value;showAssistantQuestions=false;currentView='lesson';route();render()};
 $('.kim-select').onchange=e=>{if(!allowNavigate())return;kimId=+e.target.value;if(!kim().sections.some(s=>s.id===sectionId))sectionId=kim().sections[0].id;showAssistantQuestions=false;blockIndex=0;currentView='lesson';resetTimer();route();render()};
 $$('[data-section]').forEach(el=>el.onclick=()=>{if(!allowNavigate())return;sectionId=el.dataset.section;showAssistantQuestions=false;blockIndex=0;currentView='lesson';resetTimer();route();render();scrollTo(0,0)});
 $$('[data-block]').forEach(el=>el.onclick=()=>{if(!allowNavigate())return;blockIndex=+el.dataset.block;showAssistantQuestions=false;route();render();scrollTo(0,0)});
 if($('#teacher'))$('#teacher').onclick=()=>{if(studentMode)return;teacher=!teacher;render()};if($('#focus'))$('#focus').onclick=()=>{focus=!focus;render()};if($('#board'))$('#board').onclick=openBoard;
 $('#fullscreen').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen().catch(()=>toast('Полный экран недоступен'));
 $('#timer').onclick=openTimer;
 $('#results')?.addEventListener('click',()=>{currentView='results';render()});$('#audit')?.addEventListener('click',()=>{currentView='audit';render()});$('#show-results-mobile')?.addEventListener('click',()=>{currentView='results';render()});
 $('#new-attempt')?.addEventListener('click',()=>{modal('Новая попытка',`<p class="modal-body">Очистить ответы и результаты ${esc(kim().title)}? Ключи преподавателя и заметки сохранятся.</p><div class="modal-actions"><button id="reset-confirm" class="primary">Очистить ответы</button></div>`);$('#reset-confirm').onclick=()=>{delete attempts[kimId];store();$('#modal').close();currentView='lesson';sectionId='listening';blockIndex=0;resetTimer();route();render()}});
 $('#next-block')?.addEventListener('click',()=>navigateTask(nextTask(kim(),sectionId,blockIndex)));$('#prev-block')?.addEventListener('click',goBackTask);
 $('#skip-task')?.addEventListener('click',skipCurrentTask);$('#return-skipped')?.addEventListener('click',returnToSkipped);$('#clear-skip')?.addEventListener('click',()=>{delete attempt().skipped?.[block().id];store();render()});
 $('#finish')?.addEventListener('click',finishSection);
 $('#check-current')?.addEventListener('click',()=>{const b=block(),r=grade(b);attempt().checks??={};attempt().checks[b.id]={score:r.score,max:r.max,pending:r.pending,date:new Date().toISOString()};store();render();toast(`Результат: ${r.score} / ${b.max}`)});
 $('#presentation-check')?.addEventListener('click',()=>$('#check-current')?.click());
 $('#change-answers')?.addEventListener('click',()=>{delete attempt().checks?.[block().id];delete attempt().scores[sectionId];store();render()});
 bindAnswerInputs($('#app'),(number,value,el)=>{
  const a=attempt(),id=block().id;blockValues(id)[number]=value;
  delete a.checks?.[id];delete a.scores[sectionId];store();
  // Clear stale feedback without rebuilding the DOM or losing keyboard focus.
  document.querySelectorAll('.correct,.wrong,.pending').forEach(n=>n.classList.remove('correct','wrong','pending'));
  document.querySelectorAll('.inline-mark,.result-icon').forEach(n=>n.remove());
  const feedback=$('.embedded-check strong');if(feedback)feedback.textContent='Ответы изменены — проверьте ещё раз';
  if(block().type==='headings'&&el.tagName==='SELECT'){let caption=el.nextElementSibling;if(!caption?.classList.contains('selected-heading')){caption=document.createElement('div');caption.className='selected-heading';el.after(caption)}caption.textContent=value?el.options[el.selectedIndex].textContent:''}
 });
 $('#notes')?.addEventListener('input',e=>{notes[block().id]=e.target.value;store()});
 $('#writing')?.addEventListener('input',e=>{const b=block();attempt().writing[b.id]=e.target.value;delete attempt().scores[sectionId];const n=e.target.value.trim()?e.target.value.trim().split(/\s+/).length:0;$('#word-count').textContent=`Слов: ${n} · задание: 100–120`;$('#word-count').classList.toggle('warn',n>0&&(n<100||n>120));store()});
 $$('[data-criterion]').forEach(el=>el.onchange=()=>{const b=block();attempt().manual[b.id]??={};if(el.value==='')delete attempt().manual[b.id][el.dataset.criterion];else attempt().manual[b.id][el.dataset.criterion]=+el.value;delete attempt().scores[sectionId];store();render()});
 $$('[data-source]').forEach(el=>el.onclick=()=>openPdf(el.dataset.source,+el.dataset.page));
 $('#criteria')?.addEventListener('click',()=>openPdf(sectionId==='writing'?'АЯ-9 ОГЭ 2027_ДЕМО_ПЧ.pdf':'АЯ-9 ОГЭ 2027_ДЕМО_УЧ.pdf',sectionId==='writing'?9:3));
 $('#edit-keys')?.addEventListener('click',editKeys);$('#choose-missing-audio')?.addEventListener('click',chooseAudio);$('#toggle-missing-questions')?.addEventListener('click',()=>{showAssistantQuestions=!showAssistantQuestions;render()});
 $('#record')?.addEventListener('click',()=>recorder?.state==='recording'?stopRecording():startRecording());
 $('#presentation-record')?.addEventListener('click',()=>$('#record')?.click());
 $('#resume-assistant')?.addEventListener('click',async()=>{try{await $('#assistant-audio').play();assistantPlaybackBlocked=false;render()}catch{toast('Нажмите воспроизведение на аудиоплеере задания.')}});
 $('#presentation-download')?.addEventListener('click',()=>$('#download-recording')?.click());
 $('#download-recording')?.addEventListener('click',()=>{const id=recordingKey(block().id);if(!recUrls[id]||recBusy)return;const a=document.createElement('a');a.href=recUrls[id];a.download=$('#download-recording').dataset.recordingName;a.click()});
 $('#listen-recording')?.addEventListener('click',()=>{const audio=$('.recorded-answer');if(audio){audio.currentTime=0;audio.play().catch(()=>toast('Нажмите воспроизведение на плеере записи.'))}});
 $('#save-recording')?.addEventListener('click',async()=>{const key=recordingKey(block().id);if(!recBlobs[key]||recBusy)return;const blob=recBlobs[key];$('#save-recording').disabled=true;try{await saveRecording(key,{blob,mime:recMime[key],date:new Date().toISOString()});if(recBlobs[key]===blob)recSaved[key]=true;render();toast('Запись сохранена в приложении.')}catch{render();toast('Не удалось сохранить запись. Скачайте файл на компьютер.')}});
 $('#zoom-in')?.addEventListener('click',()=>{zoom=Math.min(160,zoom+10);render()});$('#zoom-out')?.addEventListener('click',()=>{zoom=Math.max(80,zoom-10);render()});
 $('#export-results')?.addEventListener('click',()=>download(`KIM-${kimId}-result.json`,JSON.stringify({kim:kimId,date:new Date().toISOString(),...attempt()},null,2)));
 $('#export-audit')?.addEventListener('click',()=>download('OGE-audit.json',JSON.stringify(course.report,null,2)));
}
function allowNavigate(){if(recBusy||recorder?.state==='recording'){toast('Сначала остановите запись ответа');return false}return true}
function route(){history.replaceState({},'',`#kim=${kimId}&section=${sectionId}&block=${blockIndex}`)}
function finishSection(){
 if(studentMode){exportStudentAnswers();return;}
 const s=section(),bs=s.blocks.map(id=>course.blocks[id]);let score=0,pending=0;const details={};let unanswered=0;
 for(const b of bs){if(b.keyStatus==='manual'){const n=manualTotal(b.type,attempt().manual[b.id]??{});score+=n??0;pending+=n===null?b.max:0;details[b.id]={score:n,max:b.max,manual:true};}else{const r=grade(b);score+=r.score;pending+=r.pending;unanswered+=r.results.filter(x=>!String(x.value).trim()).length;details[b.id]=r}}
 if(unanswered&&!confirm(`Не заполнено ответов: ${unanswered}. Завершить раздел?`))return;
 attempt().scores[s.id]={score,pending,max:s.max,details,version:course.version,date:new Date().toISOString()};store();
 modal('Результат раздела',`<div class="summary-strip"><strong>${score} / ${s.max}</strong><span>${pending?`Ожидает проверки: ${pending} баллов`:'Раздел оценён'}</span></div><p class="modal-body">${pending?'Предварительные ключи и задания без оценки преподавателя не засчитаны как ошибки. Итог КИМа остаётся предварительным.':'Ответы сохранены. Можно разобрать ошибки и перейти к следующему разделу.'}</p><div class="modal-actions"><button id="review-section">Разобрать ответы</button><button id="to-results" class="primary">${kimId===31?"Итоги практики":"Итоги КИМа"}</button></div>`);
 $('#review-section').onclick=()=>{$('#modal').close();render()};$('#to-results').onclick=()=>{$('#modal').close();currentView='results';render()};
}
function editKeys(){
 if(studentMode)return;
 const b=block(),current=keyConfig[b.id]?.answers??b.items.map(x=>x.answer);
 modal('Ключ преподавателя',`<p class="modal-body">${esc(b.title)}. По одному ответу на строку, в порядке заданий. Допустимые варианты разделяйте символом «/».</p>${b.keyStatus==='draft'?'<div class="notice">Это решения по контексту, а не авторский ключ. Подтверждайте после самостоятельной проверки.</div>':''}<textarea class="key-editor" id="key-editor" aria-label="Ключ преподавателя">${esc(current.map(x=>Array.isArray(x)?x.join('/'):x??'').join('\n'))}</textarea><p class="source-meta">Изменение ключа сбросит результаты разделов, использующих это задание. Ответы учеников сохранятся.</p><div class="modal-actions"><button id="save-key" class="primary">Сохранить и подтвердить</button></div>`);
 $('#save-key').onclick=()=>{const answers=$('#key-editor').value.split('\n').map(s=>s.trim().split('/').map(x=>x.trim()).filter(Boolean));if(answers.length!==b.items.length||answers.some(x=>!x.length)){toast(`Нужно ${b.items.length} заполненных строк`);return}keyConfig[b.id]={answers,approved:true,date:new Date().toISOString()};for(const k of course.kims)for(const s of k.sections)if(s.blocks.includes(b.id)&&attempts[k.id])delete attempts[k.id].scores[s.id];store();$('#modal').close();render();toast('Ключ подтверждён преподавателем')};
}
function chooseAudio(){const b=block();modal('Запись к заданию',`<p class="modal-body">Проверьте все вопросы перед подтверждением записи.</p><select id="audio-choice" style="width:100%;padding:12px">${course.audioLibrary.map(f=>`<option ${f===(audioConfig[b.id]?.file??b.audio)?'selected':''}>${esc(f)}</option>`).join('')}</select><div class="modal-actions"><button id="save-audio" class="primary">Подтвердить соответствие записи</button></div>`);$('#save-audio').onclick=()=>{audioConfig[b.id]={file:$('#audio-choice').value,confirmed:true};store();$('#modal').close();render()}}
function timerLabel(){const seconds=Math.max(0,timer.deadline?Math.ceil((timer.deadline-Date.now())/1000):timer.left);return `${Math.floor(seconds/60).toString().padStart(2,'0')}:${(seconds%60).toString().padStart(2,'0')}`}
function updateTimer(){const n=$('#timer');if(n){n.textContent='◷ '+timerLabel();n.classList.toggle('running',!!timer.deadline)}if(timer.deadline&&timer.deadline<=Date.now()){timer={left:0,deadline:null};toast('Время раздела закончилось')}}
function resetTimer(){timer={left:section().minutes*60,deadline:null}}
function openTimer(){modal('Таймер',`<div class="summary-strip"><strong id="timer-big">${timerLabel()}</strong><span>Рекомендуемое время текущего раздела</span></div><div class="toolbar"><button id="timer-toggle" class="primary">${timer.deadline?'Пауза':'Начать'}</button><button data-seconds="90">1:30</button><button data-seconds="120">2:00</button><button data-seconds="40">0:40</button><button id="timer-reset">Сбросить</button></div>`);$('#timer-toggle').onclick=()=>{if(timer.deadline)timer={left:Math.max(0,Math.ceil((timer.deadline-Date.now())/1000)),deadline:null};else timer.deadline=Date.now()+timer.left*1000;$('#modal').close();updateTimer()};$$('[data-seconds]').forEach(el=>el.onclick=()=>{timer={left:+el.dataset.seconds,deadline:Date.now()+el.dataset.seconds*1000};$('#modal').close();updateTimer()});$('#timer-reset').onclick=()=>{resetTimer();$('#modal').close();updateTimer()}}
async function openPdf(file,page){
 modal('Исходная страница',`<div class="pdf-controls"><button id="pdf-prev">←</button><span id="pdf-page">Страница ${page}</span><button id="pdf-next">→</button><a href="${sourceURL(file)}#page=${page}" target="_blank" rel="noopener">Открыть PDF</a></div><div class="pdf-stage" id="pdf-stage"><div class="empty">Открываем страницу…</div></div>`);
 try{const pdfjs=await import('/web/vendor/pdfjs/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc='/web/vendor/pdfjs/pdf.worker.mjs';const doc=await pdfjs.getDocument({url:sourceURL(file),cMapUrl:'/web/vendor/pdfjs/cmaps/',cMapPacked:true,standardFontDataUrl:'/web/vendor/pdfjs/standard_fonts/',wasmUrl:'/web/vendor/pdfjs/wasm/'}).promise;let num=page,busy=false;const draw=async()=>{if(busy)return;busy=true;try{const p=await doc.getPage(num),viewport=p.getViewport({scale:1.6}),canvas=document.createElement('canvas');canvas.width=viewport.width;canvas.height=viewport.height;$('#pdf-stage').replaceChildren(canvas);$('#pdf-page').textContent=`Страница ${num} / ${doc.numPages}`;await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise}finally{busy=false}};$('#pdf-prev').onclick=()=>{if(!busy&&num>1){num--;draw()}};$('#pdf-next').onclick=()=>{if(!busy&&num<doc.numPages){num++;draw()}};await draw()}catch(e){$('#pdf-stage').innerHTML=`<p class="empty">Не удалось показать страницу. <a href="${sourceURL(file)}#page=${page}" target="_blank">Открыть исходный PDF</a></p>`;console.error(e)}
}
let boardImage=null;
function openBoard(){modal('Доска для урока','<div class="board-tools"><button data-color="#0072bf" class="active">Синий</button><button data-color="#c5434a">Красный</button><button data-color="#188463">Зелёный</button><button data-color="#ffffff">Ластик</button><button id="clear-board">Очистить</button></div><canvas class="board" id="board-canvas"></canvas>');const canvas=$('#board-canvas'),rect=canvas.getBoundingClientRect();canvas.width=rect.width*devicePixelRatio;canvas.height=rect.height*devicePixelRatio;const ctx=canvas.getContext('2d');ctx.scale(devicePixelRatio,devicePixelRatio);ctx.lineCap='round';ctx.lineJoin='round';let drawing=false,color='#0072bf';if(boardImage){const img=new Image();img.onload=()=>ctx.drawImage(img,0,0,rect.width,rect.height);img.src=boardImage}$$('[data-color]').forEach(el=>el.onclick=()=>{color=el.dataset.color;$$('[data-color]').forEach(x=>x.classList.toggle('active',x===el))});canvas.onpointerdown=e=>{drawing=true;canvas.setPointerCapture(e.pointerId);const r=canvas.getBoundingClientRect();ctx.beginPath();ctx.moveTo(e.clientX-r.left,e.clientY-r.top)};canvas.onpointermove=e=>{if(!drawing)return;const r=canvas.getBoundingClientRect();ctx.strokeStyle=color;ctx.lineWidth=color==='#ffffff'?26:3;ctx.lineTo(e.clientX-r.left,e.clientY-r.top);ctx.stroke()};canvas.onpointerup=()=>{drawing=false;boardImage=canvas.toDataURL()};$('#clear-board').onclick=()=>{ctx.clearRect(0,0,rect.width,rect.height);boardImage=null}}
async function startRecording(){
 if(recBusy)return;
 if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){toast('Запись с микрофона недоступна в этом браузере');return}
 const b=block(),id=b.id,key=recordingKey(id),withAssistant=b.type==='interview';
 if(withAssistant&&!$('.audio-player audio')){toast('К этому опросу ещё не выбрана аудиозапись');return}
 if(withAssistant)$('.audio-player audio').pause();
 recBusy=true;render();
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});recStream=stream;
  const chunks=[];const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported(type));
  const session=new MediaRecorder(stream,mime?{mimeType:mime}:{});recorder=session;recId=id;recStartedAt=Date.now();
  session.ondataavailable=event=>{if(event.data.size)chunks.push(event.data)};
  session.onstop=()=>{
   if(recUrls[key])URL.revokeObjectURL(recUrls[key]);
   recMime[key]=session.mimeType;recBlobs[key]=new Blob(chunks,{type:session.mimeType});recUrls[key]=URL.createObjectURL(recBlobs[key]);recSaved[key]=false;
   stream.getTracks().forEach(track=>track.stop());recId=null;recBusy=false;render();toast('Запись готова. Её можно скачать.');
  };
  assistantPlaybackBlocked=false;
  await beginParallelCapture(session,{onStarted:render,getAudio:()=>withAssistant?$('#assistant-audio'):null,onPlaybackBlocked:()=>{assistantPlaybackBlocked=true;render();toast('Запись идёт. Нажмите «Включить вопросы».')}});
 }catch(error){
  $('.audio-player audio')?.pause();
  if(recorder?.state==='recording')recorder.stop();else{recStream?.getTracks().forEach(track=>track.stop());recId=null;recBusy=false;render()}
  toast(error.name==='NotAllowedError'?'Разрешите доступ к микрофону, чтобы записать ответ.':'Не удалось начать запись или аудиоопрос. Проверьте микрофон и запись.');
 }
}
function stopRecording(){if(block().type==='interview')$('#assistant-audio')?.pause();if(recorder?.state==='recording')recorder.stop()}
function updateRecordingTime(){if(!recId)return;const seconds=Math.floor((Date.now()-recStartedAt)/1000),time=`${Math.floor(seconds/60).toString().padStart(2,'0')}:${(seconds%60).toString().padStart(2,'0')}`;$$('.recording-time').forEach(el=>el.textContent='Идёт запись · '+time)}
function download(name,text){const u=URL.createObjectURL(new Blob([text],{type:'application/json;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
window.addEventListener('beforeunload',e=>{if(recorder?.state==='recording'){e.preventDefault();e.returnValue=''}});
try{const response=await fetch('./data/course.json?v=20261203');if(!response.ok)throw Error(response.status);course=await response.json();const params=new URLSearchParams(location.hash.slice(1));kimId=Math.max(1,Math.min(course.practice?31:30,+params.get('kim')||1));sectionId=params.get('section')||'listening';if(!kim().sections.some(s=>s.id===sectionId))sectionId=kim().sections[0].id;blockIndex=Math.max(0,Math.min(section().blocks.length-1,+params.get('block')||0));resetTimer();currentView=params.has('kim')?'lesson':'home';render();timerHandle=setInterval(()=>{updateTimer();updateRecordingTime()},1000)}catch(e){$('#app').innerHTML='<p class="boot">Не удалось загрузить материалы. Запустите приложение через Start_OGE.cmd.</p>';console.error(e)}

window.addEventListener('resize',()=>{const h=document.querySelector('header');if(h)document.documentElement.style.setProperty('--header-height',h.offsetHeight+'px')});

function courseDownloads(){
 const path=kimId===31?'./pdf/practice/Practice_'+encodeURIComponent(block().id)+'.pdf':'./pdf/KIM_'+String(kimId).padStart(2,'0')+'.pdf';
 return `<a class="practice-download" href="${path}" download>Скачать КИМ · PDF</a>`;
}

function openVariant(id){
 if(!allowNavigate())return;
 kimId=id;sectionId=kim().sections[0].id;blockIndex=0;showAssistantQuestions=false;currentView='lesson';focus=false;resetTimer();route();render();scrollTo(0,0);
}
document.addEventListener('click',e=>{const menu=$('#course-downloads');if(menu&&!menu.contains(e.target))menu.open=false});

function navigateTask(target,remember=true){
 if(!target||!allowNavigate())return;
 if(remember){const h=attempt().navigationHistory??=[];h.push({sectionId,blockIndex,blockId:block().id});if(h.length>100)h.shift();}
 const changed=sectionId!==target.sectionId;sectionId=target.sectionId;blockIndex=target.blockIndex;showAssistantQuestions=false;currentView='lesson';if(changed)resetTimer();store();route();render();scrollTo(0,0);
}
function goBackTask(){
 if(!allowNavigate())return;
 const history=attempt().navigationHistory??=[];let target;
 while(history.length){const t=history.pop();if(kim().sections.some(s=>s.id===t.sectionId&&s.blocks[t.blockIndex]===t.blockId)&&!(t.sectionId===sectionId&&t.blockIndex===blockIndex)){target=t;break;}}
 navigateTask(target??previousTask(kim(),sectionId,blockIndex),false);
}
function skipCurrentTask(){
 if(!allowNavigate())return;
 const a=attempt();a.skipped??={};a.skipped[block().id]={date:new Date().toISOString()};store();
 const target=nextTask(kim(),sectionId,blockIndex);
 if(target){navigateTask(target);toast('Задание отложено. Ответы сохранены.');}
 else{render();toast('Это последнее задание. Нажмите «К пропущенным», чтобы вернуться к отложенным.');}
}
function returnToSkipped(){
 if(!allowNavigate())return;
 const tasks=skippedTasks(kim(),attempt().skipped);const target=tasks.find(t=>t.blockId!==block().id)??tasks[0];
 if(target)navigateTask(target);
}

async function exportStudentAnswers(){
 if(recBusy){toast('Остановите запись перед скачиванием ответов.');return;}
 const selectedKim=kim(),a=structuredClone(attempt());store();
 try{
 const sections=[];
 for(const section of selectedKim.sections){
  const parts=[];
  for(const id of section.blocks){
   const b=course.blocks[id];
   if(oralTitle(b.type)){
    const key=`${selectedKim.id}:${id}`,blob=recBlobs[key]??(await readRecording(key))?.blob;
    let audio='<p>Запись отсутствует</p>';
    if(blob){const bytes=new Uint8Array(await blob.arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));audio=`<audio controls src="data:${esc(blob.type||'audio/webm')};base64,${btoa(raw)}"></audio>`;}
    parts.push(`<h3>${esc(oralTitle(b.type))}</h3>${audio}`);
   }else if(b.type==='writing')parts.push(`<h3>Письмо</h3><pre>${esc(a.writing[id]??'')}</pre>`);
   else parts.push(`<h3>${esc(b.title)}</h3><table><tr><th>Задание</th><th>Ответ ученика</th></tr>${b.items.map(it=>`<tr><td>${esc(it.number)}</td><td>${esc(a.values[id]?.[it.number]??'—')}</td></tr>`).join('')}</table>`);
  }
  sections.push(`<section><h2>${esc(section.title)}</h2>${parts.join('')}</section>`);
 }
 const html=`<!doctype html><html lang="ru"><meta charset="utf-8"><title>Ответы — ${esc(selectedKim.title)}</title><style>body{font:18px Arial;max-width:850px;margin:32px auto;padding:20px;color:#172b46}table{border-collapse:collapse;width:100%;margin:20px 0}td,th{border:1px solid #aaa;padding:10px;text-align:left}pre{white-space:pre-wrap;font:inherit}audio{width:100%}section{break-inside:avoid} @media print{audio{display:none}}</style><h1>${esc(selectedKim.title)} — ответы ученика</h1><p>Дата: ${esc(new Date().toLocaleString('ru-RU'))}</p>${sections.join('')}</html>`;
 const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=`KIM_${selectedKim.id}_Answers.html`;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
 toast('Ответы скачаны. Отправьте файл преподавателю.');
 }catch(error){console.error(error);toast('Не удалось скачать ответы. Попробуйте ещё раз.');}
}
