import { Suspense } from "react";

import { notFound, redirect } from "next/navigation";
import { getSessionUser, canDispatch, canManageHospital } from "@/lib/auth";
import {
  getCaseDetail, getCaseRequirements, getCaseTimeline, getCaseRoutes,
  getCasePreAlerts, getCaseAssignments, getAvailableAmbulances,
} from "@/lib/data/case";
import { matchHospitals } from "@/lib/matching";
import { CaseWorkspace } from "@/components/emergency/case-workspace";
import { Skeleton } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";


// Authenticated, per-request screen: blocking is correct here.
export const instant = false;

export const metadata = { title: "Emergency case" };

async function CaseBody({ caseId }: { caseId: string }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const detail = await getCaseDetail(caseId);
  if (!detail) notFound();

  const [requirements, timeline, routes, preAlerts, assignments, ambulances] = await Promise.all([
    getCaseRequirements(caseId),
    getCaseTimeline(caseId),
    getCaseRoutes(caseId),
    getCasePreAlerts(caseId),
    getCaseAssignments(caseId),
    getAvailableAmbulances(),
  ]);

  // Matching runs live for open cases; closed cases show their recorded decisions.
  const isOpen = !["CLOSED", "CANCELLED"].includes(detail.status);
  let match = null;
  if (isOpen) {
    try {
      match = await matchHospitals(caseId, { radiusM: 12000, limit: 10, withGeometry: true });
    } catch {
      match = null;
    }
  }

  // Hospital name for the pre-alert panel
  let hospitalName: string | null = null;
  if (detail.destinationHospitalId) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("hospitals")
      .select("name")
      .eq("id", detail.destinationHospitalId)
      .maybeSingle();
    hospitalName = data?.name ?? null;
  }

  return (
    <CaseWorkspace
      detail={detail}
      requirements={requirements}
      timeline={timeline as never}
      routes={routes}
      preAlerts={preAlerts as never}
      hospitalAssignments={assignments.hospitalAssignments as never}
      ambulanceAssignments={assignments.ambulanceAssignments as never}
      handoff={assignments.handoff as never}
      ambulances={ambulances}
      canDispatch={canDispatch(user.roles)}
      canHospital={canManageHospital(user.roles)}
      hospitalName={hospitalName}
      match={match}
    />
  );
}

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
      <CaseBody caseId={id} />
    </Suspense>
  );
}
