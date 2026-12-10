"use client";

import Link from "next/link";
import { useState } from "react";
import InstagramDashboard from "@/components/InstagramDashboard";
import FacebookDashboard from "@/components/FacebookDashboard";
import YouTubeDashboard from "@/components/YouTubeDashboard";

type Platform = "instagram" | "facebook" | "youtube";

export default function DashboardShell() {
  const [platform, setPlatform] = useState<Platform>("instagram");

  const switcher = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-xl border border-white/[0.1] bg-black/90 p-1">
        <button
          type="button"
          onClick={() => setPlatform("instagram")}
          className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
            platform === "instagram"
              ? "bg-gradient-to-r from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white shadow-sm"
              : "text-neutral-400 hover:text-white"
          }`}
        >
          Instagram
        </button>
        <button
          type="button"
          onClick={() => setPlatform("facebook")}
          className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
            platform === "facebook"
              ? "bg-gradient-to-r from-[#1877F2] to-[#00A3FF] text-white shadow-sm"
              : "text-neutral-400 hover:text-white"
          }`}
        >
          Facebook
        </button>
        <button
          type="button"
          onClick={() => setPlatform("youtube")}
          className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
            platform === "youtube"
              ? "bg-gradient-to-r from-[#FF0000] to-[#FF4E45] text-white shadow-sm"
              : "text-neutral-400 hover:text-white"
          }`}
        >
          YouTube
        </button>
      </div>

      <Link
        href="/upload"
        className="rounded-xl border border-white/10 bg-[#18181F] px-3 py-1.5 text-xs font-medium text-neutral-200 transition hover:bg-white/10"
      >
        Upload Data
      </Link>
    </div>
  );

  if (platform === "facebook") {
    return <FacebookDashboard platformSwitcher={switcher} />;
  }

  if (platform === "youtube") {
    return <YouTubeDashboard platformSwitcher={switcher} />;
  }

  return <InstagramDashboard platformSwitcher={switcher} />;
}
