import { usePermissions } from "@/lib/use-permissions";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import {
  AudioLines,
  LayoutGrid,
  Megaphone,
  MessageSquareText,
  PhoneIncoming,
  PhoneOutgoing,
  Tags,
  PanelLeftClose,
  PanelLeftOpen,
  Coins,
  LogOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SESSION_QUERY_KEY, signOutCurrentUser, useAuthSession } from "@/lib/auth";
import { monaLogoUrl } from "@/lib/branding";
import { getWorkspaceCredits } from "@/lib/workspace.functions";
import { MobileNav } from "@/components/MobileNav";
import { useWorkspaceServices } from "@/lib/use-workspace-services";
import { servicePageLabels, tenantServiceInfo } from "@/lib/tenant-services";
import { pagePermissions, permissionInfo, permissionKeys } from "@/lib/role-permissions";

const menu = [
  { label: "Dashboard", icon: LayoutGrid },
  { label: "Campaigns", icon: Megaphone },
  { label: "Prompts", icon: MessageSquareText },
  { label: "Inbound Numbers", icon: PhoneIncoming },
  { label: "Outbound Calls", icon: PhoneOutgoing },
  { label: "Call Outcome Rules", icon: Tags },
];
const menuRoutes: Record<string, string> = {
  Dashboard: "/dashboard",
  Campaigns: "/campaigns",
  Prompts: "/prompts",
  "Inbound Numbers": "/inbound",
  "Outbound Calls": "/outbound-calls",
  "Call Outcome Rules": "/call-outcome-rules",
};
export function WorkspaceShell({ active, children }: { active: string; children: ReactNode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const { status, user } = useAuthSession();
  const can = usePermissions();
  const viewOnly = !permissionKeys.some((key) => permissionInfo[key].changes && can[key]);
  const services = useWorkspaceServices();
  const visibleMenu = menu.filter((m) => {
    const service = servicePageLabels[m.label];
    const permission = pagePermissions[m.label];
    return (!service || services[service]) && (!permission || can[permission]);
  });
  const pageService = servicePageLabels[active];
  const pageBlocked = pageService !== undefined && !services[pageService];
  const pagePermission = pagePermissions[active];
  const pageForbidden = pagePermission !== undefined && !can[pagePermission];
  useEffect(() => {
    if (status === "signed-out") void navigate({ to: "/login", replace: true });
  }, [status, navigate]);
  const credits = useQuery({
    queryKey: ["workspace-credits"],
    queryFn: () => getWorkspaceCredits(),
    enabled: status === "signed-in",
  });
  if (status !== "signed-in") return null;
  const logout = () => {
    void signOutCurrentUser().then(() => {
      queryClient.setQueryData(SESSION_QUERY_KEY, { user: null });
      return navigate({ to: "/login", replace: true });
    });
  };
  const name = user?.fullName || user?.email.split("@")[0] || "Signed in";
  const initial = name.charAt(0).toUpperCase();
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground md:flex-row">
      <MobileNav
        items={visibleMenu.map((m) => ({ ...m, to: menuRoutes[m.label] }))}
        active={active}
        ariaLabel="Workspace"
        name={name}
        email={user?.email}
        onLogout={logout}
      />
      <aside
        className={`sticky top-0 hidden h-screen md:flex shrink-0 flex-col border-r border-border bg-card transition-all duration-300 ${collapsed ? "w-20" : "w-20 lg:w-64"}`}
      >
        <div className="relative flex items-center justify-center gap-3 border-b border-border px-4 py-5">
          {collapsed ? (
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orb text-primary-foreground">
              <AudioLines className="h-5 w-5" />
            </span>
          ) : (
            <img src={monaLogoUrl} alt="Mona — AI Voice Agent" className="h-9 w-auto" />
          )}

          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle menu"
            title="Toggle menu"
            className="absolute -right-4 top-7 hidden h-7 w-7 rounded-full border border-border bg-card lg:flex"
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Workspace">
          {visibleMenu.map(({ label, icon: Icon }) => {
            const content = (
              <>
                <Icon className="h-5 w-5 shrink-0" />
                <span
                  className={
                    collapsed
                      ? "sr-only"
                      : "hidden min-w-0 whitespace-normal text-left leading-tight lg:inline"
                  }
                >
                  {label}
                </span>
              </>
            );
            const cls = `h-12 w-full justify-start gap-3 rounded-xl px-3.5 ${collapsed ? "justify-center" : ""} ${active === label ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground"}`;
            return (
              <Button key={label} variant="ghost" asChild className={cls}>
                <Link
                  to={
                    label === "Campaigns"
                      ? "/campaigns"
                      : label === "Prompts"
                        ? "/prompts"
                        : label === "Inbound Numbers"
                          ? "/inbound"
                          : label === "Outbound Calls"
                            ? "/outbound-calls"
                            : label === "Call Outcome Rules"
                              ? "/call-outcome-rules"
                              : "/dashboard"
                  }
                  title={label}
                >
                  {content}
                </Link>
              </Button>
            );
          })}
        </nav>
        {!collapsed && (
          <div className="mx-3 mb-4 hidden rounded-2xl border border-border bg-background p-4 text-center lg:block">
            <p className="flex items-center justify-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Coins className="h-3.5 w-3.5" /> AI Credits
            </p>
            {credits.isLoading ? (
              <p className="mt-1 text-sm text-muted-foreground">Loading…</p>
            ) : credits.isError ? (
              <p className="mt-1 text-xs text-destructive">Couldn't load credits</p>
            ) : credits.data?.client ? (
              <>
                <p className="mt-1 text-3xl font-semibold text-primary">
                  {credits.data.client.creditBalance.toLocaleString("en-IN")}
                </p>
                <p className="text-xs text-muted-foreground">minutes remaining</p>
              </>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                No workspace linked to this account
              </p>
            )}
          </div>
        )}
        <div className="flex items-center gap-3 border-t border-border px-4 py-4">
          {!collapsed && (
            <>
              <span className="hidden h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground lg:grid">
                {initial}
              </span>
              <div className="hidden min-w-0 flex-1 lg:block">
                <p className="truncate text-sm font-medium">{name}</p>
                <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
              </div>
            </>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label="Log out"
            title="Log out"
            onClick={() => {
              void signOutCurrentUser().then(() => {
                queryClient.setQueryData(SESSION_QUERY_KEY, { user: null });
                return navigate({ to: "/login", replace: true });
              });
            }}
          >
            <LogOut />
          </Button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-5 md:p-7 xl:p-10">
        {viewOnly && (
          <p className="mb-5 rounded-lg border border-border bg-muted/40 px-4 py-2 text-sm text-muted-foreground">
            View only: you can see this workspace but not change it.
          </p>
        )}
        {pageBlocked && pageService ? (
          <div className="mx-auto max-w-lg py-24 text-center">
            <h1 className="text-2xl font-semibold">{tenantServiceInfo[pageService].label} isn't enabled</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              This service isn't part of your workspace. Contact your administrator to have it turned on.
            </p>
          </div>
        ) : pageForbidden ? (
          <div className="mx-auto max-w-lg py-24 text-center">
            <h1 className="text-2xl font-semibold">You don't have access to {active}</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Your role in this workspace doesn't include this page. Contact your administrator if you need it.
            </p>
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
