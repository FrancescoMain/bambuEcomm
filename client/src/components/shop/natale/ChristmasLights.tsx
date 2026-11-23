const COLORS = ["#e23a3a", "#f6c445", "#2fa36b", "#4aa8e8"];
/** Abbastanza tratti da coprire anche gli schermi larghi: quelli in più vengono tagliati */
const SEGMENTS = Array.from({ length: 64 }, (_, i) => i);

/**
 * Filo di lucine appeso sotto l'header: si accendono a turno (ferme con "riduci movimento")
 * e non coprono i clic sui contenuti sotto.
 */
export function ChristmasLights() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-full flex h-4 overflow-hidden">
      {SEGMENTS.map((i) => (
        <svg key={i} viewBox="0 0 44 16" className="h-4 w-11 shrink-0">
          <path d="M0 1q22 8 44 0" fill="none" stroke="#1f3b2d" strokeWidth="1.2" />
          <rect x="20" y="4" width="4" height="3" rx="1" fill="#3d4a43" />
          <ellipse
            cx="22"
            cy="10.5"
            rx="3"
            ry="4.2"
            fill={COLORS[i % COLORS.length]}
            className="natale-twinkle"
            style={{ animationDelay: `${(i % 3) * -0.8}s` }}
          />
        </svg>
      ))}
    </div>
  );
}
