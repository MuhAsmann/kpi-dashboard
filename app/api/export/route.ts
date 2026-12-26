import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getBucketLookup, lookupBucket } from "@/lib/status-mapping";
import { computeStatusVisits, formatDuration, formatStatusTimeline, summarizeStatusVisits } from "@/lib/task-history";

export async function GET(request: NextRequest) {
    try {
        const searchParams = request.nextUrl.searchParams;

        const startDateStr = searchParams.get("start_date");
        const endDateStr = searchParams.get("end_date");
        const repositories = searchParams.getAll("repository");
        const project = searchParams.get("project");

        // Optional dynamic metadata columns, appended after all fixed
        // columns. Accepts repeated `metadata` params (or comma-separated
        // values); order is preserved, duplicates dropped. No param = the
        // historic fixed-column export, unchanged.
        const metadataKeys: string[] = [];
        for (const raw of searchParams.getAll("metadata")) {
            for (const key of raw.split(",").map((k) => k.trim()).filter(Boolean)) {
                if (!metadataKeys.includes(key) && metadataKeys.length < 50) {
                    metadataKeys.push(key);
                }
            }
        }

        const where: Prisma.TaskWhereInput = {};

        if (startDateStr || endDateStr) {
            where.created_at = {};
            if (startDateStr) {
                where.created_at.gte = new Date(startDateStr);
            }
            if (endDateStr) {
                where.created_at.lte = new Date(endDateStr);
            }
        }

        if (repositories.length) {
            where.repository = { in: repositories };
        }

        if (project) {
            where.project_number = parseInt(project, 10);
        }

        const [tasks, bucketLookup] = await Promise.all([
            prisma.task.findMany({
                where,
                include: {
                    assignee: true,
                    labels: true,
                    histories: { orderBy: { changed_at: "asc" } },
                },
                orderBy: { created_at: "desc" },
            }),
            getBucketLookup(),
        ]);

        // Generate CSV string
        const header = [
            "Task ID",
            "Title",
            "Assignee Name",
            "Assignee GitHub",
            "Repository",
            "Project Title",
            "Status",
            "Time in Status",
            "Timeline",
            "Story Points",
            "Type",
            "Created At",
            "Start Date",
            "End Date",
            "Closed At",
            "Labels",
            "Parent URL",
            "URL",
            ...metadataKeys
        ];

        const escapeCsv = (str: string | null | undefined) => {
            if (!str) return '""';
            const escaped = String(str).replace(/"/g, '""');
            return `"${escaped}"`;
        };

        const formatMetadataValue = (value: unknown): string => {
            if (value === null || value === undefined) return "";
            if (Array.isArray(value)) return value.map((v) => String(v)).join(", ");
            if (typeof value === "object") return JSON.stringify(value);
            return String(value);
        };

        const rows = tasks.map(t => {
            const isDone = lookupBucket(bucketLookup, t.project_number, t.status)?.is_done === true;
            const visits = computeStatusVisits(t.histories, t.closed_at, isDone);
            const timeInStatus = summarizeStatusVisits(visits)
                .map(({ status, totalMs }) => `${status}: ${formatDuration(totalMs)}`)
                .join("; ");
            const timeline = formatStatusTimeline(visits);

            return [
                escapeCsv(t.github_issue_id),
                escapeCsv(t.title),
                escapeCsv(t.assignee?.name),
                escapeCsv(t.assignee?.github_login),
                escapeCsv(t.repository),
                escapeCsv(t.project_title),
                escapeCsv(t.status),
                escapeCsv(timeInStatus),
                escapeCsv(timeline),
                escapeCsv(t.story_points?.toString()),
                escapeCsv(t.type),
                escapeCsv(t.created_at?.toISOString()),
                escapeCsv(t.start_date?.toISOString()),
                escapeCsv(t.end_date?.toISOString()),
                escapeCsv(t.closed_at?.toISOString()),
                escapeCsv(t.labels.map(l => l.name).join(", ")),
                escapeCsv(t.parent_url),
                escapeCsv(t.url),
                ...metadataKeys.map((key) => {
                    const metadata = (t.metadata && typeof t.metadata === "object" && !Array.isArray(t.metadata))
                        ? (t.metadata as Record<string, unknown>)
                        : null;
                    return escapeCsv(formatMetadataValue(metadata?.[key]));
                }),
            ];
        });

        const csvContent = [header.join(","), ...rows.map(row => row.join(","))].join("\n");

        return new NextResponse(csvContent, {
            status: 200,
            headers: {
                "Content-Type": "text/csv; charset=utf-8",
                "Content-Disposition": 'attachment; filename="tasks-export.csv"'
            }
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : "An unknown error occurred";
        console.error("[API /export] Error:", message);
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
