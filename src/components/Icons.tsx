import type { SVGProps } from 'react';

// Hand-drawn feeling line icons: round caps, slightly imperfect curves.
const base = (p: SVGProps<SVGSVGElement>) => ({
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...p,
});

export const IconSun = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12.2" r="3.9" />
    <path d="M12 3.2v2.1M12 18.9v2M20.8 12.1h-2.1M5.3 12H3.2M18.2 5.8l-1.5 1.5M7.3 16.8l-1.4 1.4M18.3 18.3l-1.5-1.5M7.2 7.2 5.8 5.8" />
  </svg>
);

export const IconSunrise = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M6.6 16.2a5.4 5.4 0 0 1 10.8-.1" />
    <path d="M3 19.4h18M12 4.6v3.2M4.9 9.1l1.8 1.6M19.1 9.2l-1.8 1.5" />
  </svg>
);

export const IconMoon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M19.6 14.6A7.8 7.8 0 0 1 9.3 4.3a7.9 7.9 0 1 0 10.3 10.3Z" />
  </svg>
);

export const IconSparkle = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M12 3.5c.6 4.4 2 6.4 6.5 7.6-4.5 1.3-5.9 3.3-6.5 8.4-.7-5.1-2.1-7.1-6.6-8.4C9.9 9.9 11.3 7.9 12 3.5Z" />
  </svg>
);

export const IconPlus = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ strokeWidth: 1.9, ...p })}>
    <path d="M12 5.2v13.6M5.2 12.1h13.6" />
  </svg>
);

export const IconCheck = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ strokeWidth: 2.2, ...p })}>
    <path d="m5.6 12.6 4.1 4 8.6-9.2" />
  </svg>
);

export const IconGear = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="2.9" />
    <path d="M12 2.9v2.3M12 18.8v2.3M21.1 12h-2.3M5.2 12H2.9M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6M18.4 18.4l-1.6-1.6M7.2 7.2 5.6 5.6" />
    <circle cx="12" cy="12" r="6.3" />
  </svg>
);

export const IconClose = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ strokeWidth: 1.8, ...p })}>
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
  </svg>
);

export const IconChevron = (p: SVGProps<SVGSVGElement> & { dir?: 'left' | 'right' | 'down' | 'up' }) => {
  const { dir = 'right', ...rest } = p;
  const r = { right: 0, down: 90, left: 180, up: 270 }[dir];
  return (
    <svg {...base({ strokeWidth: 1.8, ...rest })} style={{ transform: `rotate(${r}deg)`, ...rest.style }}>
      <path d="m9.5 5.5 6.2 6.5-6.2 6.5" />
    </svg>
  );
};

export const IconFlower = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M12 13.2c-3.6 0-5.4-2.4-5.1-6.2 1.5.3 2.6 1 3.4 2 .3-1.9 1-3.4 1.7-4.4.8 1 1.4 2.5 1.7 4.4.8-1 1.9-1.7 3.4-2 .3 3.8-1.5 6.2-5.1 6.2Z" />
    <path d="M12 13.2v7.3M12 17.4c-1.7-.1-3.2-1-4-2.4M12 18.6c1.6-.2 2.9-1 3.6-2.3" />
  </svg>
);

export const IconLeaves = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M5 19c0-7.4 4.6-12.2 14-13.6C18.6 14 13.6 19 5 19Z" />
    <path d="M5 19c3.1-3.7 6.1-6.4 9.6-8.6" />
  </svg>
);

export const IconBloom = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="11" r="2.4" />
    <path d="M12 8.6c-.2-2.3.5-4 2.3-5 1.1 2 .7 3.9-1 5.3M14.3 10.2c1.9-1.2 3.8-1.3 5.3.1-1.5 1.7-3.4 2-5.4 1M13.6 13c1.4 1.7 1.8 3.6.8 5.3-2-.8-2.9-2.6-2.4-4.9M10.6 13.2c-.9 2-2.4 3.2-4.4 3.1.1-2.1 1.5-3.6 3.7-4.2M9.6 10.4C7.4 10.4 5.8 9.4 5 7.6c2-.9 3.8-.4 5.2 1.3" />
    <path d="M12 13.4v7.2" />
  </svg>
);

export const IconShare = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M12 3.8v11.4M8 7.6l4-3.9 4 3.9" />
    <path d="M7.4 10.4H6.2a1.8 1.8 0 0 0-1.8 1.8v6.3a1.8 1.8 0 0 0 1.8 1.8h11.6a1.8 1.8 0 0 0 1.8-1.8v-6.3a1.8 1.8 0 0 0-1.8-1.8h-1.2" />
  </svg>
);

export const IconDownload = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M12 4v11M7.8 11l4.2 4.2 4.2-4.2M5 19.6h14" />
  </svg>
);

export const IconBell = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M6.3 16.4V11a5.7 5.7 0 0 1 11.4 0v5.4l1.6 1.8H4.7Z" />
    <path d="M10 20.4a2.2 2.2 0 0 0 4 0" />
  </svg>
);

export const IconSkip = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4.6 12c0-4.1 3.3-7.4 7.4-7.4 2.6 0 4.8 1.3 6.2 3.3M19.4 12c0 4.1-3.3 7.4-7.4 7.4-2.6 0-4.8-1.3-6.2-3.3" />
    <path d="M18.6 4.4v3.8h-3.8M5.4 19.6v-3.8h3.8" />
  </svg>
);

export const IconEdit = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M14.9 5.3 18.7 9l-9.6 9.6-4.4.7.7-4.4 9.5-9.6Z" />
  </svg>
);

export const IconArchive = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="3.8" y="4.6" width="16.4" height="4.3" rx="1.2" />
    <path d="M5.4 8.9v9.3c0 .9.7 1.6 1.6 1.6h10c.9 0 1.6-.7 1.6-1.6V8.9M10 12.6h4" />
  </svg>
);

export const IconTrash = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4.8 7h14.4M9.6 7V5.2h4.8V7M6.6 7l.9 12.2c.1.8.7 1.4 1.5 1.4h6c.8 0 1.4-.6 1.5-1.4L17.4 7" />
  </svg>
);

export const IconDrag = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M8 7.5h8M8 12h8M8 16.5h8" />
  </svg>
);

export const IconInfo = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.4" />
    <path d="M12 11v5.2M12 7.9v.1" />
  </svg>
);

export const IconMinus = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base({ strokeWidth: 1.9, ...p })}>
    <path d="M5.2 12.1h13.6" />
  </svg>
);

export const IconHome = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4.6 10.4 12 4.4l7.4 6V19a1.2 1.2 0 0 1-1.2 1.2H5.8A1.2 1.2 0 0 1 4.6 19Z" />
    <path d="M9.8 20.2v-5.4h4.4v5.4" />
  </svg>
);

export const SLOT_ICON = {
  morning: IconSunrise,
  afternoon: IconSun,
  evening: IconMoon,
  anytime: IconSparkle,
} as const;
