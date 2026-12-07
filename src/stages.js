import {VOCABULARY} from './data/vocabulary.js';
import {STAGE_WORD_IDS} from './data/stage-manifest.js';

export const STAGE_SIZE=50;
export const STAGE_COUNT=20;
export const STAGE_MANIFEST_VERSION=1;
// Curriculum v1 was ordered by everyday category, word length, then stable ID.
// Keep the membership fixed independently of future pronunciation/text fixes.
export const STAGES=Object.freeze(Array.from({length:STAGE_COUNT},(_,i)=>Object.freeze({
 id:i+1,label:`STAGE ${String(i+1).padStart(2,'0')}`,wordCount:STAGE_SIZE,
 wordIds:Object.freeze([...STAGE_WORD_IDS[i]]),
})));
export function getStage(stageId) {
 if(!Number.isInteger(stageId)||stageId<1||stageId>STAGE_COUNT)throw new RangeError('Unknown stage');
 return STAGES[stageId-1];
}
export function getStageWords(stageId,bank=VOCABULARY) {
 const ids=new Set(getStage(stageId).wordIds);return bank.filter(word=>ids.has(word.id));
}
export function unlockedCountForLevel(level=0) {
 if(!Number.isInteger(level)||level<0||level>STAGE_COUNT)throw new RangeError('Unknown endless level');
 return Math.min(STAGE_COUNT,level+1);
}
export function getUnlockedWords(level=0,bank=VOCABULARY) {
 const ids=new Set(STAGES.slice(0,unlockedCountForLevel(level)).flatMap(stage=>stage.wordIds));
 return bank.filter(word=>ids.has(word.id));
}
