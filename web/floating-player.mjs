// The media element lives outside #app and survives every lesson render.
export function createFloatingPlayer({storage=localStorage,win=window,doc=document}={}){
 let saved={};try{saved=JSON.parse(storage.getItem('oge:player')||'{}')}catch{}
 let spec=null,drag=null;
 const panel=doc.createElement('section');panel.className='audio-player floating-player';panel.hidden=true;
 panel.setAttribute('aria-label','Аудиоплеер задания');
 panel.innerHTML=`<div class="player-grip" tabindex="0" aria-label="Переместить аудиоплеер: мышью или стрелками"><strong class="player-title">Аудио</strong><button class="mini-play" aria-label="Воспроизвести">▶</button><button class="player-collapse" aria-expanded="true">Свернуть</button></div><div class="player-body"><audio controls preload="metadata"></audio><div class="player-actions"><button class="rewind">−10 с</button><button class="forward">+10 с</button><label>Скорость <select class="player-speed" aria-label="Скорость аудио"><option>0.8</option><option selected>1</option><option>1.2</option></select></label></div><a class="download-button player-download" download>Скачать это аудио · MP3</a><div class="player-actions"><button id="toggle-questions">Показать вопросы</button><button id="choose-audio">Выбрать аудио</button></div><p class="player-warning"></p></div>`;
 doc.body.append(panel);
 const $=s=>panel.querySelector(s),audio=$('audio'),grip=$('.player-grip'),body=$('.player-body'),collapse=$('.player-collapse');
 const persist=()=>{try{storage.setItem('oge:player',JSON.stringify(saved))}catch{}};
 function position(){
  const rect=panel.getBoundingClientRect(),w=rect.width||330,h=rect.height||230;
  saved.x=Math.max(8,Math.min(Number.isFinite(saved.x)?saved.x:win.innerWidth-w-20,Math.max(8,win.innerWidth-w-8)));
  saved.y=Math.max(8,Math.min(Number.isFinite(saved.y)?saved.y:win.innerHeight-h-20,Math.max(8,win.innerHeight-h-8)));
  panel.style.left=saved.x+'px';panel.style.top=saved.y+'px';
 }
 function collapsed(value){saved.collapsed=!!value;body.hidden=saved.collapsed;panel.classList.toggle('collapsed',saved.collapsed);collapse.textContent=saved.collapsed?'Развернуть':'Свернуть';collapse.setAttribute('aria-expanded',String(!saved.collapsed));position();persist()}
 collapse.onclick=()=>collapsed(!saved.collapsed);
 $('.mini-play').onclick=()=>audio.paused?audio.play().catch(()=>{}):audio.pause();
 const playback=()=>{$('.mini-play').textContent=audio.paused?'▶':'Ⅱ';$('.mini-play').setAttribute('aria-label',audio.paused?'Воспроизвести':'Пауза')};
 audio.addEventListener('play',playback);audio.addEventListener('pause',playback);
 audio.addEventListener('ended',()=>{playback();spec?.onEnded?.()});
 $('.rewind').onclick=()=>{audio.currentTime=Math.max(0,audio.currentTime-10)};
 $('.forward').onclick=()=>{audio.currentTime=Math.min(audio.duration||audio.currentTime+10,audio.currentTime+10)};
 $('.player-speed').onchange=e=>{audio.playbackRate=+e.target.value};
 $('#toggle-questions').onclick=()=>spec?.onQuestions?.();$('#choose-audio').onclick=()=>spec?.onChoose?.();
 grip.onpointerdown=e=>{
  if(e.target.closest('button')||e.button!==0)return;
  e.preventDefault();const rect=panel.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX-rect.left,y:e.clientY-rect.top};grip.setPointerCapture(e.pointerId);
 };
 grip.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;saved.x=e.clientX-drag.x;saved.y=e.clientY-drag.y;position()};
 const end=e=>{if(!drag||drag.id!==e.pointerId)return;drag=null;persist()};grip.onpointerup=end;grip.onpointercancel=end;
 grip.onkeydown=e=>{if(e.target!==grip)return;const d={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}[e.key];if(d){e.preventDefault();saved.x+=d[0];saved.y+=d[1];position();persist()}};
 win.addEventListener('resize',()=>{position();persist()});
 return {element:panel,audio,update(next){
  if(!next?.file){if(spec)audio.pause();spec=null;panel.hidden=true;return}
  const changed=spec?.key!==next.key||spec?.file!==next.file;spec=next;panel.hidden=false;
  if(changed){audio.pause();audio.src=next.source;audio.playbackRate=+$('.player-speed').value;audio.id=next.interview?'assistant-audio':'lesson-audio'}
  $('.player-title').textContent=next.interview?'Электронный ассистент':'Аудирование';
  $('.player-download').href=next.download;
  $('#toggle-questions').hidden=!next.interview;$('#toggle-questions').textContent=next.showQuestions?'Скрыть вопросы':'Показать вопросы';$('#toggle-questions').setAttribute('aria-expanded',String(!!next.showQuestions));
  $('#choose-audio').hidden=!next.interview||!next.teacher;
  $('.player-warning').textContent=next.interview&&next.teacher&&!next.confirmed?'Соответствие аудио вопросам ещё не подтверждено.':'';
  collapsed(saved.collapsed);
 }};
}
