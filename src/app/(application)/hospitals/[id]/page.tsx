import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSessionUser, isStaff } from "@/lib/auth";
import { getHospitalProfile } from "@/lib/data/hospitals";
import { HospitalProfileView } from "@/components/hospitals/hospital-profile";
import { Skeleton } from "@/components/ui";


// Authenticated, per-request screen: blocking is correct here.
export const instant = false;

export const metadata = { title: "Hospital profile" };


async function Body({ id }: { id: string }) {
  const profile = await getHospitalProfile(id);
  if (!profile) notFound();
  return <HospitalProfileView profile={profile} />;
}

export default async function HospitalPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!isStaff(user.roles)) redirect("/track");
  const { id } = await params;
  return (
    <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
      <Body id={id} />
    </Suspense>
  );
}
