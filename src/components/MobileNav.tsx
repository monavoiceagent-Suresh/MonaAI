import { Link } from "@tanstack/react-router";
import { useState, type ComponentType } from "react";
import { LogOut, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { monaLogoUrl } from "@/lib/branding";

export type MobileNavItem = { label: string; to: string; icon: ComponentType<{ className?: string }> };

/** Top bar + slide-in drawer shown below the `md` breakpoint, where the desktop sidebar is hidden. */
export function MobileNav({
  items,
  active,
  ariaLabel,
  name,
  email,
  onLogout,
}: {
  items: readonly MobileNavItem[];
  active: string;
  ariaLabel: string;
  name: string;
  email?: string;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border bg-card/95 px-4 backdrop-blur md:hidden">
      <img src={monaLogoUrl} alt="Mona — AI Voice Agent" className="h-7 w-auto" />
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Open menu">
            <Menu />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="flex w-72 max-w-[85vw] flex-col p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Main navigation</SheetDescription>
          <div className="border-b border-border px-5 py-4">
            <img src={monaLogoUrl} alt="Mona — AI Voice Agent" className="h-8 w-auto" />
          </div>
          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label={ariaLabel}>
            {items.map(({ label, to, icon: Icon }) => (
              <Button
                key={label}
                variant="ghost"
                asChild
                className={`h-12 w-full justify-start gap-3 rounded-xl px-3.5 ${active === label ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground"}`}
              >
                <Link to={to} onClick={() => setOpen(false)}>
                  <Icon className="h-5 w-5 shrink-0" />
                  <span className="min-w-0 text-left leading-tight">{label}</span>
                </Link>
              </Button>
            ))}
          </nav>
          <div className="flex items-center gap-3 border-t border-border px-4 py-4">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{name}</p>
              {email && <p className="truncate text-xs text-muted-foreground">{email}</p>}
            </div>
            <Button variant="ghost" size="icon" aria-label="Log out" onClick={onLogout}>
              <LogOut />
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
