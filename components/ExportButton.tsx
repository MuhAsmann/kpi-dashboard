"use client";

import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import { DashboardFilters } from "@/types/dashboard";

interface ExportButtonProps {
    filters: DashboardFilters;
}

interface MetadataKeyOption {
    key: string;
    label: string | null;
    source: string;
    value_type: string | null;
    seen_count: number;
}

export default function ExportButton({ filters }: ExportButtonProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [open, setOpen] = useState(false);
    const [keys, setKeys] = useState<MetadataKeyOption[]>([]);
    const [loadingKeys, setLoadingKeys] = useState(false);
    const [selected, setSelected] = useState<string[]>([]);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (open && !dialog.open) {
            dialog.showModal();
        } else if (!open && dialog.open) {
            dialog.close();
        }
    }, [open]);

    const handleOpen = () => {
        setLoadingKeys(true);
        setError(null);
        setOpen(true);
    };

    useEffect(() => {
        if (!open) return;
        fetch("/api/export/metadata-keys", { cache: "no-store" })
            .then((r) => r.json())
            .then((data) => setKeys(Array.isArray(data.keys) ? data.keys : []))
            .catch(() => setKeys([]))
            .finally(() => setLoadingKeys(false));
    }, [open]);

    const toggleKey = (key: string) => {
        setSelected((prev) =>
            prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
        );
    };

    const handleExport = async () => {
        setExporting(true);
        setError(null);
        try {
            const params = new URLSearchParams();
            if (filters.startDate) params.set("start_date", filters.startDate);
            if (filters.endDate) params.set("end_date", filters.endDate);
            filters.repository.forEach((repository) => params.append("repository", repository));
            if (filters.project !== "") params.set("project", String(filters.project));
            // Chosen metadata keys become trailing columns, after the fixed ones.
            selected.forEach((key) => params.append("metadata", key));

            const downloadUrl = `/api/export?${params.toString()}`;
            const timestamp = new Date()
                .toLocaleString("sv-SE", { hour12: false })
                .replace(" ", "_")
                .replace(/:/g, "-");

            // task-exports-{start_date}-{end_date}_{timestamp_local}
            const safe = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "");
            const range = `${safe(filters.startDate || "all")}-${safe(filters.endDate || "all")}`;

            const response = await fetch(downloadUrl);
            if (!response.ok) {
                throw new Error("Failed to export tasks");
            }

            const blobUrl = URL.createObjectURL(await response.blob());
            const a = document.createElement("a");
            a.href = blobUrl;
            a.download = `task-exports-${range}_${timestamp}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(blobUrl);
            setOpen(false);
        } catch {
            setError("Failed to export tasks. Please try again.");
        } finally {
            setExporting(false);
        }
    };

    return (
        <>
            <button
                onClick={handleOpen}
                className="neo-btn flex items-center gap-2"
                style={{
                    fontSize: "13px",
                    padding: "11px 16px",
                    background: "var(--card)",
                    color: "var(--text-primary)",
                }}
                title="Export data to CSV"
            >
                <Download size={14} />
                <span className="hidden sm:inline">Export CSV</span>
            </button>

            <dialog
                ref={dialogRef}
                onClose={() => setOpen(false)}
                style={{
                    margin: "auto",
                    border: "2px solid var(--card-border)",
                    boxShadow: "6px 6px 0 var(--card-border)",
                    padding: 0,
                    width: "min(480px, 92vw)",
                    maxHeight: "80vh",
                    background: "var(--card)",
                    color: "var(--text-primary)",
                }}
            >
                <div
                    className="flex items-center justify-between gap-3"
                    style={{ padding: "16px 20px", borderBottom: "2px solid var(--card-border)" }}
                >
                    <div>
                        <h2 style={{ fontFamily: "var(--font-mono), monospace", fontSize: "17px", margin: 0 }}>
                            Export CSV
                        </h2>
                        <p style={{ fontSize: "12px", color: "var(--text-muted)", margin: "4px 0 0" }}>
                            Fixed columns (including parent ticket) are always included.
                            Pick extra ticket metadata to append as columns at the end.
                        </p>
                    </div>
                    <button
                        onClick={() => setOpen(false)}
                        className="neo-btn neo-btn-sm shrink-0"
                        style={{ padding: "6px", background: "var(--card)" }}
                        aria-label="Close"
                    >
                        <X size={14} />
                    </button>
                </div>

                <div style={{ padding: "16px 20px", overflowY: "auto", maxHeight: "calc(80vh - 190px)" }}>
                    {error && (
                        <p style={{ fontSize: "12.5px", color: "var(--warning)", margin: "0 0 10px" }}>{error}</p>
                    )}
                    {loadingKeys ? (
                        <p style={{ color: "var(--text-muted)", fontSize: "13px" }}>Loading metadata keys…</p>
                    ) : keys.length === 0 ? (
                        <p style={{ color: "var(--text-muted)", fontSize: "13px", lineHeight: 1.6 }}>
                            No metadata keys yet — run a sync first and every field it
                            discovers becomes selectable here. The fixed columns still export as usual.
                        </p>
                    ) : (
                        <>
                            <div className="flex gap-2 mb-3">
                                <button
                                    onClick={() => setSelected(keys.map((k) => k.key))}
                                    className="neo-btn neo-btn-sm"
                                    style={{ fontSize: "11.5px", padding: "5px 10px", background: "var(--card-alt)" }}
                                >
                                    Select all
                                </button>
                                <button
                                    onClick={() => setSelected([])}
                                    className="neo-btn neo-btn-sm"
                                    style={{ fontSize: "11.5px", padding: "5px 10px", background: "var(--card-alt)" }}
                                >
                                    Clear
                                </button>
                                <span style={{ fontSize: "11.5px", color: "var(--text-muted)", alignSelf: "center" }}>
                                    {selected.length} selected
                                </span>
                            </div>
                            <div className="flex flex-col gap-1">
                                {keys.map((k) => (
                                    <label
                                        key={k.key}
                                        className="flex items-center gap-2.5 cursor-pointer"
                                        style={{ fontSize: "13px", padding: "5px 4px" }}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={selected.includes(k.key)}
                                            onChange={() => toggleKey(k.key)}
                                        />
                                        <span className="flex-1">{k.label || k.key}</span>
                                        <span
                                            style={{
                                                fontFamily: "var(--font-mono), monospace",
                                                fontSize: "10.5px",
                                                color: "var(--text-muted)",
                                            }}
                                        >
                                            {k.source === "issue" ? "ticket" : "field"}
                                            {k.value_type ? ` · ${k.value_type}` : ""} · seen {k.seen_count}
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </>
                    )}
                </div>

                <div
                    className="flex justify-end gap-2"
                    style={{ padding: "14px 20px", borderTop: "2px solid var(--card-border)" }}
                >
                    <button
                        onClick={() => setOpen(false)}
                        className="neo-btn neo-btn-sm"
                        style={{ fontSize: "12.5px", padding: "9px 14px", background: "var(--card)" }}
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleExport}
                        disabled={exporting || loadingKeys}
                        className="neo-btn neo-btn-sm flex items-center gap-2"
                        style={{ fontSize: "12.5px", padding: "9px 14px", background: "var(--accent)" }}
                    >
                        <Download size={13} />
                        {exporting ? "Exporting…" : selected.length > 0 ? `Export CSV (+${selected.length} metadata)` : "Export CSV"}
                    </button>
                </div>
            </dialog>
        </>
    );
}
