"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ADDR, addrUrl } from "@/lib/chain";
import { HeadTick } from "./zh";
import { ThemeToggle } from "./ThemeToggle";

export const LINKS = [
  { href: "/live/", label: "Live bell" },
  { href: "/seal/", label: "Seal" },
  { href: "/how/", label: "How it works" },
  { href: "/security/", label: "Security" },
  { href: "/cheat/", label: "Try to cheat" },
  { href: "/keypers/", label: "Keypers" },
  { href: "/ledger/", label: "Ledger" },
];

export function Nav() {
  const path = usePathname();
  const home = path === "/";
  const here = (h: string) => path === h || path + "/" === h || (h !== "/" && path.startsWith(h.replace(/\/$/, "")));
  return (
    <header className={cn("top", home && "top-dark")}>
      <div className="wrap">
        <Link href="/" className="mark"><i aria-hidden />ZeroHour</Link>
        <nav className="nav hidden lg:flex" aria-label="Main">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={here(l.href) ? "page" : undefined}>{l.label}</Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden xl:flex"><HeadTick compact /></span>
          <ThemeToggle className={home ? "text-white hover:bg-white/10 hover:text-white" : ""} />
          <Button asChild size="lg" className={cn("hidden sm:inline-flex", home && "bg-[#c92d62] text-white hover:bg-[#b0264f]")}>
            <Link href="/exam/?id=0x53cf9dc20c56b3abec5f0763981dab01f541fdb78cff5bc650c0c9d80e8670b0">See a real exam</Link>
          </Button>
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon-lg" className="lg:hidden" aria-label="Open menu"><Menu /></Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72 bg-[var(--paper)] p-6">
              <SheetTitle className="mark mb-6"><i aria-hidden />ZeroHour</SheetTitle>
              {/* SheetClose: tapping a page closes the menu (client navigation keeps this component mounted) */}
              <nav className="nav-mobile grid gap-1 text-lg font-semibold" aria-label="Mobile">
                {[{ href: "/", label: "Home" }, ...LINKS].map((l) => (
                  <SheetClose asChild key={l.href}>
                    <Link href={l.href} aria-current={(l.href === "/" ? home : here(l.href)) ? "page" : undefined}>{l.label}</Link>
                  </SheetClose>
                ))}
              </nav>
              <div className="mt-8 text-sm"><HeadTick /></div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="site-foot">
      <div className="wrap foot-grid">
        <div>
          <Link href="/" className="mark"><i aria-hidden />ZeroHour</Link>
          <p className="muted small mt-3">Exam papers that no printer, courier or exam centre can open before the bell. Built for QoreChain&apos;s Build Before Q-Day.</p>
        </div>
        <div>
          <h3>Product</h3>
          {LINKS.slice(0, 4).map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
        </div>
        <div>
          <h3>Proof</h3>
          <Link href="/ledger/">Release ledger</Link>
          <Link href="/cheat/">Try to cheat</Link>
          <a href={addrUrl(ADDR.exam)} target="_blank" rel="noreferrer">ZeroHourExam contract</a>
          <a href={addrUrl(ADDR.hourglass)} target="_blank" rel="noreferrer">HourglassRegistry contract</a>
          <a href="https://github.com/Nixon-CSE/zerohour" target="_blank" rel="noreferrer">Source code</a>
        </div>
      </div>
      <div className="wrap muted small foot-note">Every number on this site is read from QoreChain testnet (chain id 9800) and checked in your browser. Nothing here is served by a ZeroHour backend.</div>
    </footer>
  );
}
