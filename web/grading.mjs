export function normalize(value){return String(value??'').normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/[\s'’.,!?;:–—-]/g,'');}
export function variants(answer){const all=Array.isArray(answer)?answer:[answer];return all.flatMap(s=>{s=String(s??'');return [s,s.replace(/did not/g,"didn't").replace(/do not/g,"don't").replace(/does not/g,"doesn't").replace(/could not/g,"couldn't").replace(/were not/g,"weren't").replace(/was not/g,"wasn't").replace(/have not/g,"haven't").replace(/has not/g,"hasn't").replace(/will not/g,"won't"),s.replace(/will /g,"'ll ")]});}
export function gradeBlock(block,values={},approved=false,custom=null){
 if(block.keyStatus==='manual')return {manual:true,max:block.max,score:null,graded:0,pending:block.max,results:[]};
 const results=block.items.map((item,i)=>{
   const answer=custom?.[i]??item.answer;
   const pending=answer==null||(block.keyStatus==='draft'&&!approved);
   return {number:item.number,answer,value:values[item.number]??'',pending,correct:pending?null:variants(answer).some(a=>normalize(a)===normalize(values[item.number]))};
 });
 return {manual:false,max:block.max,score:results.filter(r=>r.correct).length,graded:results.filter(r=>!r.pending).length,pending:results.filter(r=>r.pending).length,results};
}
export function manualTotal(type,criteria){
 const maxima={writing:[3,2,3,2],aloud:[2],interview:[1,1,1,1,1,1],talk:[3,2,2]}[type];
 if(!maxima)return null;
 if(maxima.some((max,i)=>criteria[i]===undefined||criteria[i]===null||!Number.isInteger(Number(criteria[i]))||+criteria[i]<0||+criteria[i]>max))return null;
 if((type==='writing'||type==='talk')&&+criteria[0]===0)return 0;
 return maxima.reduce((sum,_,i)=>sum+Number(criteria[i]),0);
}
