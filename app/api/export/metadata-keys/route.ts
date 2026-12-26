import { NextResponse } from "next/server";
import { getTaskMetadataKeys } from "@/lib/repository";

export const dynamic = "force-dynamic";

/**
 * GET /api/export/metadata-keys
 * The master registry of metadata keys discovered by syncs, used by the
 * export picker to offer dynamic trailing CSV columns. Returns an empty
 * list (rather than erroring) before the first sync — or before the
 * task_metadata_keys migration has been applied.
 */
export async function GET() {
    try {
        const keys = await getTaskMetadataKeys();
        return NextResponse.json(
            {
                keys: keys.map((k) => ({
                    key: k.key,
                    label: k.label,
                    source: k.source,
                    value_type: k.value_type,
                    seen_count: k.seen_count,
                    last_seen_at: k.last_seen_at.toISOString(),
                })),
            },
            { headers: { "Cache-Control": "no-store" } }
        );
    } catch (error) {
        console.warn("[API /export/metadata-keys] Unavailable, returning empty list:", error);
        return NextResponse.json(
            { keys: [] },
            { headers: { "Cache-Control": "no-store" } }
        );
    }
}
