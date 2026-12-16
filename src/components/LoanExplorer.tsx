"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Search,
  Upload,
} from "lucide-react";
import { triggerBrowserDownload } from "@/lib/apiClient";
import { cn, formatEurFull, formatPct, formatSegmentLabel } from "@/lib/format";
import { generateEuropeanPortfolio, parseAndValidateCsv } from "@/lib/quantEngine";
import type { LoanRecord, Segment, StressedLoanRow } from "@/lib/types";

interface LoanExplorerProps {
  loans: StressedLoanRow[];
  worstScenarioName: string;
  onUploadValidatedCsv: (loans: LoanRecord[], file: File) => void;
}

const PAGE_SIZE = 20;

function loansToCsv(rows: LoanRecord[]): string {
  const header = [
    "loan_id",
    "segment",
    "ead",
    "pd_origination",
    "pd_ttc",
    "lgd_ttc",
    "eir",
    "maturity_years",
    "dpd",
    "is_default",
    "country",
    "initial_stage",
  ].join(",");

  const body = rows.map((r) =>
    [
      r.loan_id,
      r.segment,
      r.ead.toFixed(2),
      r.pd_origination.toFixed(6),
      r.pd_ttc.toFixed(6),
      r.lgd_ttc.toFixed(4),
      r.eir.toFixed(5),
      r.maturity_years.toFixed(1),
      r.dpd,
      r.is_default ? "True" : "False",
      r.country,
      r.initial_stage,
    ].join(",")
  );
  return [header, ...body].join("\n");
}

function stressedRowsToCsv(rows: StressedLoanRow[]): string {
  const header = [
    "loan_id",
    "segment",
    "country",
    "ead_eur",
    "pd_ttc",
    "lgd_ttc",
    "dpd",
    "initial_stage",
    "stressed_stage",
    "pd_pit_1",
    "lgd_pit_1",
    "stressed_ecl_eur",
  ].join(",");

  const body = rows.map((r) =>
    [
      r.loan_id,
      r.segment,
      r.country,
      r.ead_eur.toFixed(2),
      r.pd_ttc.toFixed(6),
      r.lgd_ttc.toFixed(4),
      r.dpd,
      r.initial_stage,
      r.stressed_stage,
      r.pd_pit_1.toFixed(6),
      r.lgd_pit_1.toFixed(4),
      r.stressed_ecl_eur.toFixed(2),
    ].join(",")
  );
  return [header, ...body].join("\n");
}

function stageBadgeClasses(stage: 1 | 2 | 3): string {
  if (stage === 1) return "bg-emerald-50 text-emerald-800 border-emerald-200";
  if (stage === 2) return "bg-amber-50 text-amber-800 border-amber-200";
  return "bg-red-50 text-red-800 border-red-200";
}

