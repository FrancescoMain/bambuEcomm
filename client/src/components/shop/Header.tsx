import type { CategoryNode, StoreSettings } from "@/lib/types";
import type { ActiveSeason } from "@/lib/seasonal";
import { cn } from "@/lib/cn";
import { Logo } from "./Logo";
import { SearchBox } from "./SearchBox";
import { MegaMenu } from "./MegaMenu";
import { HeaderActions, MenuButton } from "./HeaderActions";
import { TopBar } from "./TopBar";
import { Countdown } from "./Countdown";
import { CartDrawer } from "./CartDrawer";
import { MobileMenu } from "./MobileMenu";
import { ChristmasLights } from "./natale/ChristmasLights";

export function Header({
  tree,
  settings,
  seasonal = null,
}: {
  tree: CategoryNode[];
  settings: StoreSettings;
  seasonal?: ActiveSeason | null;
}) {
  const tema = seasonal?.tema ?? null;
  return (
    <>
      {settings.countdown.attivo && settings.countdown.data && (
        <Countdown titolo={settings.countdown.titolo} data={settings.countdown.data} link={settings.countdown.link} />
      )}
      <TopBar settings={settings} tema={tema} />
      <header
        className={cn(
          "sticky top-0 z-40 border-b bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85",
          tema ? "border-transparent" : "border-paper-line"
        )}
      >
        <div className="relative">
          <div className="container flex h-[72px] items-center gap-3 lg:h-20 lg:gap-6">
            <MenuButton />
            <Logo priority tema={tema} />
            <SearchBox className="mx-auto hidden w-full max-w-xl md:block" />
            <div className="ml-auto md:ml-0">
              <HeaderActions />
            </div>
          </div>
          <div className="container pb-3 md:hidden">
            <SearchBox />
          </div>
          <div className="container hidden h-12 items-center border-t border-paper-line lg:flex">
            <MegaMenu tree={tree} seasonal={seasonal} />
          </div>
        </div>
        {tema === "halloween" && <div aria-hidden className="halloween-stripe h-1.5" />}
        {tema === "natale" && <ChristmasLights />}
      </header>
      <CartDrawer freeShippingThreshold={settings.spedizione.sogliaGratuita} />
      <MobileMenu tree={tree} settings={settings} seasonal={seasonal} />
    </>
  );
}
