// Illustrazioni del tema Natale: SVG in linea, nessuna immagine da scaricare.

type ArtProps = { className?: string };

const LIGHTS = [
  { cx: 34, cy: 36, fill: "#e23a3a" },
  { cx: 45, cy: 40, fill: "#4aa8e8" },
  { cx: 25, cy: 58, fill: "#f6c445" },
  { cx: 40, cy: 54, fill: "#e23a3a" },
  { cx: 54, cy: 60, fill: "#fff3c4" },
  { cx: 17, cy: 80, fill: "#4aa8e8" },
  { cx: 31, cy: 77, fill: "#fff3c4" },
  { cx: 48, cy: 81, fill: "#e23a3a" },
  { cx: 62, cy: 77, fill: "#f6c445" },
];

/** Albero con la stella e le lucine che si accendono a turno */
export function ChristmasTree({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 80 100" className={className} aria-hidden focusable="false">
      <rect x="34" y="84" width="12" height="13" rx="2" fill="#7a4a2a" />
      <g strokeLinejoin="round" strokeWidth="4">
        <path d="M40 46L76 86H4z" fill="#1b6b45" stroke="#1b6b45" />
        <path d="M40 30L68 66H12z" fill="#21804f" stroke="#21804f" />
        <path d="M40 14L60 44H20z" fill="#289459" stroke="#289459" />
      </g>
      <path d="M22 51q18 10 36-2M14 72q26 14 52-2" fill="none" stroke="#f6c445" strokeWidth="1.5" strokeLinecap="round" opacity="0.85" />
      {LIGHTS.map((l, i) => (
        <circle
          key={i}
          cx={l.cx}
          cy={l.cy}
          r="2.8"
          fill={l.fill}
          className="natale-twinkle"
          style={{ animationDelay: `${(i % 4) * -0.6}s` }}
        />
      ))}
      <polygon
        points="40,3 42,8.25 47.6,8.5 43.2,12.05 44.7,17.5 40,14.4 35.3,17.5 36.8,12.05 32.4,8.5 38,8.25"
        fill="#f6c445"
        stroke="#f6c445"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Stella cometa per i menu */
export function Star({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden focusable="false">
      <polygon
        points="12,1 14.76,8.2 22.46,8.6 16.47,13.45 18.47,20.9 12,16.7 5.53,20.9 7.53,13.45 1.54,8.6 9.24,8.2"
        fill="#f6c445"
        stroke="#f6c445"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Pacco regalo: colore della carta e del nastro a scelta */
export function Gift({ className, box = "#d62839", ribbon = "#f6c445" }: ArtProps & { box?: string; ribbon?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden focusable="false">
      <rect x="9" y="27" width="46" height="33" rx="3" fill={box} />
      <rect x="9" y="27" width="46" height="6" fill="#000" opacity="0.12" />
      <rect x="6" y="19" width="52" height="11" rx="3" fill={box} />
      <rect x="28" y="19" width="8" height="41" fill={ribbon} />
      <path d="M32 19c-5-11-18-10-15-3 2 4 9 4 15 3zM32 19c5-11 18-10 15-3-2 4-9 4-15 3z" fill={ribbon} />
    </svg>
  );
}

/** Fiocco di neve a sei punte (colore dal testo) */
export function Snowflake({ className }: ArtProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 2v20M3.34 7l17.32 10M3.34 17l17.32-10" />
      <path d="M9.6 4.2L12 7l2.4-2.8M9.6 19.8L12 17l2.4 2.8M17.55 17.98l-1.22-3.48 3.62-.68M6.45 6.02L7.67 9.5l-3.62.68M19.95 10.18l-3.62-.68 1.22-3.48M4.05 13.82l3.62.68-1.22 3.48" />
    </svg>
  );
}

/** Cappello di Babbo Natale da appoggiare sul logo */
export function SantaHat({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 64 56" className={className} aria-hidden focusable="false">
      <path d="M10 44C12 26 24 10 42 8c8-1 14 4 16 12-6-4-12-4-16 0-4 6 2 16 8 24z" fill="#d62839" />
      <path d="M42 8c8-1 14 4 16 12-6-4-12-4-16 0-2 3-1 8 2 13-8-6-10-18-2-25z" fill="#000" opacity="0.15" />
      <rect x="4" y="40" width="50" height="12" rx="6" fill="#fff" stroke="#e5e7eb" />
      <circle cx="57" cy="22" r="6" fill="#fff" stroke="#e5e7eb" />
    </svg>
  );
}
