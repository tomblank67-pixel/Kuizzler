/**
 * „Kuizzi“ – der Arcade-Automat-Maskottchen.
 * Stimmungen: idle, happy, thinking, nervous, celebrate, sad, wow
 * Das Gesicht wird auf dem Bildschirm des Automaten gezeichnet (currentColor),
 * Körperbewegungen kommen per CSS-Animation (.mood-*).
 */
export const Mood = Object.freeze({
  IDLE: 'idle', HAPPY: 'happy', THINKING: 'thinking', NERVOUS: 'nervous',
  CELEBRATE: 'celebrate', SAD: 'sad', WOW: 'wow',
});

const FACES = {
  idle: `
    <g class="m-blink"><ellipse cx="56" cy="62" rx="4.5" ry="6"/><ellipse cx="84" cy="62" rx="4.5" ry="6"/></g>
    <path d="M58 77 Q70 87 82 77" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
    <circle cx="46" cy="74" r="3.5" opacity=".35"/><circle cx="94" cy="74" r="3.5" opacity=".35"/>`,
  happy: `
    <path d="M50 64 Q56 55 62 64 M78 64 Q84 55 90 64" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
    <path d="M56 74 Q70 92 84 74 Z" />
    <circle cx="46" cy="74" r="4" opacity=".4"/><circle cx="94" cy="74" r="4" opacity=".4"/>`,
  thinking: `
    <g class="m-blink"><ellipse cx="56" cy="60" rx="4.5" ry="6"/></g>
    <path d="M78 61 L90 58" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
    <path d="M60 81 Q66 78 72 81 T84 80" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>
    <text x="96" y="54" font-size="14" font-weight="900" class="m-q">?</text>`,
  nervous: `
    <circle cx="56" cy="61" r="7" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="57" cy="62" r="2.6"/>
    <circle cx="84" cy="61" r="7" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="83" cy="62" r="2.6"/>
    <path d="M55 82 l5 -4 l5 4 l5 -4 l5 4 l5 -4 l5 4" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    <path class="m-sweat" d="M98 46 q5 8 0 11 q-5 -3 0 -11z" fill="#8fd3ff"/>`,
  celebrate: `
    <path d="M49 65 L56 56 L63 65 M77 65 L84 56 L91 65" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M54 72 H86 Q86 91 70 91 Q54 91 54 72 Z"/>
    <path d="M62 83 Q70 79 78 83 Q76 89 70 89 Q64 89 62 83Z" fill="#ff6b9a"/>
    <text x="38" y="52" font-size="10" class="m-star">✦</text><text x="94" y="50" font-size="9" class="m-star s2">✦</text>`,
  sad: `
    <path d="M49 62 L62 57 M78 57 L91 62" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="56" cy="67" rx="3.5" ry="4.5"/><ellipse cx="84" cy="67" rx="3.5" ry="4.5"/>
    <path d="M58 86 Q70 76 82 86" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
    <path class="m-tear" d="M86 73 q4 7 0 9 q-4 -2 0 -9z" fill="#8fd3ff"/>`,
  wow: `
    <circle cx="56" cy="61" r="6.5"/><circle cx="84" cy="61" r="6.5"/>
    <circle cx="58" cy="59" r="2" fill="#141641"/><circle cx="86" cy="59" r="2" fill="#141641"/>
    <ellipse cx="70" cy="82" rx="6" ry="7" fill="none" stroke="currentColor" stroke-width="4"/>`,
};

function svg(mood) {
  return `
<svg viewBox="0 0 140 185" class="m-svg" aria-hidden="true">
  <defs>
    <linearGradient id="mBody" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8f6bff"/><stop offset="1" stop-color="#5a3be0"/>
    </linearGradient>
    <linearGradient id="mSide" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4a2fc4"/><stop offset="1" stop-color="#3a24a0"/>
    </linearGradient>
    <radialGradient id="mScreen" cx="50%" cy="40%" r="70%">
      <stop offset="0" stop-color="#23266a"/><stop offset="1" stop-color="#121338"/>
    </radialGradient>
  </defs>
  <ellipse cx="70" cy="180" rx="44" ry="5" fill="#1e2350" opacity=".15" class="m-shadow"/>
  <g class="m-all">
    <g class="m-arm m-arm-l"><path d="M30 112 Q18 120 14 134" fill="none" stroke="#5a3be0" stroke-width="7" stroke-linecap="round"/><circle cx="14" cy="136" r="7" fill="#ffd23f"/></g>
    <g class="m-arm m-arm-r"><path d="M110 112 Q122 120 126 134" fill="none" stroke="#5a3be0" stroke-width="7" stroke-linecap="round"/><circle cx="126" cy="136" r="7" fill="#ffd23f"/></g>
    <rect x="34" y="162" width="22" height="13" rx="5" fill="#3a24a0"/>
    <rect x="84" y="162" width="22" height="13" rx="5" fill="#3a24a0"/>
    <path d="M28 22 Q28 8 42 8 H98 Q112 8 112 22 V160 Q112 168 104 168 H36 Q28 168 28 160 Z" fill="url(#mBody)"/>
    <path d="M28 22 Q28 8 42 8 H48 V168 H36 Q28 168 28 160 Z" fill="#fff" opacity=".08"/>
    <rect x="36" y="12" width="68" height="18" rx="7" fill="#ffd23f"/>
    <rect x="36" y="12" width="68" height="18" rx="7" fill="#fff" opacity=".0" class="m-marquee-glow"/>
    <text x="70" y="25.5" font-size="11" text-anchor="middle" font-weight="900" fill="#6c2bd9" letter-spacing="1.5">KUIZZ</text>
    <rect x="25" y="34" width="90" height="68" rx="13" fill="url(#mSide)"/>
    <rect x="31" y="39" width="78" height="58" rx="10" fill="url(#mScreen)"/>
    <g class="m-face" fill="currentColor">${FACES[mood] ?? FACES.idle}</g>
    <rect x="31" y="39" width="78" height="20" rx="10" fill="#fff" opacity=".06"/>
    <path d="M20 108 H120 L113 128 H27 Z" fill="#ff6b9a"/>
    <path d="M20 108 H120 L118 113 H22 Z" fill="#fff" opacity=".25"/>
    <g class="m-stick"><line x1="50" y1="117" x2="50" y2="101" stroke="#2a1f6e" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="100" r="6.5" fill="#ff3d5a"/><circle cx="48" cy="98" r="2" fill="#fff" opacity=".6"/></g>
    <circle cx="80" cy="118" r="5" fill="#3dd6ff" class="m-btn b1"/><circle cx="94" cy="115" r="5" fill="#ffd23f" class="m-btn b2"/>
    <rect x="58" y="140" width="24" height="12" rx="3" fill="#3a24a0"/>
    <rect x="68" y="142" width="4" height="8" rx="1.5" fill="#ffd23f"/>
  </g>
</svg>`;
}

export function mascot(mood = Mood.IDLE, { size = 140, cls = '' } = {}) {
  return `<div class="mascot mood-${mood} ${cls}" data-mood="${mood}" style="--size:${size}px">${svg(mood)}</div>`;
}

export function setMood(root, mood) {
  const m = root?.classList?.contains('mascot') ? root : root?.querySelector('.mascot');
  if (!m || m.dataset.mood === mood) return;
  m.classList.remove(`mood-${m.dataset.mood}`);
  m.classList.add(`mood-${mood}`);
  m.dataset.mood = mood;
  m.querySelector('.m-face').innerHTML = FACES[mood] ?? FACES.idle;
}
