import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser, canDispatch } from "@/lib/auth";
import { getFleet } from "@/lib/data/fleet";
import { FleetBoard } from "@/components/ambulances/fleet-board";
import { Skeleton } from "@/components/ui";


// Authenticated, per-request screen: blocking is correct here.
export const instant = false;

export const metadata = { title: "Fleet & dispatch" };


async function Body() {
  const fleet = await getFleet();
  return <FleetBoard fleet={fleet} nowIso={new Date().toISOString()} />;
}

export default async function AmbulancesPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!canDispatch(user.roles) && !user.roles.includes("ambulance_crew")) redirect("/hospitals");

  return (
    <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
      <Body />
    </Suspense>
  );
}
