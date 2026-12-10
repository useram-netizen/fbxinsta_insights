import { Suspense } from "react";
import DashboardShell from "@/components/DashboardShell";

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#050507] p-6 text-sm text-neutral-400">
          Loading Social Insights...
        </div>
      }
    >
      <DashboardShell />
    </Suspense>
  );
}
