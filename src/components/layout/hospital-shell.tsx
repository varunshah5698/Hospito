"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import {
  Activity,
  ArrowUpRight,
  BedDouble,
  Bell,
  Building2,
  ClipboardList,
  LogOut,
  Menu,
  Siren,
  X,
} from "lucide-react";
import { cn, initials } from "@/lib/utils";
import type { AppRole } from "@/lib/auth";

type NavItem = {
  href: string;
  label: string;
  icon: React.ElementType;
  badge?: number;
  exact?: boolean;
};

/**
 * Hospital-staff shell, laid out like the public network view: same sidebar,
 * header and page canvas, with hospital-desk navigation and sign-out.
 */
export function HospitalShell({
  children,
  user,
  hospitalId,
  pendingCount = 0,
}: {
  children: React.ReactNode;
  user: { fullName: string | null; email: string | null; roles: AppRole[]; primaryRole: AppRole | null; isDemo: boolean };
  hospitalId: string | null;
  pendingCount?: number;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { signOut } = useAuthActions();

  const nav: NavItem[] = [
    ...(hospitalId ? [{ href: `/hospitals/${hospitalId}`, label: "My hospital", icon: BedDouble }] : []),
    { href: "/pre-alerts", label: "Pre-alerts", icon: Bell, badge: pendingCount },
    { href: "/hospitals", label: "Hospital network", icon: Building2, exact: true },
    { href: "/case-tracking", label: "Case tracking", icon: ClipboardList },
    ...(user.roles.includes("hospital_admin") ? [{ href: "/analytics", label: "Analytics", icon: Activity }] : []),
  ];

  const roleLabel = (user.primaryRole ?? "member").replace(/_/g, " ");

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen bg-[var(--color-canvas)]">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col border-r border-[var(--color-hairline)] bg-white transition-transform duration-200",
          open ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
      >
        <div className="flex h-16 items-center gap-2.5 px-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--color-plum)] text-white">
            <Siren className="size-4" strokeWidth={2.2} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13.5px] font-semibold leading-tight tracking-[-0.01em] text-[var(--color-plum)]">
              Hospito
            </span>
            <span className="block truncate text-[10.5px] text-[var(--color-plum-400)]">Mumbai emergency network</span>
          </span>
          <button
            onClick={() => setOpen(false)}
            className="ml-auto rounded-lg p-1.5 text-[var(--color-plum-400)] hover:bg-[var(--color-lavender-soft)] lg:hidden"
            aria-label="Close menu"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="px-4 pt-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-hairline)] bg-[var(--color-canvas)] px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-plum-600)]">
            <span className="size-1.5 rounded-full bg-[var(--color-orange)]" />
            Hospital desk · update access
          </span>
        </div>

        <nav className="mt-4 flex-1 space-y-0.5 px-3">
          {nav.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] font-medium hover:bg-[var(--color-lavender-soft)] hover:text-[var(--color-plum)]",
                  active
                    ? "bg-[var(--color-lavender-soft)] font-semibold text-[var(--color-plum)]"
                    : "text-[var(--color-plum-600)]",
                )}
              >
                <item.icon className="size-4 shrink-0" strokeWidth={1.9} />
                {item.label}
                {item.badge ? (
                  <span className="ml-auto rounded-full bg-[var(--color-orange)] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-[var(--color-hairline)] p-3">
          <div className="flex items-center gap-2.5 px-1.5 py-1">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--color-lavender)] text-[12px] font-bold text-[var(--color-plum)]">
              {initials(user.fullName)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[12px] font-semibold leading-tight text-[var(--color-plum)]">
                {user.fullName ?? user.email}
              </span>
              <span className="block truncate text-[10.5px] capitalize text-[var(--color-plum-400)]">
                {roleLabel}
                {user.isDemo ? " · demo" : ""}
              </span>
            </span>
          </div>
          <p className="rounded-lg bg-[var(--color-canvas)] px-2.5 py-2 text-[10px] leading-relaxed text-[var(--color-plum-400)]">
            Updates you save here are logged with your name and shown to dispatch.
          </p>
          <Link
            href="/public"
            className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--color-plum)] text-[12px] font-semibold text-white hover:bg-[var(--color-plum-800)]"
          >
            Public network view <ArrowUpRight className="size-3.5" />
          </Link>
          <button
            onClick={handleSignOut}
            className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-medium text-[var(--color-plum-600)] hover:bg-[var(--color-lavender-soft)]"
          >
            <LogOut className="size-3.5" /> Sign out
          </button>
        </div>
      </aside>

      {open && (
        <button
          aria-label="Close menu"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-[rgba(53,1,43,0.25)] lg:hidden"
        />
      )}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-[var(--color-hairline)] bg-white/85 px-4 backdrop-blur-md lg:px-6">
          <button
            onClick={() => setOpen(true)}
            className="rounded-lg p-1.5 text-[var(--color-plum-600)] hover:bg-[var(--color-lavender-soft)] lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>
          <div className="min-w-0">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-plum-400)]">
              Hospital desk
            </p>
            <p className="truncate text-[12.5px] font-semibold text-[var(--color-plum)]">Mumbai emergency response</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-[var(--color-hairline)] bg-white px-2.5 py-1 text-[10px] font-semibold text-[var(--color-plum-600)] sm:inline-flex">
              <span className="size-1.5 rounded-full bg-[#8a4b00]" />
              Simulated capacity feed
            </span>
            <Link
              href="/public"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--color-plum)] px-4 text-[12px] font-semibold text-white hover:bg-[var(--color-plum-800)]"
            >
              Public view
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
        </header>

        <main className="mx-auto max-w-[1500px] px-4 py-5 lg:px-6">{children}</main>
      </div>
    </div>
  );
}
