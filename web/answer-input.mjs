// Do not discard characters while typing or move the caret to the end.
export function bindAnswerInputs(root,onValue){
 for(const el of root.querySelectorAll('[data-answer]')){
  el.disabled=false;el.readOnly=false;
  const save=()=>{
   if(el.type==='radio'&&!el.checked)return;
   if(el.hasAttribute('data-exam-word')&&!el.isComposing){
    const start=el.selectionStart,end=el.selectionEnd,upper=el.value.toUpperCase();
    if(el.value!==upper){el.value=upper;if(start!==null)el.setSelectionRange(start,end)}
   }
   onValue(el.dataset.answer,el.value,el);
  };
  el.addEventListener('change',save);
  if(el.tagName==='INPUT'&&el.type!=='radio'){
   el.addEventListener('input',e=>{if(!e.isComposing)save()});el.addEventListener('compositionend',save);
  }
 }
}
