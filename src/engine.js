import {MODES,getMode,shuffle,prepareEntry,isPlayableEntry,buildQuestion,isCorrectAnswer} from './learning.js';
import {getStageWords,getUnlockedWords} from './stages.js';
export {shuffle} from './learning.js';
export const GAME_SECONDS = 100;
export const ROUND_FACTORS = [0, 1, 1.2, 1.5, 1.7, 2];
export const CONTINUE_CHANCES = [0, 0, 0, .5, .6, .75];
export const SPECIALS = {
  silver: { label: 'SILVER', multiplier: 2 },
  gold: { label: 'GOLD', multiplier: 5 },
  rainbow: { label: 'RAINBOW', multiplier: 10 },
};
export function rollSpecial(random = Math.random) {
  const roll = random();
  return roll < .015 ? 'rainbow' : roll < .055 ? 'gold' : roll < .13 ? 'silver' : null;
}
export class Game {
  constructor(words, random = Math.random) {
    this.allWords = words.map(prepareEntry);
    this.words = this.allWords;
    this.random = random;
    this.choiceHistory = new Map();
    this.reset('zh-ja');
  }
  reset(mode=this.mode||'zh-ja',options={}) {
    const config=getMode(mode),activity=options.activity||'main';
    if(!['main','stage','exam','endless'].includes(activity))throw new RangeError('Unknown activity');
    const stageId=['stage','exam'].includes(activity)?options.stageId:null;
    const level=activity==='endless'?(options.level??0):null;
    if(activity==='endless'&&!['assemble','kana'].includes(mode))throw new RangeError('Endless requires a writing mode');
    this.words=['stage','exam'].includes(activity)?getStageWords(stageId,this.allWords):activity==='endless'?getUnlockedWords(level,this.allWords):this.allWords;
    const limit=activity==='endless'?config.endlessSeconds:config.normalSeconds;
    Object.assign(this, { mode, initialMode:mode, activity,stageId,level,phase: 'idle', remaining: activity==='endless'?Infinity:GAME_SECONDS, score: 0, combo: 0,
      elapsedSeconds:0,over:false,endReason:null,modeDeck:[],
      maxCombo: 0, correct: 0, answered: 0, round: 0, roundHits: [], bestRound: 0,
      question: null, special: null, mistakes: [], deck: [], questionLeft: limit,
      questionLimit: limit, chance: 0, lastResult: null, questionNumber: 0, lastWord: null });
  }
  start(mode='zh-ja',options={}) {
    this.reset(mode,options);
    const modes=this.activity==='exam'?Object.keys(MODES):[mode];
    if(modes.some(answerMode=>!this.words.some(entry=>isPlayableEntry(entry,answerMode))))throw new RangeError(`No reviewed vocabulary for ${mode}`);
    this.phase = 'transition';
  }
  get visualRound() {return this.activity==='endless'?Math.min(5,Math.floor(this.correct/50)):this.round;}
  multiplier() { return this.round ? 2 * ROUND_FACTORS[this.round] : 1; }
  nextQuestion() {
    if (this.over || this.remaining <= 0) { this.over=true;this.phase = 'finished'; return null; }
    if(this.activity==='exam') {
      if(!this.modeDeck.length)this.modeDeck=shuffle(Object.keys(MODES),this.random);
      this.mode=this.modeDeck.pop();
    }
    if (!this.deck.length) {
      this.deck = shuffle(this.words.filter(entry=>isPlayableEntry(entry,this.mode)), this.random);
      if(!this.deck.length)throw new RangeError(`No reviewed vocabulary for ${this.mode}`);
      for(let i=0;i<this.deck.length-1&&this.deck.at(-1).hanzi===this.lastWord;i++)this.deck.unshift(this.deck.pop());
    }
    const word = this.deck.pop();
    this.lastWord = word.hanzi;
    const key=`${this.mode}:${word.id}`;
    this.question = buildQuestion(word,this.mode,this.words,{random:this.random,previousChoices:this.choiceHistory.get(key)||[]});
    this.choiceHistory.set(key,[...this.question.choices]);
    this.special = this.activity==='endless'?null:rollSpecial(this.random);
    const config=getMode(this.mode);
    this.questionLimit = this.activity==='endless'?config.endlessSeconds:this.round ? config.rushSeconds : config.normalSeconds;
    this.questionLeft = this.questionLimit;
    this.questionNumber++;
    this.phase = this.special ? 'cutin' : 'answering';
    return this.question;
  }
  openQuestion() { if (this.phase === 'cutin') this.phase = 'answering'; }
  tick(seconds) {
    if (this.over || this.phase !== 'answering' || !Number.isFinite(seconds) || seconds <= 0) return null;
    const elapsed = Math.min(seconds, this.remaining, this.questionLeft);
    this.remaining = Math.max(0, this.remaining - elapsed);
    this.elapsedSeconds += elapsed;
    this.questionLeft = Math.max(0, this.questionLeft - elapsed);
    if (this.remaining <= 0) { this.over=true;this.endReason='time';this.phase = 'finished'; return { type: 'end' }; }
    if (this.questionLeft <= 0) return this.answer(null);
    return null;
  }
  answer(choice) {
    if (this.over || this.phase !== 'answering') return null;
    this.phase = 'feedback';
    const correct = isCorrectAnswer(this.question,choice) && this.questionLeft > 0;
    const previousRound = this.round;
    const special = this.special;
    let points = 0, penalty = 0, entered = false, continued = null, continuationChance = 0;
    this.answered++;
    if(this.activity==='endless')return this.answerEndless(choice,correct);
    if (correct) {
      this.correct++;
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      const speed = Math.round(50 * this.questionLeft / this.questionLimit);
      points = Math.round((100 + speed) * this.multiplier() * (SPECIALS[special]?.multiplier || 1));
      this.score += points;
      if (!this.round) {
        this.chance = this.combo >= 4 ? Math.min(this.combo * .1, 1) : 0;
        if (special || this.combo >= 10 || (this.chance > 0 && this.random() < this.chance)) {
          this.round = 1; this.roundHits = []; this.chance = 0; entered = true;
        }
      }
    } else {
      this.combo = 0; this.chance = 0;
      penalty = Math.min(200, this.score);
      this.score -= penalty;
      this.mistakes.push({ id:this.question.id, mode:this.mode, word:this.question.hanzi,
        senseId:this.question.senseId,
        hanzi:this.question.hanzi,pinyin:this.question.pinyin,meaning:this.question.meanings.join('／'),
        meanings:[...this.question.meanings],kanaAnswers:[...this.question.kanaAnswers],
        expected:this.question.answer,example:this.question.example,selected:choice });
    }
    let completedHits = null;
    if (previousRound) {
      this.roundHits.push(correct);
      if (this.roundHits.length === 5) {
        completedHits = [...this.roundHits];
        const hits = this.roundHits.filter(Boolean).length;
        continuationChance = CONTINUE_CHANCES[hits];
        continued = continuationChance > 0 && this.random() < continuationChance;
        this.round = continued ? Math.min(5, previousRound + 1) : 0;
        this.roundHits = [];
        this.chance = 0;
        // A special win always guarantees RUSH, including a failed continuation draw.
        if (correct && special && !continued) { this.round = 1; entered = true; }
      }
    }
    this.bestRound = Math.max(this.bestRound, this.round);
    this.lastResult = { type: 'answer', correct, choice, points, penalty, special, entered, continued,
      continuationChance, completedHits, previousRound, round: this.round,
      combo: this.combo, timeout: choice === null };
    return this.lastResult;
  }
  answerEndless(choice,correct) {
    if(correct){this.correct++;this.combo++;this.maxCombo=this.combo;}
    else {
      this.over=true;this.endReason=choice===null?'timeout':'wrong';
      this.combo=0;
      this.mistakes.push({id:this.question.id,mode:this.mode,senseId:this.question.senseId,word:this.question.hanzi,
        hanzi:this.question.hanzi,pinyin:this.question.pinyin,meaning:this.question.meanings.join('／'),
        meanings:[...this.question.meanings],kanaAnswers:[...this.question.kanaAnswers],
        expected:this.question.answer,example:this.question.example,selected:choice});
    }
    // Cosmetic tiers never enter the RUSH/scoring/special state machine.
    this.round=0;this.special=null;this.score=0;this.chance=0;this.roundHits=[];
    this.lastResult={type:'answer',correct,choice,points:0,penalty:0,special:null,entered:false,continued:null,
      continuationChance:0,completedHits:null,previousRound:0,round:0,combo:this.combo,
      timeout:choice===null,ended:this.over,visualRound:this.visualRound};
    return this.lastResult;
  }
  pause() {
    if(this.over)return false;
    if (['answering', 'announcing', 'cutin', 'feedback', 'transition'].includes(this.phase)) {
      this.resumePhase = this.phase; this.phase = 'paused'; return true;
    }
    return false;
  }
  resume() { if (this.phase === 'paused') this.phase = this.resumePhase; }
}
