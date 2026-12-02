/**
 * Haptisches Feedback im Browser.
 * - Android/Chrome: navigator.vibrate()
 * - iOS Safari (18+): Klick auf ein verstecktes <input type="checkbox" switch>
 *   löst den System-Haptik-Tick aus (funktioniert nur während einer Nutzeraktion).
 */
let enabled = true;
let iosLabel = null;

const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

function iosTick() {
  try {
    if (!iosLabel) {
      const id = 'kz-haptic-switch';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.id = id;
      input.setAttribute('switch', '');
      input.style.display = 'none';
      iosLabel = document.createElement('label');
      iosLabel.htmlFor = id;
      iosLabel.style.display = 'none';
      document.body.append(input, iosLabel);
    }
    iosLabel.click();
  } catch { /* ignorieren */ }
}

function fire(pattern, iosTicks = 1) {
  if (!enabled) return;
  // Browser erlauben Vibration erst nach der ersten Berührung
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  if (canVibrate) {
    navigator.vibrate(pattern);
    return;
  }
  for (let i = 0; i < iosTicks; i++) setTimeout(iosTick, i * 110);
}

export const haptics = {
  setEnabled(v) { enabled = !!v; },
  /** Entspricht UIImpactFeedbackGenerator */
  impact(style = 'light') {
    fire({ light: 12, medium: 22, heavy: 40, rigid: 30, soft: 10 }[style] ?? 15);
  },
  /** Entspricht UISelectionFeedbackGenerator */
  selection() { fire(6); },
  /** Entspricht UINotificationFeedbackGenerator */
  notify(type = 'success') {
    const p = { success: [20, 60, 30], warning: [30, 80, 30], error: [50, 60, 50, 60, 50] }[type] ?? 20;
    fire(p, type === 'error' ? 3 : 2);
  },
};
