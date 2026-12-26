"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { SchemaSyncStatus } from "@/lib/schema-status";

/**
 * Warning-only modal: pops up if (and only if) the database is behind the
 * latest Prisma migration. Dismissing it (button, X, or Esc) hides it for
 * the rest of the browser session — it reappears next session, or sooner
 * if the set of pending/failed migrations changes. The app is never
 * blocked; this only nudges towards running the pending migrations.
 */
export default function SchemaSyncWarningModal() {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [status, setStatus] = useState<SchemaSyncStatus | null>(null);
    const [open, setOpen] = useState(false);

    const dismissKey = status
        ? `schema-sync-dismissed:${[...status.pendingMigrations, ...status.failedMigrations].sort().join("|")}`
        : null;

    useEffect(() => {
        let cancelled = false;
        fetch("/api/schema-status", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .then((data: SchemaSyncStatus | null) => {
                if (cancelled || !data || data.synced !== false) return;
                const key = `schema-sync-dismissed:${[...data.pendingMigrations, ...data.failedMigrations].sort().join("|")}`;
                try {
                    if (window.sessionStorage.getItem(key)) return;
                } catch {
                    // sessionStorage unavailable — show the warning anyway.
                }
                setStatus(data);
                setOpen(true);
            })
            .catch(() => {
                // Silent: a failed check must never nag or break the page.
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (open && !dialog.open) {
            dialog.showModal();
        } else if (!open && dialog.open) {
            dialog.close();
        }
    }, [open]);

    const handleDismiss = () => {
        if (dismissKey) {
            try {
                window.sessionStorage.setItem(dismissKey, "1");
            } catch {
                // Best effort only.
            }
        }
        setOpen(false);
    };

    if (!status) return null;

    const pendingCount = status.pendingMigrations.length;
    const failedCount = status.failedMigrations.length;

    return (
        <dialog
            ref={dialogRef}
            onClose={handleDismiss}
            style={{
                margin: "auto",
                border: "2px solid var(--card-border)",
                boxShadow: "6px 6px 0 var(--card-border)",
                padding: 0,
                width: "min(560px, 92vw)",
                maxHeight: "80vh",
                background: "var(--card)",
                color: "var(--text-primary)",
            }}
        >
            <div
                className="flex items-center justify-between gap-3"
                style={{ padding: "16px 20px", borderBottom: "2px solid var(--card-border)" }}
            >
                <div className="flex items-center gap-2.5">
                    <AlertTriangle size={18} style={{ color: "var(--warning)" }} />
                    <h2 style={{ fontFamily: "var(--font-mono), monospace", fontSize: "17px", margin: 0 }}>
                        Database schema is out of sync
                    </h2>
                </div>
                <button
                    onClick={handleDismiss}
                    className="neo-btn neo-btn-sm shrink-0"
                    style={{ padding: "6px", background: "var(--card)" }}
                    aria-label="Dismiss"
                >
                    <X size={14} />
                </button>
            </div>

            <div style={{ padding: "16px 20px", overflowY: "auto", maxHeight: "calc(80vh - 130px)", fontSize: "13px", lineHeight: 1.6 }}>
                <p style={{ margin: "0 0 10px" }}>
                    {pendingCount > 0 && (
                        <>
                            {pendingCount} migration{pendingCount > 1 ? "s" : ""} in the codebase{" "}
                            {pendingCount > 1 ? "have" : "has"} not been applied to this database
                            {status.totalMigrations > 0 && (
                                <> ({status.appliedMigrations} of {status.totalMigrations} applied)</>
                            )}
                            .
                        </>
                    )}
                    {failedCount > 0 && (
                        <>
                            {" "}{failedCount} migration{failedCount > 1 ? "s" : ""} previously failed
                            and {failedCount > 1 ? "need" : "needs"} attention.
                        </>
                    )}
                    {!status.migrationsTableExists && pendingCount > 0 && (
                        <> This database has no Prisma migration history yet.</>
                    )}
                </p>

                {(pendingCount > 0 || failedCount > 0) && (
                    <div
                        style={{
                            fontFamily: "var(--font-mono), monospace",
                            fontSize: "11.5px",
                            background: "var(--background)",
                            border: "1.5px solid var(--card-border)",
                            padding: "10px 12px",
                            marginBottom: "12px",
                            maxHeight: "140px",
                            overflowY: "auto",
                        }}
                    >
                        {status.failedMigrations.map((name) => (
                            <div key={name} style={{ color: "var(--warning)" }}>
                                ✖ {name} (failed)
                            </div>
                        ))}
                        {status.pendingMigrations.map((name) => (
                            <div key={name}>… {name}</div>
                        ))}
                    </div>
                )}

                <p style={{ margin: "0 0 10px" }}>
                    Run the pending migrations, then restart the app:
                </p>
                <pre
                    style={{
                        fontFamily: "var(--font-mono), monospace",
                        fontSize: "12px",
                        background: "var(--background)",
                        border: "1.5px dashed var(--dashed)",
                        padding: "10px 12px",
                        margin: "0 0 12px",
                        overflowX: "auto",
                    }}
                >
                    {`# production\nnpx prisma migrate deploy\n\n# local development\nnpx prisma migrate dev`}
                </pre>
                <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "12px" }}>
                    This is only a warning — the dashboard keeps working, but data for
                    not-yet-migrated columns may be missing until you run them.
                </p>
            </div>

            <div
                className="flex justify-end gap-2"
                style={{ padding: "14px 20px", borderTop: "2px solid var(--card-border)" }}
            >
                <button
                    onClick={handleDismiss}
                    className="neo-btn neo-btn-sm"
                    style={{ fontSize: "12.5px", padding: "9px 14px", background: "var(--accent)" }}
                >
                    Got it
                </button>
            </div>
        </dialog>
    );
}
