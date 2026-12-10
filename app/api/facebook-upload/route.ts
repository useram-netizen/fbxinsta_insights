import { NextRequest, NextResponse } from "next/server";
import { parseCsv, parseUsDateToIso, toNum } from "@/lib/facebook-csv";
import { getSupabaseDb, slugifyAccountId } from "@/lib/supabase-db";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const password = String(formData.get("password") || "").trim();
    const expectedPassword = process.env.UPLOAD_PASSWORD || "2026";

    if (!password || password !== expectedPassword) {
      return NextResponse.json(
        { ok: false, error: "Invalid upload password." },
        { status: 401 }
      );
    }

    const profileFile = formData.get("profileCsv") as File | null;
    const contentFile = formData.get("contentCsv") as File | null;
    const locationId = String(formData.get("locationId") || process.env.GHL_LOCATION_ID || "").trim() || null;

    if (!profileFile && !contentFile) {
      return NextResponse.json(
        { ok: false, error: "Please select at least one CSV file (Profile CSV or Content CSV)." },
        { status: 400 }
      );
    }

    const profileRecords = profileFile ? parseCsv(await profileFile.text()) : [];
    const contentRecords = contentFile ? parseCsv(await contentFile.text()) : [];

    // Validate expected columns
    if (profileFile && profileRecords.length > 0 && !("Date" in profileRecords[0] && "Views" in profileRecords[0])) {
      return NextResponse.json(
        { ok: false, error: "Profile CSV is missing required 'Date' or 'Views' columns." },
        { status: 400 }
      );
    }
    if (contentFile && contentRecords.length > 0 && !("Post ID" in contentRecords[0] && "Post type" in contentRecords[0])) {
      return NextResponse.json(
        { ok: false, error: "Content CSV is missing required 'Post ID' or 'Post type' columns." },
        { status: 400 }
      );
    }

    const detectedName =
      String(formData.get("accountName") || "").trim() ||
      profileRecords[0]?.["Page name"] ||
      contentRecords[0]?.["Page name"] ||
      "Aaron Velky";

    const accountId = slugifyAccountId(detectedName);
    const supabase = getSupabaseDb();

    // Upsert account record
    const accountPayload: Record<string, unknown> = {
      id: accountId,
      name: detectedName,
      updated_at: new Date().toISOString(),
    };
    if (locationId) accountPayload.ghl_location_id = locationId;
    if (profileRecords[0]?.["Page ID"]) accountPayload.fb_profile_page_id = profileRecords[0]["Page ID"];
    if (contentRecords[0]?.["Page ID"]) accountPayload.fb_content_page_id = contentRecords[0]["Page ID"];

    const { error: accErr } = await supabase
      .from("accounts")
      .upsert(accountPayload, { onConflict: "id" });

    if (accErr) {
      throw new Error(`Supabase accounts error: ${accErr.message}`);
    }

    let dailyRowsSaved = 0;
    if (profileRecords.length > 0) {
      const dailyRows = profileRecords
        .map((r) => {
          const iso = parseUsDateToIso(r["Date"] || "");
          if (!iso) return null;
          return {
            account_id: accountId,
            date: iso,
            page_id: r["Page ID"] || null,
            page_name: r["Page name"] || detectedName,
            data_comment: r["Data comment"] || null,
            views: Math.round(toNum(r["Views"])),
            viewers: Math.round(toNum(r["Viewers"])),
            impressions: Math.round(toNum(r["Impressions"])),
            interactions: Math.round(toNum(r["Interactions"])),
            reactions: Math.round(toNum(r["Reactions"])),
            comments_and_replies: Math.round(toNum(r["Comments and replies"])),
            shares: Math.round(toNum(r["Shares"])),
            net_follows: Math.round(toNum(r["Net follows"])),
            approximate_earnings_usd: toNum(r["Approximate earnings (USD)"]),
            content_monetization_usd: toNum(r["Content monetization (USD)"]),
            updated_at: new Date().toISOString(),
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      // Replace current window for this account so old stale rows don't linger
      const { error: delDailyErr } = await supabase
        .from("fb_daily_metrics")
        .delete()
        .eq("account_id", accountId);
      if (delDailyErr) {
        throw new Error(`Supabase clear daily metrics error: ${delDailyErr.message}`);
      }

      const { error: insDailyErr } = await supabase
        .from("fb_daily_metrics")
        .upsert(dailyRows, { onConflict: "account_id,date" });
      if (insDailyErr) {
        throw new Error(`Supabase insert daily metrics error: ${insDailyErr.message}`);
      }
      dailyRowsSaved = dailyRows.length;
    }

    let postsSaved = 0;
    if (contentRecords.length > 0) {
      const postRows = contentRecords
        .filter((r) => Boolean(r["Post ID"]))
        .map((r) => ({
          account_id: accountId,
          post_id: r["Post ID"],
          page_id: r["Page ID"] || null,
          page_name: r["Page name"] || detectedName,
          title: r["Title"] || "(Untitled post)",
          duration_sec: toNum(r["Duration (sec)"]),
          publish_time: r["Publish time"] || null,
          publish_date: parseUsDateToIso(r["Publish time"] || "") || null,
          permalink: r["Permalink"] || null,
          post_type: r["Post type"] || "Other",
          data_comment: r["Data comment"] || null,
          date_label: r["Date"] || "Lifetime",
          distribution: r["Distribution"] || null,
          views: Math.round(toNum(r["Views"])),
          viewers: Math.round(toNum(r["Viewers"])),
          impressions: Math.round(toNum(r["Impressions"])),
          interactions: Math.round(toNum(r["Interactions"])),
          reactions: Math.round(toNum(r["Reactions"])),
          comments: Math.round(toNum(r["Comments"])),
          shares: Math.round(toNum(r["Shares"])),
          saves: Math.round(toNum(r["Saves"])),
          approximate_earnings_usd: toNum(r["Approximate earnings (USD)"]),
          content_monetization_usd: toNum(r["Content monetization (USD)"]),
          average_seconds_viewed: toNum(r["Average Seconds viewed"]),
          seconds_viewed: toNum(r["Seconds viewed"]),
          updated_at: new Date().toISOString(),
        }));

      const { error: delPostErr } = await supabase
        .from("fb_posts")
        .delete()
        .eq("account_id", accountId);
      if (delPostErr) {
        throw new Error(`Supabase clear posts error: ${delPostErr.message}`);
      }

      const { error: insPostErr } = await supabase
        .from("fb_posts")
        .upsert(postRows, { onConflict: "account_id,post_id" });
      if (insPostErr) {
        throw new Error(`Supabase insert posts error: ${insPostErr.message}`);
      }
      postsSaved = postRows.length;
    }

    return NextResponse.json({
      ok: true,
      accountId,
      accountName: detectedName,
      dailyRowsSaved,
      postsSaved,
      syncedAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "CSV upload failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
