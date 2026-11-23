import Image from "next/image";
import Link from "next/link";
import type { SeasonalTheme } from "@/lib/types";
import { cn } from "@/lib/cn";
import { SEASON_LOOK } from "./seasonal/look";

export function Logo({ className, priority, tema = null }: { className?: string; priority?: boolean; tema?: SeasonalTheme | null }) {
  const look = tema ? SEASON_LOOK[tema] : null;
  return (
    <Link href="/" className={cn("relative inline-flex shrink-0 items-center", className)} aria-label="Cartoleria Bambù - Home">
      <Image
        src="/logo-bambu.png"
        alt="Cartoleria Bambù"
        width={295}
        height={160}
        priority={priority}
        sizes="96px"
        className="h-10 w-auto sm:h-12"
      />
      {look && <look.LogoBadge className={look.logoBadgeClass} />}
    </Link>
  );
}
