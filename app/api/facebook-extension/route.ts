import { NextRequest, NextResponse } from "next/server";
import { getSupabaseDb, slugifyAccountId } from "@/lib/supabase-db";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-upload-password",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const password = String(
      request.headers.get("x-upload-password") || body?.password || ""
    ).trim();
    const expectedPassword = process.env.UPLOAD_PASSWORD || "2026";

    if (!password || password !== expectedPassword) {
      return NextResponse.json(
        { ok: false, error: "Invalid sync password." },
        { status: 401, headers: CORS_HEADERS }
      );
    }

    const session = body?.session || body;
    const views = session?.views || null;
    const engagement = session?.engagement || null;
    const audience = session?.audience || null;

    if (!views && !engagement && !audience) {
      return NextResponse.json(
        {
          ok: false,
          error: "No extension data provided. Capture Views, Engagement, or Audience first.",
        },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const accountName =
      String(body?.accountName || "").trim() ||
      session?.home?.profileName ||
      "Aaron Velky";
    const accountId = slugifyAccountId(accountName);
    const supabase = getSupabaseDb();

    const { error: accErr } = await supabase.from("accounts").upsert(
      {
        id: accountId,
        name: accountName,
        ghl_location_id: process.env.GHL_LOCATION_ID || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (accErr) {
      throw new Error(`Supabase accounts error: ${accErr.message}`);
    }

    // Merge with existing snapshot so partial syncs (e.g. only Audience) don't wipe Views/Engagement
    const { data: existing } = await supabase
      .from("fb_extension_snapshots")
      .select("views_data, engagement_data, audience_data")
      .eq("account_id", accountId)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    const { error: snapErr } = await supabase
      .from("fb_extension_snapshots")
      .upsert(
        {
          account_id: accountId,
          captured_at: nowIso,
          views_data: views ?? existing?.views_data ?? null,
          engagement_data: engagement ?? existing?.engagement_data ?? null,
          audience_data: audience ?? existing?.audience_data ?? null,
          updated_at: nowIso,
        },
        { onConflict: "account_id" }
      );

    if (snapErr) {
      throw new Error(`Supabase snapshot error: ${snapErr.message}`);
    }

    const syncedSections = [
      views ? "views" : null,
      engagement ? "engagement" : null,
      audience ? "audience" : null,
    ].filter(Boolean);

    return NextResponse.json(
      {
        ok: true,
        accountId,
        accountName,
        syncedSections,
        capturedAt: nowIso,
      },
      { headers: CORS_HEADERS }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to sync extension data.";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