export function LoanExplorer({
  loans,
  worstScenarioName,
  onUploadValidatedCsv,
}: LoanExplorerProps) {
  const [search, setSearch] = useState("");
  const [segmentFilter, setSegmentFilter] = useState<Segment | "all">("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [stageFilter, setStageFilter] = useState<"all" | "1" | "2" | "3">("all");
  const [page, setPage] = useState(1);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [csvSuccessMsg, setCsvSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const countries = useMemo(() => {
    const set = new Set<string>();
    for (const row of loans) {
      set.add(row.country);
    }
    return Array.from(set).sort();
  }, [loans]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return loans.filter((row) => {
      if (q && !row.loan_id.toLowerCase().includes(q)) return false;
      if (segmentFilter !== "all" && row.segment !== segmentFilter) return false;
      if (countryFilter !== "all" && row.country !== countryFilter) return false;
      if (stageFilter !== "all" && String(row.stressed_stage) !== stageFilter) return false;
      return true;
    });
  }, [loans, search, segmentFilter, countryFilter, stageFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleDownloadSampleCsv = () => {
    const sample = generateEuropeanPortfolio(250, 42);
    const csv = loansToCsv(sample);
    triggerBrowserDownload(
      new Blob([csv], { type: "text/csv;charset=utf-8;" }),
      "sample_european_portfolio_250.csv"
    );
  };

  const handleDownloadFilteredCsv = () => {
    const csv = stressedRowsToCsv(filtered);
    triggerBrowserDownload(
      new Blob([csv], { type: "text/csv;charset=utf-8;" }),
      `stressed_loans_${worstScenarioName.toLowerCase()}.csv`
    );
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setCsvErrors([]);
    setCsvSuccessMsg(null);

    try {
      const text = await file.text();
      const parsed = parseAndValidateCsv(text);
      if (parsed.errors.length > 0) {
        setCsvErrors(parsed.errors);
      } else {
        onUploadValidatedCsv(parsed.loans, file);
        setCsvSuccessMsg(
          `Validated ${parsed.loans.length.toLocaleString("en-US")} loans from ${file.name}.`
        );
        setPage(1);
      }
    } catch {
      setCsvErrors(["Could not read the uploaded CSV file."]);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  return (
    <div className="space-y-4">
      {/* Custom CSV Ingestion Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Custom Loan Tape Ingestion (CSV Data Contract)
            </h3>
            <p className="text-xs text-slate-500">
              Upload your own European loan tape to validate schema, ranges, and run live IFRS 9
              stress testing
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#0F3D6E]" />
              Download Sample CSV (250)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D6E] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#0c3158]"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Loan CSV
            </button>
          </div>
        </div>

        {csvSuccessMsg && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{csvSuccessMsg}</span>
          </div>
        )}

        {csvErrors.length > 0 && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>CSV Validation Failed ({csvErrors.length} issue(s)):</span>
            </div>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 font-mono text-[11px]">
              {csvErrors.slice(0, 6).map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Filterable Top Exposures Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Loan-Level Stressed Exposure Explorer ({worstScenarioName} Scenario)
            </h3>
            <p className="text-xs text-slate-500">
              Top {loans.length.toLocaleString("en-US")} highest-ECL loans sorted descending —{" "}
              {filtered.length.toLocaleString("en-US")} matching current filters
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadFilteredCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-[#0F3D6E]" />
            Export Filtered CSV
          </button>
        </div>

        {/* Filter Bar */}
        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Loan ID (e.g. LN00001)"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0F3D6E] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={segmentFilter}
            onChange={(e) => {
              setSegmentFilter(e.target.value as Segment | "all");
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0F3D6E] focus:outline-none"
          >
            <option value="all">All Segments</option>
            <option value="mortgage">Mortgage</option>
            <option value="sme_corporate">SME Corporate</option>
            <option value="consumer">Consumer</option>
          </select>

          <select
            value={countryFilter}
            onChange={(e) => {
              setCountryFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0F3D6E] focus:outline-none"
          >
            <option value="all">All Countries</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={stageFilter}
            onChange={(e) => {
              setStageFilter(e.target.value as "all" | "1" | "2" | "3");
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0F3D6E] focus:outline-none"
          >
            <option value="all">All Stressed Stages</option>
            <option value="1">Stage 1 (12m ECL)</option>
            <option value="2">Stage 2 (Lifetime ECL)</option>
            <option value="3">Stage 3 (Default)</option>
          </select>
        </div>

        {/* Table */}
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                <th className="px-3 py-2.5">Loan ID</th>
                <th className="px-3 py-2.5">Segment</th>
                <th className="px-3 py-2.5">Country</th>
                <th className="px-3 py-2.5 text-right">EAD</th>
                <th className="px-3 py-2.5 text-right">PD TTC</th>
                <th className="px-3 py-2.5 text-right">PD PiT (Y1)</th>
                <th className="px-3 py-2.5 text-right">LGD PiT</th>
                <th className="px-3 py-2.5 text-center">Stage</th>
                <th className="px-3 py-2.5 text-right">Stressed ECL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-xs text-slate-500">
                    No loans match the active filters.
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => {
                  const downgraded = row.stressed_stage > row.initial_stage;
                  return (
                    <tr key={row.loan_id} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2 font-mono font-medium text-slate-900">
                        {row.loan_id}
                      </td>
                      <td className="px-3 py-2 text-slate-700">
                        {formatSegmentLabel(row.segment)}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-600">{row.country}</td>
                      <td className="px-3 py-2 text-right font-mono text-slate-900">
                        {formatEurFull(row.ead_eur)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-600">
                        {formatPct(row.pd_ttc, 2)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-medium text-slate-900">
                        {formatPct(row.pd_pit_1, 2)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700">
                        {formatPct(row.lgd_pit_1, 1)}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold",
                            stageBadgeClasses(row.stressed_stage)
                          )}
                        >
                          {downgraded
                            ? `S${row.initial_stage}→S${row.stressed_stage}`
                            : `Stage ${row.stressed_stage}`}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-[#0F3D6E]">
                        {formatEurFull(row.stressed_ecl_eur)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page <strong className="font-mono text-slate-900">{safePage}</strong> of{" "}
            <strong className="font-mono text-slate-900">{totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
