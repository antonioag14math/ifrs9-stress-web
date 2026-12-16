"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { exportReportViaApi, triggerBrowserDownload } from "@/lib/apiClient";
import { cn, formatEurCompact, formatPct } from "@/lib/format";
import type { AuditRunSummary, StressSimulationBundle } from "@/lib/types";

interface AuditTrailPanelProps {
  bundle: StressSimulationBundle;
  nLoans: number;
  seed: number;
  apiHealthy: boolean;
  runs: AuditRunSummary[];
  onLogRun: () => Promise<void>;
  onRefreshRuns: () => Promise<void>;
}

export function AuditTrailPanel({
  bundle,
  nLoans,
  seed,
  apiHealthy,
  runs,
  onLogRun,
  onRefreshRuns,
}: AuditTrailPanelProps) {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const handleLogClick = async () => {
    setBusyAction("log");
    setStatusMessage(null);
    try {
      await onLogRun();
      setStatusMessage(
        apiHealthy && bundle.engine_mode === "live_api"
          ? "Execution persisted to FastAPI DuckDB audit store and synced locally."
          : "Execution recorded in browser Audit Ledger (connect FastAPI to persist in DuckDB)."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportApi = async (format: "pdf" | "xlsx") => {
    setBusyAction(format);
    setStatusMessage(null);
    try {
      const blob = await exportReportViaApi(format, nLoans, seed, bundle.config);
      if (blob) {
        triggerBrowserDownload(blob, `ifrs9_stress_report.${format}`);
        setStatusMessage(`Downloaded ${format.toUpperCase()} report from FastAPI backend.`);
      } else {
        setStatusMessage(
          `FastAPI backend is offline — export JSON below or use Board Print View (PDF) directly in browser.`
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadJson = () => {
    const payload = {
      exported_at_utc: new Date().toISOString(),
      engine_mode: bundle.engine_mode,
      run_id: bundle.run_id,
      portfolio_hash: bundle.portfolio_hash,
      n_loans: bundle.n_loans,
      total_ead: bundle.total_ead,
      config: bundle.config,
      result: bundle.result,
      waterfall: bundle.waterfall,
    };
    triggerBrowserDownload(
      new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
      `ifrs9_stress_audit_${bundle.portfolio_hash.slice(0, 8)}.json`
    );
    setStatusMessage("Downloaded full JSON audit payload.");
  };

  const handlePrintExecutiveBrief = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  return (
    <div className="space-y-4">
      {/* Reporting & Governance Actions */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-[#0F3D6E]" />
              Executive Reporting &amp; SR 11-7 Audit Persistence
            </h3>
            <p className="text-xs text-slate-500">
              Portfolio fingerprint{" "}
              <span className="font-mono font-semibold text-slate-700">
                {bundle.portfolio_hash}
              </span>{" "}
              — immutable snapshot of macro scenarios, SICR thresholds, and capital ratios
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleLogClick()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D6E] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#0c3158] disabled:opacity-50"
          >
            <Database className="h-3.5 w-3.5" />
            {busyAction === "log" ? "Persisting..." : "Log Run to Audit Trail"}
          </button>

          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-[#0F3D6E]" />
            Download Audit JSON
          </button>

          <button
            type="button"
            onClick={handlePrintExecutiveBrief}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5 text-[#0F3D6E]" />
            Print / Save Board PDF
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleExportApi("pdf")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5 text-red-600" />
            {busyAction === "pdf" ? "Generating PDF..." : "FastAPI ReportLab PDF"}
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleExportApi("xlsx")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            {busyAction === "xlsx" ? "Generating Excel..." : "FastAPI 5-Sheet Excel"}
          </button>
        </div>

        {statusMessage && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F3D6E]" />
            <span>{statusMessage}</span>
          </div>
        )}
      </div>

      {/* Historical Audit Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Historical Stress Test Ledger ({runs.length})
            </h3>
            <p className="text-xs text-slate-500">
              Combines DuckDB records (when FastAPI is online) with local browser governance logs
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefreshRuns()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                <th className="px-3 py-2.5">Timestamp (UTC)</th>
                <th className="px-3 py-2.5">Source</th>
                <th className="px-3 py-2.5">Hash</th>
                <th className="px-3 py-2.5 text-right">Loans</th>
                <th className="px-3 py-2.5 text-right">PW ECL</th>
                <th className="px-3 py-2.5 text-right">Convexity</th>
                <th className="px-3 py-2.5 text-right">Stressed CET1</th>
                <th className="px-3 py-2.5 text-center">SREP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {runs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-xs text-slate-500">
                    No stress test runs logged yet. Click &ldquo;Log Run to Audit Trail&rdquo; above
                    to capture a reproducible snapshot.
                  </td>
                </tr>
              ) : (
                runs.map((run) => (
                  <tr key={run.run_id} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                      {run.created_at_utc.replace("T", " ").slice(0, 19)}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase",
                          run.source === "live_api"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-700"
                        )}
                      >
                        {run.source === "live_api" ? "FastAPI DuckDB" : "Client Quant"}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                      {run.portfolio_hash.slice(0, 10)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-800">
                      {run.n_loans.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-medium text-slate-900">
                      {formatEurCompact(run.weighted_ecl)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-teal-700">
                      +{formatEurCompact(run.convexity_uplift)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                      {formatPct(run.stressed_cet1_ratio, 2)}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                          run.srep_breached
                            ? "bg-red-100 text-red-800"
                            : "bg-emerald-100 text-emerald-800"
                        )}
                      >
                        {run.srep_breached ? "Breach" : "Pass"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
