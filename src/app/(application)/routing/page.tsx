import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser, canDispatch } from "@/lib/auth";
import { api } from "@convex/_generated/api";
import { serverQuery } from "@/lib/convex/server";
import { RoutingWorkspace } from "@/components/routing/routing-workspace";
import { getLiveIncidents } from "@/lib/traffic";
import { Skeleton } from "@/components/ui";


// Authenticated, per-request screen: blocking is correct here.
export const instant = false;

export const metadata = { title: "Routing & hazards" };


async function Body({ canReport }: { canReport: boolean }) {
  const [{ hazards, corridors }, liveIncidents] = await Promise.all([
    serverQuery(api.hazards.list, {}),
    getLiveIncidents(),
  ]);

  return (
    <RoutingWorkspace
      hazards={[...liveIncidents, ...hazards]}
      corridors={corridors}
      canReport={canReport}
      nowIso={new Date().toISOString()}
      trafficAware={Boolean(process.env.TOMTOM_API_KEY)}
    />
  );
}

export default async function RoutingPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!canDispatch(user.roles) && !user.roles.includes("ambulance_crew")) redirect("/hospitals");

  return (
    <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
      <Body canReport={canDispatch(user.roles) || user.roles.includes("ambulance_crew")} />
    </Suspense>
  );
}
