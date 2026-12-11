import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser, canDispatch, canManageHospital } from "@/lib/auth";
import { getPreAlerts } from "@/lib/data/fleet";
import { PreAlertInbox } from "@/components/prealerts/prealert-inbox";
import { Skeleton } from "@/components/ui";


// Authenticated, per-request screen: blocking is correct here.
export const instant = false;

export const metadata = { title: "Pre-alerts" };


async function Body({ hospitalIds, all, canRespond }: { hospitalIds: string[]; all: boolean; canRespond: boolean }) {
  const rows = await getPreAlerts({ hospitalIds, all });
  return <PreAlertInbox rows={rows} canRespond={canRespond} nowIso={new Date().toISOString()} />;
}

export default async function PreAlertsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!canDispatch(user.roles) && !canManageHospital(user.roles)) redirect("/crew");

  const all = canDispatch(user.roles);
  const canRespond = canManageHospital(user.roles) && !all ? true : canManageHospital(user.roles);

  return (
    <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
      <Body hospitalIds={user.hospitalIds} all={all} canRespond={canRespond} />
    </Suspense>
  );
}
