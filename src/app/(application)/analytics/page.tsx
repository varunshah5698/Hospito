import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser, canDispatch, canManageHospital } from "@/lib/auth";
import { getAnalytics } from "@/lib/data/analytics";
import { getWards } from "@/lib/data/cases";
import { createClient } from "@/lib/supabase/server";
import { AnalyticsWorkspace } from "@/components/analytics/analytics-workspace";
import { Skeleton } from "@/components/ui";


// Authenticated, per-request screen: blocking is correct here.
export const instant = false;

export const metadata = { title: "Analytics" };


type Search = Promise<Record<string, string | string[] | undefined>>;

async function Body({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const now = new Date();
  const defaultFrom = new Date(now.getTime() - 30 * 24 * 3600 * 1000);

  const filters = {
    from: pick("from") || defaultFrom.toISOString(),
    to: pick("to") || now.toISOString(),
    category: pick("category") || "all",
    ward: pick("ward") || "all",
    hospitalId: pick("hospital") || "all",
    status: pick("status") || "all",
  };

  const supabase = await createClient();
  const [{ data: hospitals }, wards, data] = await Promise.all([
    supabase.from("hospitals").select("id, name").eq("is_active", true).order("name"),
    getWards(),
    getAnalytics(filters),
  ]);

  return <AnalyticsWorkspace data={data} wards={wards} hospitals={hospitals ?? []} />;
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Search }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!canDispatch(user.roles) && !canManageHospital(user.roles)) redirect("/crew");

  return (
    <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
