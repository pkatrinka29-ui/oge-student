let database;
function open(){
 return database??=new Promise((resolve,reject)=>{
  const request=indexedDB.open('oge-recordings',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('answers');
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
 });
}
export async function saveRecording(key,value){
 const db=await open();return new Promise((resolve,reject)=>{
  const tx=db.transaction('answers','readwrite');tx.objectStore('answers').put(value,key);
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });
}
export async function readRecording(key){
 const db=await open();return new Promise((resolve,reject)=>{
  const request=db.transaction('answers').objectStore('answers').get(key);
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
 });
}
