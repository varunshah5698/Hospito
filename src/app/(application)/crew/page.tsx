import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getCrewAssignment } from "@/lib/data/cases";
import { CrewConsole } from "@/components/crew/crew-console";
import { Skeleton } from "@/components/ui";


// Authenticated, per-request screen: blocking is correct here.
export const instant = false;

export const metadata = { title: "My assignment" };


async function Body({ ambulanceIds }: { ambulanceIds: string[] }) {
  const data = await getCrewAssignment(ambulanceIds);
  return <CrewConsole data={data as never} online />;
}

export default async function CrewPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!user.roles.includes("ambulance_crew") && !user.roles.includes("super_admin")) redirect("/dashboard");

  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[500px] w-full max-w-md" />}>
      <Body ambulanceIds={user.ambulanceIds} />
    </Suspense>
  );
}
