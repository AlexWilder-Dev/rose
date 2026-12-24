import { mulberry32 } from '../art/noise';

/**
 * Lily — a fluffy Pomsky with one ice-blue eye and one brown, painted to match
 * her photo: white coat with grey and caramel markings, a dark stripe down her
 * forehead to between her eyes, white wisps on her ear, a big chest ruff and a
 * happy open mouth. Body in side view (facing right), face turned to us.
 */

export type LilyMode = 'idle' | 'trot' | 'run' | 'jump' | 'chomp';

/** A soft, tufted outline: scallops pointing outward around an ellipse. */
function fluff(cx: number, cy: number, rx: number, ry: number, n: number, depth: number, seed: number): string {
  const rnd = mulberry32(seed);
  const pt = (a: number, k: number) => `${(cx + Math.cos(a) * rx * k).toFixed(1)},${(cy + Math.sin(a) * ry * k).toFixed(1)}`;
  const inner = 1 - depth * 0.3;
  let d = `M${pt(0, inner)}`;
  for (let i = 0; i < n; i++) {
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const am = ((i + 0.5) / n) * Math.PI * 2 + (rnd() - 0.5) * 0.1;
    const tip = 1 + depth * (0.4 + rnd() * 0.7);
    d += ` Q${pt(am, tip)} ${pt(a1, inner)}`;
  }
  return `${d} Z`;
}

const C = {
  white: '#f9f6f1',
  cream: '#f0e7db',
  shade: '#dbcfc0',
  shadeDeep: '#c9bba9',
  grey: '#8d9299',
  greyDark: '#4e5258',
  tan: '#c49668',
  tanLight: '#ddbd95',
  earInner: '#f3e2dc',
  nose: '#3b2a29',
  mouth: '#4b2a2f',
  tongue: '#ec8d9c',
  blue: '#a9d6f3',
  blueRing: '#4c86b7',
  brown: '#8b4e22',
  brownRing: '#3c2210',
  liner: '#2a2121',
};

function Leg({ x, far, cls }: { x: number; far?: boolean; cls: string }) {
  return (
    <g className={`lily-leg ${cls}`}>
      <path d={`M${x - 10},146 C${x - 11},164 ${x - 9},178 ${x - 8},186 L${x + 9},186 C${x + 10},176 ${x + 11},162 ${x + 10},146 Z`} fill={far ? C.shade : C.cream} />
      {/* feathering at the back of the leg */}
      <path d={`M${x - 10},152 q-5,6 -2,12 q-4,5 0,10`} stroke={far ? C.shadeDeep : C.shade} strokeWidth="2.2" fill="none" strokeLinecap="round" opacity="0.8" />
      <path d={fluff(x + 1, 187, 10.5, 5.5, 9, 0.28, x)} fill={far ? C.shade : C.white} />
      <path d={`M${x - 3},185 v3.5 M${x + 3},185 v3.5`} stroke={C.shadeDeep} strokeWidth="0.9" strokeLinecap="round" opacity="0.7" />
    </g>
  );
}

function Eye({ cx, cy, iris, ring }: { cx: number; cy: number; iris: string; ring: string }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r="6.2" fill={iris} />
      <circle cx={cx} cy={cy} r="6.2" fill="none" stroke={ring} strokeWidth="1.3" opacity="0.8" />
      <circle cx={cx} cy={cy + 0.4} r="3" fill="#1b1311" />
      <circle cx={cx - 2.2} cy={cy - 2.2} r="2" fill="#fff" />
      <circle cx={cx + 2.2} cy={cy + 2} r="0.9" fill="#fff" opacity="0.85" />
      <circle cx={cx} cy={cy} r="6.9" fill="none" stroke="#5a4744" strokeWidth="1.1" opacity="0.7" />
    </g>
  );
}

