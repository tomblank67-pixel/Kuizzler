/** Himmel mit Wolken + dezente, rotierende Erdkugel */
const LAND = `
  <path d="M18 62 q8 -14 24 -10 q10 -10 20 0 q12 2 10 14 q8 10 -2 18 q-6 14 -20 10 q-8 12 -18 4 q-12 -2 -10 -14 q-12 -10 -4 -22z"/>
  <path d="M40 112 q10 -6 18 2 q8 10 4 24 q-2 16 -10 24 q-8 4 -10 -6 q-6 -14 -4 -26 q-6 -10 2 -18z"/>
  <path d="M100 52 q8 -8 18 -4 q10 -4 12 6 q-2 8 -10 10 q-6 8 -14 4 q-10 -4 -6 -16z"/>
  <path d="M104 86 q10 -8 22 -2 q10 8 6 22 q-2 18 -12 26 q-10 2 -14 -10 q-8 -12 -6 -22 q-2 -8 4 -14z"/>
  <path d="M132 50 q14 -12 34 -6 q18 2 24 14 q6 12 -6 18 q-10 10 -24 6 q-12 8 -20 -2 q-14 -10 -8 -30z"/>
  <path d="M164 124 q10 -6 20 0 q6 8 -2 14 q-10 6 -18 0 q-6 -8 0 -14z"/>`;

export function renderBackground(el) {
  el.innerHTML = `
    <div class="sun"></div>
    <div class="cloud c1"></div><div class="cloud c2"></div><div class="cloud c3"></div>
    <div class="cloud c4"></div><div class="cloud c5"></div>
    <div class="globe-wrap">
      <svg viewBox="0 0 200 200" class="globe">
        <defs>
          <radialGradient id="gOcean" cx="38%" cy="32%" r="75%">
            <stop offset="0" stop-color="#b6ecff"/><stop offset=".55" stop-color="#5bb8f0"/><stop offset="1" stop-color="#2a7cc7"/>
          </radialGradient>
          <radialGradient id="gShade" cx="35%" cy="30%" r="80%">
            <stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#0a2a5c" stop-opacity=".35"/>
          </radialGradient>
          <clipPath id="gClip"><circle cx="100" cy="100" r="96"/></clipPath>
        </defs>
        <circle cx="100" cy="100" r="96" fill="url(#gOcean)"/>
        <g clip-path="url(#gClip)">
          <g class="globe-land" fill="#7fd88a">
            <g>${LAND}</g><g transform="translate(200 0)">${LAND}</g>
          </g>
          <g fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1">
            <ellipse cx="100" cy="100" rx="96" ry="30"/><ellipse cx="100" cy="100" rx="96" ry="64"/>
            <line x1="4" y1="100" x2="196" y2="100"/>
            <ellipse cx="100" cy="100" rx="30" ry="96"/><ellipse cx="100" cy="100" rx="64" ry="96"/>
            <line x1="100" y1="4" x2="100" y2="196"/>
          </g>
          <circle cx="100" cy="100" r="96" fill="url(#gShade)"/>
        </g>
        <circle cx="100" cy="100" r="96" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2.5"/>
        <ellipse cx="66" cy="52" rx="26" ry="14" fill="#fff" opacity=".25" transform="rotate(-30 66 52)"/>
      </svg>
    </div>`;
}
