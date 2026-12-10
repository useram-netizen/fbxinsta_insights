import { NextRequest, NextResponse } from "next/server";
import { fetchInstagramStatistics } from "@/lib/ghl";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const daysParam = Number(searchParams.get("days") || "30");
    const startParam = searchParams.get("startDate");
    const endParam = searchParams.get("endDate");
    const locationId = searchParams.get("locationId");
    const profileId = searchParams.get("profileId");

    let endDate = endParam ? new Date(`${endParam}T23:59:59.999Z`) : new Date();
    let startDate: Date;

    if (startParam) {
      startDate = new Date(`${startParam}T00:00:00.000Z`);
    } else {
      const safeDays = Number.isFinite(daysParam) && daysParam > 0 && daysParam <= 365 ? daysParam : 30;
      startDate = new Date(endDate.getTime() - safeDays * 24 * 60 * 60 * 1000);
    }

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || startDate > endDate) {
      return NextResponse.json(
        { ok: false, error: "Invalid startDate or endDate." },
        { status: 400 }
      );
    }

    const data = await fetchInstagramStatistics({
      startDate,
      endDate,
      locationId,
      profileId,
    });

    return NextResponse.json(
      {
        ok: true,
        ...data,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to fetch Instagram statistics.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
