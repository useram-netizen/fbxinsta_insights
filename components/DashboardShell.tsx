"use client";

import Link from "next/link";
import { useState } from "react";
import InstagramDashboard from "@/components/InstagramDashboard";
import FacebookDashboard from "@/components/FacebookDashboard";
import YouTubeDashboard from "@/components/YouTubeDashboard";
import LinkedInDashboard from "@/components/LinkedInDashboard";

type Platform = "instagram" | "facebook" | "youtube" | "linkedin";

const PLATFORMS: {
  id: Platform;
  label: string;
  sub: string;
  icon: string;
  activeBorder: string;
  activeGlow: string;
  activeBg: string;
}[] = [
  {
    id: "instagram",
    label: "Instagram",
    sub: "GHL Live",
    icon: "/icons/instagram-3d.jpg",
    activeBorder: "border-pink-500/50",
    activeGlow: "shadow-[0_0_24px_rgba(221,42,123,0.28)]",
    activeBg: "bg-gradient-to-br from-[#F58529]/15 via-[#DD2A7B]/15 to-[#8134AF]/15",
  },
  {
    id: "facebook",
    label: "Facebook",
    sub: "Supabase",
    icon: "/icons/facebook-3d.jpg",
    activeBorder: "border-sky-500/50",
    activeGlow: "shadow-[0_0_24px_rgba(24,119,242,0.28)]",
    activeBg: "bg-gradient-to-br from-[#1877F2]/20 to-[#00A3FF]/10",
  },
  {
    id: "youtube",
    label: "YouTube",
    sub: "GHL Live",
    icon: "/icons/youtube-3d.jpg",
    activeBorder: "border-red-500/50",
    activeGlow: "shadow-[0_0_24px_rgba(255,0,0,0.28)]",
    activeBg: "bg-gradient-to-br from-[#FF0000]/20 to-[#FF4E45]/10",
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    sub: "Supabase",
    icon: "/icons/linkedin-3d.jpg",
    activeBorder: "border-sky-400/50",
    activeGlow: "shadow-[0_0_24px_rgba(10,102,194,0.34)]",
    activeBg: "bg-gradient-to-br from-[#0A66C2]/25 to-[#38BDF8]/10",
  },
];

export default function DashboardShell() {
  const [platform, setPlatform] = useState<Platform>("instagram");

  return (
    <div
      className="min-h-screen bg-[#050507] text-neutral-100 antialiased"
      style={{
        cursor: `url('/cursors/${platform}-cursor.png') 12 12, auto`,
      }}
    >
      {/* Dedicated Top Platform Dock */}
      <div className="relative z-10 mx-auto max-w-6xl px-4 pt-4 sm:px-6 sm:pt-6">
        <nav className="flex flex-col gap-2.5 rounded-2xl border border-white/[0.08] bg-[#101014]/90 p-2.5 backdrop-blur-xl sm:flex-row sm:items-stretch">
          <div className="grid flex-1 grid-cols-2 gap-2 rounded-xl bg-black/50 p-1 sm:grid-cols-4">
            {PLATFORMS.map((p) => {
              const isActive = platform === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlatform(p.id)}
                  className={`group flex w-full cursor-pointer items-center justify-center gap-3 rounded-xl border px-3 py-2 text-left transition-all duration-200 ${
                    isActive
                      ? `${p.activeBorder} ${p.activeGlow} ${p.activeBg} text-white`
                      : "border-transparent bg-transparent text-neutral-400 opacity-75 hover:bg-white/[0.04] hover:text-white hover:opacity-100"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.icon}
                    alt={p.label}
                    className={`h-8 w-8 shrink-0 rounded-lg object-cover transition-transform duration-200 sm:h-9 sm:w-9 ${
                      isActive
                        ? "scale-105 ring-1 ring-white/20"
                        : "group-hover:scale-105"
                    }`}
                  />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-xs font-semibold tracking-tight sm:text-sm">
                      {p.label}
                    </div>
                    <div className="truncate text-[10px] text-neutral-400">
                      {p.sub}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <Link
            href="/upload"
            className="flex shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#18181F] px-4 py-2.5 text-xs font-medium text-neutral-200 transition hover:bg-white/10"
          >
            Upload Data
          </Link>
        </nav>
      </div>

      {platform === "facebook" ? (
        <FacebookDashboard />
      ) : platform === "youtube" ? (
        <YouTubeDashboard />
      ) : platform === "linkedin" ? (
        <LinkedInDashboard />
      ) : (
        <InstagramDashboard />
      )}
    </div>
  );
}
