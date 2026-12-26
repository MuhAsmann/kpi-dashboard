import { readdir } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";

export interface SchemaSyncStatus {
    /** false = local migrations are not all applied; null = check failed (unknown). */
    synced: boolean | null;
    pendingMigrations: string[];
    failedMigrations: string[];
    appliedMigrations: number;
    totalMigrations: number;
    latestMigration: string | null;
    migrationsTableExists: boolean;
    checkedAt: string;
}

const CACHE_MS = 30_000;
let cache: { at: number; value: SchemaSyncStatus } | null = null;

async function listLocalMigrations(): Promise<string[]> {
    const dir = path.join(process.cwd(), "prisma", "migrations");
    const entries = await readdir(dir, { withFileTypes: true });
    return entries
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort();
}

interface MigrationRow {
    migration_name: string;
    finished: boolean;
    rolled_back: boolean;
}

/**
 * Compare the migration folders in prisma/migrations against the
 * _prisma_migrations ledger in the database. `synced` is true only when
 * every local migration is recorded as applied (and none failed).
 * Never throws — an inconclusive check reports `synced: null` so callers
 * can stay silent instead of warning on a guess. Results are cached for
 * 30s so the layout-wide warning check doesn't hit the DB on every request.
 */
export async function getSchemaSyncStatus(force = false): Promise<SchemaSyncStatus> {
    if (!force && cache && Date.now() - cache.at < CACHE_MS) {
        return cache.value;
    }

    const checkedAt = new Date().toISOString();
    try {
        const local = await listLocalMigrations();

        const regRows = await prisma.$queryRaw<Array<{ reg: string | null }>>`
            SELECT to_regclass('public._prisma_migrations')::text AS reg
        `;
        const migrationsTableExists = regRows[0]?.reg != null;

        let applied = new Set<string>();
        let failedMigrations: string[] = [];
        if (migrationsTableExists) {
            const rows = await prisma.$queryRaw<MigrationRow[]>`
                SELECT migration_name,
                       (finished_at IS NOT NULL) AS finished,
                       (rolled_back_at IS NOT NULL) AS rolled_back
                FROM "_prisma_migrations"
            `;
            applied = new Set(
                rows.filter((r) => r.finished && !r.rolled_back).map((r) => r.migration_name)
            );
            failedMigrations = rows
                .filter((r) => !r.finished && !r.rolled_back)
                .map((r) => r.migration_name);
        }

        const pendingMigrations = local.filter((name) => !applied.has(name));

        const value: SchemaSyncStatus = {
            synced: pendingMigrations.length === 0 && failedMigrations.length === 0,
            pendingMigrations,
            failedMigrations,
            appliedMigrations: applied.size,
            totalMigrations: local.length,
            latestMigration: local.length > 0 ? local[local.length - 1] : null,
            migrationsTableExists,
            checkedAt,
        };
        cache = { at: Date.now(), value };
        return value;
    } catch (error) {
        console.warn("[SchemaStatus] Migration sync check failed:", error);
        return {
            synced: null,
            pendingMigrations: [],
            failedMigrations: [],
            appliedMigrations: 0,
            totalMigrations: 0,
            latestMigration: null,
            migrationsTableExists: false,
            checkedAt,
        };
    }
}
