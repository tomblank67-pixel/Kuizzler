import { QuestionType } from '../models/models.js';

/** Normalverteilte Zufallszahl (Box-Muller) */
function gauss() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const roundToStep = (v, step) => Math.round(v / step) * step;

/**
 * Simuliert einen realistisch spielenden Gegner.
 * skill 0–1: Wahrscheinlichkeit für MC-Treffer & Präzision bei Schätzungen.
 */
export function simulateAnswers(questions, skill, timeMode) {
  const limitMs = timeMode?.kind === 'timed' ? timeMode.seconds * 1000 : 25000;
  return questions.map((q) => {
    const timeMs = Math.round(limitMs * (0.2 + Math.random() * 0.65));
    // Selten: Zeit verpennt
    if (timeMode?.kind === 'timed' && Math.random() < 0.03) {
      return { questionId: q.id, value: null, timeMs: limitMs, timedOut: true };
    }
    if (q.type === QuestionType.MULTIPLE_CHOICE) {
      let value = q.correctIndex;
      if (Math.random() > skill) {
        const wrong = q.options.map((_, i) => i).filter((i) => i !== q.correctIndex);
        value = wrong[Math.floor(Math.random() * wrong.length)];
      }
      return { questionId: q.id, value, timeMs, timedOut: false };
    }
    const spread = q.tolerance * (1.15 - skill) * 0.85;
    let value = q.answer + gauss() * spread;
    value = Math.min(q.max, Math.max(q.min, roundToStep(value, q.step)));
    return { questionId: q.id, value, timeMs, timedOut: false };
  });
}
