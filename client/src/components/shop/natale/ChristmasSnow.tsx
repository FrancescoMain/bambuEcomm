import { Snowflake } from "./art";

/** Fiocchi radi: posizione, grandezza e tempi fissi (niente Math.random, il server e il browser devono coincidere) */
const FLAKES = [
  { left: "3%", size: 12, fall: "21s", delay: "-2s", sway: "4.2s" },
  { left: "11%", size: 8, fall: "17s", delay: "-11s", sway: "3.4s" },
  { left: "19%", size: 14, fall: "24s", delay: "-16s", sway: "5s" },
  { left: "28%", size: 9, fall: "19s", delay: "-6s", sway: "3.8s" },
  { left: "37%", size: 11, fall: "23s", delay: "-19s", sway: "4.6s" },
  { left: "46%", size: 8, fall: "18s", delay: "-9s", sway: "3.2s" },
  { left: "55%", size: 13, fall: "25s", delay: "-4s", sway: "5.4s" },
  { left: "64%", size: 9, fall: "20s", delay: "-14s", sway: "3.6s" },
  { left: "73%", size: 12, fall: "22s", delay: "-8s", sway: "4.4s" },
  { left: "81%", size: 8, fall: "18s", delay: "-17s", sway: "3.3s" },
  { left: "89%", size: 14, fall: "26s", delay: "-12s", sway: "5.2s" },
  { left: "96%", size: 10, fall: "21s", delay: "-1s", sway: "4s" },
];

/**
 * Neve che scende piano su tutto il sito: solo CSS, non blocca i clic
 * e sparisce con "riduci movimento" attivo.
 */
export function ChristmasSnow({ className = "fixed z-[35]", tone = "text-[#a9cdee]" }: { className?: string; tone?: string }) {
  return (
    <div aria-hidden className={`natale-snow pointer-events-none inset-0 overflow-hidden ${className}`}>
      {FLAKES.map((f) => (
        <span
          key={f.left}
          className="natale-flake"
          style={{ left: f.left, "--fall": f.fall, "--fall-delay": f.delay } as React.CSSProperties}
        >
          <span className="natale-sway block" style={{ "--sway": f.sway } as React.CSSProperties}>
            <span className="natale-spin block" style={{ width: f.size, height: f.size }}>
              <Snowflake className={`block h-full w-full ${tone}`} />
            </span>
          </span>
        </span>
      ))}
    </div>
  );
}
