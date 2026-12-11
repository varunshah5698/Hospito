import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/layout/app-shell";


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
    const supabase = await createClient();
    const { count } = await supabase
      .from("pre_alerts")
      .select("id", { count: "exact", head: true })
      .in("hospital_id", user.hospitalIds)
      .in("status", ["SENT", "DELIVERED", "ACKNOWLEDGED"]);
    pendingCount = count ?? 0;
  }

  return (
    <AppShell
      user={{
        fullName: user.fullName,
        email: user.email,
        roles: user.roles,
        primaryRole: user.primaryRole,
        isDemo: user.isDemo,
      }}
      pendingCount={pendingCount}
    >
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
