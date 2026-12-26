import { NextResponse } from "next/server";
import { getSchemaSyncStatus } from "@/lib/schema-status";

export const dynamic = "force-dynamic";

/**
 * GET /api/schema-status
 * Warning-only drift check: reports whether every migration in
 * prisma/migrations is applied in the database. Never errors — an
 * inconclusive check returns `synced: null` and the UI stays silent.
 */
export async function GET() {
    const status = await getSchemaSyncStatus();
    return NextResponse.json(status, {
        headers: { "Cache-Control": "no-store" },
    });
}
