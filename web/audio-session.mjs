// Start capture before playback, so no part of the pupil's first answer is lost.
export async function beginParallelCapture(recorder,{onStarted=()=>{},getAudio=()=>null,onPlaybackBlocked=()=>{}}={}){
 recorder.start(1000);
 onStarted();
 const audio=getAudio();
 if(audio){audio.currentTime=0;try{await audio.play()}catch(error){onPlaybackBlocked(error)}}
 return recorder;
}
