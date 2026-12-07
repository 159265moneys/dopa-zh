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
export function shuffle(values, random = Math.random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export class Game {
  constructor(words, random = Math.random) {
    this.words = words;
    this.random = random;
    this.reset();
  }
  reset() {
    Object.assign(this, { phase: 'idle', remaining: GAME_SECONDS, score: 0, combo: 0,
      maxCombo: 0, correct: 0, answered: 0, round: 0, roundHits: [], bestRound: 0,
      question: null, special: null, mistakes: [], deck: [], questionLeft: 5,
      questionLimit: 5, chance: 0, lastResult: null, questionNumber: 0, lastWord: null });
  }
  start() { this.reset(); this.phase = 'transition'; }
  multiplier() { return this.round ? 2 * ROUND_FACTORS[this.round] : 1; }
  nextQuestion() {
    if (this.remaining <= 0) { this.phase = 'finished'; return null; }
    if (!this.deck.length) {
      this.deck = shuffle(this.words, this.random);
      if (this.deck.at(-1).word === this.lastWord) this.deck.unshift(this.deck.pop());
    }
    const word = this.deck.pop();
    this.lastWord = word.word;
    const distractors = shuffle(this.words.filter(w => w.type === word.type && w.meaning !== word.meaning && (!word.group || w.group !== word.group)), this.random)
      .slice(0, 3).map(w => w.meaning);
    this.question = { ...word, choices: shuffle([word.meaning, ...distractors], this.random) };
    this.special = rollSpecial(this.random);
    this.questionLimit = this.round ? 3 : 5;
    this.questionLeft = this.questionLimit;
    this.questionNumber++;
    this.phase = this.special ? 'cutin' : 'answering';
    return this.question;
  }
  openQuestion() { if (this.phase === 'cutin') this.phase = 'answering'; }
  tick(seconds) {
    if (this.phase !== 'answering' || !Number.isFinite(seconds) || seconds <= 0) return null;
    const elapsed = Math.min(seconds, this.remaining, this.questionLeft);
    this.remaining = Math.max(0, this.remaining - elapsed);
    this.questionLeft = Math.max(0, this.questionLeft - elapsed);
    if (this.remaining <= 0) { this.phase = 'finished'; return { type: 'end' }; }
    if (this.questionLeft <= 0) return this.answer(null);
    return null;
  }
  answer(choice) {
    if (this.phase !== 'answering') return null;
    this.phase = 'feedback';
    const correct = choice === this.question.meaning && this.questionLeft > 0;
    const previousRound = this.round;
    const special = this.special;
    let points = 0, penalty = 0, entered = false, continued = null, continuationChance = 0;
    this.answered++;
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
      this.mistakes.push({ word: this.question.word, meaning: this.question.meaning,
        example: this.question.example, selected: choice });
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
  pause() {
    if (['answering', 'cutin', 'feedback', 'transition'].includes(this.phase)) {
      this.resumePhase = this.phase; this.phase = 'paused'; return true;
    }
    return false;
  }
  resume() { if (this.phase === 'paused') this.phase = this.resumePhase; }
}
