import { NextRequest, NextResponse } from "next/server";
import { fetchPlatformStatistics } from "@/lib/ghl";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const daysParam = Number(searchParams.get("days") || "30");
    const locationId = searchParams.get("locationId");
    const profileId = searchParams.get("profileId");

    const endDate = new Date();
    const safeDays =
      Number.isFinite(daysParam) && daysParam > 0 && daysParam <= 365
        ? daysParam
        : 30;
    const startDate = new Date(
      endDate.getTime() - safeDays * 24 * 60 * 60 * 1000
    );

    const data = await fetchPlatformStatistics({
      platform: "youtube",
      startDate,
      endDate,
      locationId,
      profileId,
    });

    return NextResponse.json(
      { ok: true, ...data },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to fetch YouTube statistics.";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
