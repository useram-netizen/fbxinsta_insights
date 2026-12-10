import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const password = String(body?.password || "").trim();
    const expected = process.env.UPLOAD_PASSWORD || "2026";

    if (!password || password !== expected) {
      return NextResponse.json(
        { ok: false, error: "Invalid team password." },
        { status: 401 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request." },
      { status: 400 }
    );
  }
}
