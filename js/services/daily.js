/**
 * Tagesquiz: Jeden Tag 10 zufällige Fragen aus allen Kategorien –
 * für ALLE Spieler gleich (Startwert = Datum), damit man sich vergleichen kann.
 */
import { RAW_QUESTIONS, categoryById } from '../data/questions.js';
import { createQuestion, QuestionType, TimeMode } from '../models/models.js';
import { seededRandom, seededShuffle, dateKey } from './progression.js';

export const DAILY_TIME_MODE = TimeMode.timed(20);
export const DAILY_SIZE = 10;

export function dailyQuestions(key = dateKey()) {
  const rnd = seededRandom(`kuizzler-daily-v1-${key}`);
  const mc = seededShuffle(RAW_QUESTIONS.filter((q) => q.type === QuestionType.MULTIPLE_CHOICE), rnd).slice(0, 6);
  const est = seededShuffle(RAW_QUESTIONS.filter((q) => q.type === QuestionType.ESTIMATE), rnd).slice(0, 4);
  return seededShuffle([...mc, ...est], rnd).map((raw) => {
    const category = categoryById(raw.cat)?.label ?? 'Allgemein';
    if (raw.type === QuestionType.MULTIPLE_CHOICE) {
      const options = seededShuffle([raw.correct, ...raw.wrong], rnd);
      return createQuestion({ ...raw, category, options, correctIndex: options.indexOf(raw.correct) });
    }
    return createQuestion({ ...raw, category });
  });
}

/** Emoji-Reihe zum Teilen: 🟩 Treffer · 🟨 ein paar Punkte · 🟥 daneben */
export function emojiRow(answers) {
  return answers.map((a) => (a.correct ? '🟩' : a.points > 0 ? '🟨' : '🟥')).join('');
}