export function LilyDog({ mode, prize }: { mode: LilyMode; prize: boolean }) {
  return (
    <svg className={`lily lily--${mode}`} viewBox="22 4 204 196" aria-hidden>
      <defs>
        {/* a watercolour edge and a little paper grain for the static parts */}
        <filter id="lily-paint" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G" result="d" />
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="9" result="g" />
          <feColorMatrix in="g" type="matrix" values="0 0 0 0 0.36  0 0 0 0 0.29  0 0 0 0 0.26  0 0 0 0.16 0" result="ga" />
          <feComposite in="ga" in2="d" operator="in" result="grain" />
          <feMerge>
            <feMergeNode in="d" />
            <feMergeNode in="grain" />
          </feMerge>
        </filter>
        <filter id="lily-soft" x="-15%" y="-15%" width="130%" height="130%">
          <feGaussianBlur stdDeviation="1.4" />
        </filter>
        <radialGradient id="lily-body" cx="55%" cy="30%" r="75%">
          <stop offset="0" stopColor={C.white} />
          <stop offset="0.65" stopColor={C.cream} />
          <stop offset="1" stopColor={C.shade} />
        </radialGradient>
        <linearGradient id="lily-saddle" x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0" stopColor={C.grey} />
          <stop offset="0.55" stopColor={C.grey} />
          <stop offset="1" stopColor={C.tan} stopOpacity="0.7" />
        </linearGradient>
        <linearGradient id="lily-cap" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={C.grey} />
          <stop offset="0.28" stopColor={C.tan} />
          <stop offset="0.5" stopColor={C.tanLight} />
          <stop offset="0.72" stopColor={C.tan} />
          <stop offset="1" stopColor={C.grey} />
        </linearGradient>
        <linearGradient id="lily-ear" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.greyDark} />
          <stop offset="0.45" stopColor={C.tan} />
          <stop offset="1" stopColor={C.grey} />
        </linearGradient>
        <linearGradient id="lily-tail" x1="0.3" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor={C.grey} />
          <stop offset="0.35" stopColor={C.tanLight} />
          <stop offset="0.55" stopColor={C.white} />
          <stop offset="1" stopColor={C.cream} />
        </linearGradient>
        <radialGradient id="lily-face" cx="50%" cy="62%" r="62%">
          <stop offset="0" stopColor="#fffefb" />
          <stop offset="0.8" stopColor={C.white} />
          <stop offset="1" stopColor={C.cream} />
        </radialGradient>
        <radialGradient id="lily-cheek" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor={C.grey} stopOpacity="0.5" />
          <stop offset="1" stopColor={C.grey} stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse className="lily-shadow" cx="116" cy="191" rx="58" ry="5" fill="rgba(70,45,45,0.15)" />

      {/* plume tail, curled over her back */}
      <g className="lily-tail" transform="translate(6 12)">
        <path d="M76,122 C58,118 46,104 46,88 C46,70 58,58 74,58 C90,58 98,70 94,82 C90,92 80,96 78,106 Z" fill="url(#lily-tail)" />
        <path d={fluff(70, 82, 24, 24, 15, 0.3, 3)} fill="url(#lily-tail)" opacity="0.95" />
        <path d="M56,72 C62,64 72,62 82,66" stroke={C.greyDark} strokeWidth="2" fill="none" opacity="0.4" strokeLinecap="round" />
        <path d="M58,92 q6,4 14,4 M62,100 q6,2 12,1" stroke={C.shade} strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </g>

      <Leg x={84} far cls="lily-leg--bf" />
      <Leg x={136} far cls="lily-leg--ff" />

      <g filter="url(#lily-paint)">
        {/* body */}
        <path d={fluff(110, 130, 50, 33, 24, 0.14, 7)} fill="url(#lily-body)" />
        <ellipse cx="108" cy="150" rx="40" ry="9" fill={C.shade} opacity="0.5" />
        {/* grey saddle with the dark stripe down her back */}
        <path d="M66,124 C68,104 92,96 118,96 C136,96 148,102 152,112 C136,108 118,108 100,111 C86,114 74,118 66,124 Z" fill="url(#lily-saddle)" opacity="0.9" filter="url(#lily-soft)" />
        <path d="M74,112 C94,102 118,100 142,104" stroke={C.greyDark} strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.5" filter="url(#lily-soft)" />
        <path d="M82,118 q6,-4 12,-3 M102,113 q6,-3 12,-2 M120,112 q6,-2 11,0" stroke={C.greyDark} strokeWidth="1" fill="none" opacity="0.3" strokeLinecap="round" />
      </g>

      <Leg x={98} cls="lily-leg--bn" />
      <Leg x={150} cls="lily-leg--fn" />

      <g filter="url(#lily-paint)">
        {/* chest ruff */}
        <path d={fluff(150, 126, 28, 30, 18, 0.24, 11)} fill={C.white} />
        <path d="M138,128 q4,6 2,12 M150,132 q3,6 1,11 M162,127 q3,5 1,10" stroke={C.shade} strokeWidth="1.1" fill="none" opacity="0.75" strokeLinecap="round" />
      </g>

      {/* head, turned to face us, with her little head tilt */}
      <g className="lily-head">
        <g transform="rotate(-6 158 84)">
          <g filter="url(#lily-paint)">
            {/* ears: soft and rounded, white fluff inside, a grey-caramel rim */}
            <g className="lily-ear lily-ear--l">
              <path d="M124,68 C120,54 123,42 130,33 Q134,29 138,33 C145,40 151,48 155,58 Z" fill={C.tanLight} />
              <path d="M124,68 C120,54 123,42 130,33 Q134,29 138,33" stroke={C.grey} strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.4" filter="url(#lily-soft)" />
              <path d="M129,63 C127,53 129,45 133,39 C139,45 144,51 148,59 Z" fill={C.white} />
              <path d="M130,61 q1,-8 3,-15 M135,60 q1,-6 1,-12 M140,60 q0,-5 -1,-9" stroke={C.cream} strokeWidth="1.4" fill="none" strokeLinecap="round" opacity="0.9" />
            </g>
            <g className="lily-ear lily-ear--r">
              <path d="M192,68 C196,54 193,42 186,33 Q182,29 178,33 C171,40 165,48 161,58 Z" fill={C.tanLight} />
              <path d="M192,68 C196,54 193,42 186,33 Q182,29 178,33" stroke={C.grey} strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.4" filter="url(#lily-soft)" />
              <path d="M187,63 C189,53 187,45 183,39 C177,45 172,51 168,59 Z" fill={C.white} />
              <path d="M186,61 q-1,-8 -3,-15 M181,60 q-1,-6 -1,-12 M176,60 q0,-5 1,-9" stroke={C.cream} strokeWidth="1.4" fill="none" strokeLinecap="round" opacity="0.9" />
            </g>

            {/* big round fluffy face with cheek ruffs */}
            <path d={fluff(158, 84, 42, 34, 26, 0.18, 21)} fill="url(#lily-face)" />
            <ellipse cx="122" cy="88" rx="9" ry="13" fill="url(#lily-cheek)" opacity="0.7" />
            <ellipse cx="194" cy="88" rx="9" ry="13" fill="url(#lily-cheek)" opacity="0.7" />

            {/* soft caramel crown, blending into the white */}
            <path d="M124,72 C123,56 138,46 158,46 C178,46 193,56 192,72 C186,68 180,66 174,68 C169,66 164,69 158,77 C152,69 147,66 142,68 C136,66 130,68 124,72 Z" fill="url(#lily-cap)" opacity="0.62" filter="url(#lily-soft)" />
            {/* the fine dark line down her forehead */}
            <path d="M158,50 C157.6,58 157.6,66 158,73" stroke={C.greyDark} strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.55" filter="url(#lily-soft)" />

            {/* the long white wisps on her ear */}
            <path d="M127,50 q-11,-5 -21,-3 M126,43 q-9,-7 -17,-9 M128,57 q-10,0 -17,4" stroke={C.white} strokeWidth="1.8" fill="none" strokeLinecap="round" />
          </g>

          {/* her right eye is ice blue (on our left), her left eye warm brown */}
          <Eye cx={145} cy={83} iris={C.blue} ring={C.blueRing} />
          <Eye cx={171} cy={83} iris={C.brown} ring={C.brownRing} />

          {/* muzzle, nose and happy smile */}
          <ellipse cx="158" cy="99" rx="14" ry="10" fill="#fffefb" />
          <g className="lily-mouth">
            <path d="M149,103 Q158,109 167,103 Q165.5,113 158,114.5 Q150.5,113 149,103 Z" fill={C.mouth} />
            <ellipse cx="158" cy="110.5" rx="5.8" ry="4.6" fill={C.tongue} />
            <path d="M158,107.5 v5" stroke="#d07282" strokeWidth="0.7" />
          </g>
          <path d="M146.5,101.5 q2,1.5 2.8,1.8 M169.5,101.5 q-2,1.5 -2.8,1.8" stroke="#b8aca0" strokeWidth="1" fill="none" strokeLinecap="round" />
          <path d="M151.5,94 Q158,90 164.5,94 Q163.5,99.5 158,101 Q152.5,99.5 151.5,94 Z" fill={C.nose} />
          <ellipse cx="155.5" cy="94" rx="2.2" ry="1.1" fill="#fff" opacity="0.4" />
        </g>

        {/* the stolen rose */}
        {prize && (
          <g className="lily-prize">
            <path d="M140,112 C132,116 126,122 120,130" stroke="#5f7f5b" strokeWidth="2.2" fill="none" strokeLinecap="round" />
            <path d="M128,121 q-8,-2 -10,5 q7,2 10,-5 Z" fill="#7d9b74" />
            <circle cx="145" cy="111" r="9" fill="#d47b8d" />
            <path d="M140,109 q5,-5 10,0 q-2,6 -7,5 q-4,-2 -1,-5" fill="none" stroke="#a84d64" strokeWidth="1.3" />
            <circle cx="142" cy="107" r="3.2" fill="#ec9fb0" opacity="0.8" />
          </g>
        )}
      </g>
    </svg>
  );
}
