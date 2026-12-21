import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { getSessionUser } from "@/lib/auth";
import { api } from "@convex/_generated/api";
import { serverQuery } from "@/lib/convex/server";
import { AppShell } from "@/components/layout/app-shell";
import { HospitalShell } from "@/components/layout/hospital-shell";


// Authenticated, per-request screen: blocking is correct here.
export const instant = false;

async function Shell({ children }: { children: React.ReactNode }) {
  // Inside the Suspense boundary: marks the segment as request-time so the
  // session read and the badge query never run during prerender.
  await connection();
  const user = await getSessionUser();
  if (!user) redirect("/login");

  // Pending pre-alerts for the badge (hospital users only).
  let pendingCount = 0;
  if (user.hospitalIds.length > 0) {
    pendingCount = await serverQuery(api.users.pendingPreAlerts, {});
  }

  const shellUser = {
    fullName: user.fullName,
    email: user.email,
    roles: user.roles,
    primaryRole: user.primaryRole,
    isDemo: user.isDemo,
  };
  const isHospitalDesk = user.primaryRole === "hospital_admin" || user.primaryRole === "hospital_emergency_team";

  if (isHospitalDesk) {
    return (
      <HospitalShell user={shellUser} hospitalId={user.hospitalIds[0] ?? null} pendingCount={pendingCount}>
        {children}
      </HospitalShell>
    );
  }

  return (
    <AppShell user={shellUser} pendingCount={pendingCount}>
      {children}
    </AppShell>
  );

}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--color-canvas)]" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
