export function taskLocations(session){return session.sections.flatMap(s=>s.blocks.map((blockId,blockIndex)=>({sectionId:s.id,blockIndex,blockId})));}
export function nextTask(session,sectionId,blockIndex){const tasks=taskLocations(session);const index=tasks.findIndex(t=>t.sectionId===sectionId&&t.blockIndex===blockIndex);return tasks[index+1]??null;}
export function previousTask(session,sectionId,blockIndex){const tasks=taskLocations(session);const index=tasks.findIndex(t=>t.sectionId===sectionId&&t.blockIndex===blockIndex);return tasks[index-1]??null;}
export function skippedTasks(session,skipped={}){return taskLocations(session).filter(t=>skipped[t.blockId]);}
