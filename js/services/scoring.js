import { QuestionType } from '../models/models.js';

export const MAX_POINTS = 100;
/** Ab so vielen Punkten zählt eine Schätzung als „Treffer“ */
export const HIT_THRESHOLD = 70;

/**
 * Bewertet eine einzelne Antwort.
 * - Multiple Choice: richtig = 100, sonst 0
 * - Schätzfrage: linear – exakt = 100, ab `tolerance` Abweichung = 0
 */
export function scoreAnswer(question, value) {
  if (value === null || value === undefined || Number.isNaN(value)) return { points: 0, correct: false };

  if (question.type === QuestionType.MULTIPLE_CHOICE) {
    const correct = value === question.correctIndex;
    return { points: correct ? MAX_POINTS : 0, correct };
  }

  const diff = Math.abs(value - question.answer);
  if (diff <= question.step / 2) return { points: MAX_POINTS, correct: true };
  const points = Math.max(0, Math.round(MAX_POINTS * (1 - diff / question.tolerance)));
  return { points, correct: points >= HIT_THRESHOLD };
}

/** Bewertet eine komplette Antwortliste eines Spielers. */
export function scoreAnswers(questions, rawAnswers) {
  return questions.map((q) => {
    const raw = rawAnswers.find((a) => a.questionId === q.id) ?? { questionId: q.id, value: null, timeMs: 0, timedOut: true };
    return { ...raw, ...scoreAnswer(q, raw.value) };
  });
}

export const sumPoints = (answers) => (answers ?? []).reduce((s, a) => s + (a.points || 0), 0);
export const hitCount = (answers) => (answers ?? []).filter((a) => a.correct).length;
