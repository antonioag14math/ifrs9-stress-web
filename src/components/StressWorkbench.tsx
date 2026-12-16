"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Cpu,
  Database,
  ExternalLink,
  Layers,
  ShieldAlert,
  TrendingUp,
  Wifi,
} from "lucide-react";
import { AuditTrailPanel } from "@/components/AuditTrailPanel";
import { ControlPanel, type ControlPanelState } from "@/components/ControlPanel";
import { KpiCards } from "@/components/KpiCards";
import { LoanExplorer } from "@/components/LoanExplorer";
import {
  Cet1WaterfallChart,
  ConvexityChart,
  MigrationMatrixCard,
  ScenarioEclChart,
  StageBreakdownChart,
} from "@/components/RiskCharts";
import {
  checkApiHealth,
  fetchAuditRunsHybrid,
  runStressTestHybrid,
  saveLocalAuditRun,
} from "@/lib/apiClient";
import { cn, formatEurCompact, formatEurFull, formatPct } from "@/lib/format";
import {
  DEFAULT_EQUILIBRIUM,
  MACRO_PRESETS,
  buildThreeYearMacroPath,
  generateEuropeanPortfolio,
  runStressTestLocal,
} from "@/lib/quantEngine";
import type {
  AuditRunSummary,
  LoanRecord,
  MacroPresetKey,
  StressSimulationBundle,
  StressTestConfig,
} from "@/lib/types";

type ActiveTab = "overview" | "staging" | "convexity" | "explorer";

function createDefaultControlState(): ControlPanelState {
  const preset = MACRO_PRESETS.eba_severe;
  return {
    nLoans: 2_500,
    seed: 42,
    presetKey: "eba_severe",
    shocks: {
      Baseline: { ...preset.scenarios.Baseline },
      Adverse: { ...preset.scenarios.Adverse },
      Severe: { ...preset.scenarios.Severe },
    },
    initialCet1Pct: 14.5,
    srepThresholdPct: 10.5,
    taxRatePct: 25,
    sicrRatio: 2.0,
    preferLiveApi: true,
  };
}

function buildConfigFromControl(state: ControlPanelState, totalEad: number): StressTestConfig {
  const names: Array<"Baseline" | "Adverse" | "Severe"> = ["Baseline", "Adverse", "Severe"];
  const weightSum = names.reduce((acc, n) => acc + state.shocks[n].weight, 0);
  const safeSum = weightSum > 0 ? weightSum : 100;

  const scenarios = names.map((name) => {
    const s = state.shocks[name];
    return buildThreeYearMacroPath(
      name,
      s.weight / safeSum,
      s.gdp_pct,
      s.unemp_pct,
      s.rate_pct,
      s.hpi_pct,
      DEFAULT_EQUILIBRIUM
    );
  });

  const initialRwa = Math.max(totalEad, 1.0);
  const initialCet1 = (state.initialCet1Pct / 100.0) * initialRwa;

  return {
    scenarios,
    equilibrium: DEFAULT_EQUILIBRIUM,
    capital: {
      initial_cet1: initialCet1,
      initial_rwa: initialRwa,
      tax_rate: state.taxRatePct / 100.0,
      srep_threshold: state.srepThresholdPct / 100.0,
    },
    sicr_pd_ratio: state.sicrRatio,
    sicr_pd_abs_diff: 0.015,
  };
}

export function StressWorkbench() {
  const [control, setControl] = useState<ControlPanelState>(createDefaultControlState);
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [selectedStageScenario, setSelectedStageScenario] = useState<string>("Severe");
  const [customCsvLoans, setCustomCsvLoans] = useState<LoanRecord[] | null>(null);
  const [customCsvFile, setCustomCsvFile] = useState<File | null>(null);
  const [apiHealthy, setApiHealthy] = useState<boolean>(false);
  const [apiBundle, setApiBundle] = useState<StressSimulationBundle | null>(null);
  const [auditRuns, setAuditRuns] = useState<AuditRunSummary[]>([]);

  // Check optional FastAPI backend health once on mount
  useEffect(() => {
    let active = true;
    void checkApiHealth().then((ok) => {
      if (active) setApiHealthy(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  // Load audit history asynchronously (DuckDB if FastAPI online + localStorage)
  const refreshAuditRuns = useCallback(async () => {
    const runs = await fetchAuditRunsHybrid(control.preferLiveApi && apiHealthy);
    setAuditRuns(runs);
  }, [control.preferLiveApi, apiHealthy]);

  useEffect(() => {
    let active = true;
    void fetchAuditRunsHybrid(control.preferLiveApi && apiHealthy).then((runs) => {
      if (active) setAuditRuns(runs);
    });
    return () => {
      active = false;
    };
  }, [control.preferLiveApi, apiHealthy]);

  // Deterministic portfolio (custom CSV overrides synthetic book)
  const activeLoans = useMemo(() => {
    if (customCsvLoans !== null) return customCsvLoans;
    return generateEuropeanPortfolio(control.nLoans, control.seed);
  }, [customCsvLoans, control.nLoans, control.seed]);

  const totalEad = useMemo(
    () => activeLoans.reduce((acc, loan) => acc + loan.ead, 0),
    [activeLoans]
  );

  const config = useMemo(
    () => buildConfigFromControl(control, totalEad),
    [control, totalEad]
  );

  // Instant deterministic client-side quant simulation (zero network latency)
  const localBundle = useMemo(
    () => runStressTestLocal(activeLoans, config),
    [activeLoans, config]
  );

  // Optional FastAPI live execution when backend is reachable and enabled
  useEffect(() => {
    if (!control.preferLiveApi || !apiHealthy) {
      return;
    }
    let cancelled = false;
    void runStressTestHybrid({
      loans: activeLoans,
      nLoans: control.nLoans,
      seed: control.seed,
      config,
      preferLiveApi: true,
      isCustomCsv: customCsvLoans !== null,
      rawCsvFile: customCsvFile,
      persistAudit: false,
    }).then((res) => {
      if (!cancelled) {
        setApiBundle(res.engine_mode === "live_api" ? res : null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    activeLoans,
    apiHealthy,
    config,
    control.nLoans,
    control.preferLiveApi,
    control.seed,
    customCsvFile,
    customCsvLoans,
  ]);

  const bundle =
    control.preferLiveApi && apiHealthy && apiBundle !== null ? apiBundle : localBundle;

  const handleSelectPreset = (presetKey: MacroPresetKey) => {
    const preset = MACRO_PRESETS[presetKey];
    setControl((prev) => ({
      ...prev,
      presetKey,
      shocks: {
        Baseline: { ...preset.scenarios.Baseline },
        Adverse: { ...preset.scenarios.Adverse },
        Severe: { ...preset.scenarios.Severe },
      },
    }));
  };

  const handleResetDefaults = () => {
    setControl(createDefaultControlState());
    setCustomCsvLoans(null);
    setCustomCsvFile(null);
  };

  const handleUploadValidatedCsv = (loans: LoanRecord[], file: File) => {
    setCustomCsvLoans(loans);
    setCustomCsvFile(file);
  };

  const handleLogRun = async () => {
    if (control.preferLiveApi && apiHealthy) {
      const persisted = await runStressTestHybrid({
        loans: activeLoans,
        nLoans: control.nLoans,
        seed: control.seed,
        config,
        preferLiveApi: true,
        isCustomCsv: customCsvLoans !== null,
        rawCsvFile: customCsvFile,
        persistAudit: true,
      });
      saveLocalAuditRun(persisted);
    } else {
      saveLocalAuditRun(bundle);
    }
    await refreshAuditRuns();
  };

  const inspectedScenarioName = bundle.result.scenarios.some(
    (s) => s.name === selectedStageScenario
  )
    ? selectedStageScenario
    : bundle.worst_scenario_name;

  const inspectedScenario =
    bundle.result.scenarios.find((s) => s.name === inspectedScenarioName) ??
    bundle.result.scenarios[0];

  const inspectedStageRows =
    bundle.stage_summaries[inspectedScenarioName] ??
    Object.values(bundle.stage_summaries)[0] ??
    [];

  const tabs: Array<{ id: ActiveTab; label: string; icon: React.ReactNode }> = [
    {
      id: "overview",
      label: "Executive Overview & CET1",
      icon: <BarChart3 className="h-4 w-4" />,
    },
    {
      id: "staging",
      label: "IFRS 9 Staging & Migration",
      icon: <Layers className="h-4 w-4" />,
    },
    {
      id: "convexity",
      label: "Convexity & Methodology",
      icon: <TrendingUp className="h-4 w-4" />,
    },
    {
      id: "explorer",
      label: "Loan Explorer, CSV & Audit",
      icon: <Database className="h-4 w-4" />,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Institutional Top Navigation Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0F3D6E] text-white shadow-xs">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900">
                  IFRS 9 &amp; Basel III IRB Stress Engine
                </h1>
                <span className="hidden rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 uppercase sm:inline-block">
                  EBA / SR 11-7
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Vasicek PiT PD • Frye–Jacobs Downturn LGD • Multi-Scenario ECL • CET1 Waterfall
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                bundle.engine_mode === "live_api"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 bg-slate-100 text-slate-700"
              )}
            >
              {bundle.engine_mode === "live_api" ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                  Live FastAPI
                </>
              ) : (
                <>
                  <Cpu className="h-3.5 w-3.5 text-[#0F3D6E]" />
                  Client Quant Core
                </>
              )}
            </span>

            <span
              suppressHydrationWarning
              className="hidden rounded-full border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-600 md:inline-block"
            >
              {bundle.n_loans.toLocaleString("en-US")} loans • {bundle.elapsed_ms} ms
            </span>

            <a
              href="https://github.com/antonioag14math/ifrs9-stress-engine"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
            >
              Python Engine
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="mx-auto max-w-[1480px] px-4 py-5 sm:px-6">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Sticky Parameter Controls */}
          <div className="lg:col-span-3">
            <div className="lg:sticky lg:top-20">
              <ControlPanel
                state={control}
                apiHealthy={apiHealthy}
                isCustomCsv={customCsvLoans !== null}
                customCsvName={customCsvFile?.name ?? null}
                onChangeState={setControl}
                onSelectPreset={handleSelectPreset}
                onResetDefaults={handleResetDefaults}
                onClearCustomCsv={() => {
                  setCustomCsvLoans(null);
                  setCustomCsvFile(null);
                }}
              />
            </div>
          </div>

          {/* Right Analytical Canvas */}
          <div className="space-y-5 lg:col-span-9">
            <KpiCards bundle={bundle} />

            {/* Segmented Tab Navigation */}
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition",
                    activeTab === tab.id
                      ? "bg-[#0F3D6E] text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  )}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            {/* Tab 1: Executive Overview & CET1 */}
            {activeTab === "overview" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                  <Cet1WaterfallChart waterfall={bundle.waterfall} />
                  <ScenarioEclChart
                    scenarios={bundle.result.scenarios}
                    weightedEcl={bundle.result.weighted_ecl}
                  />
                </div>

                {/* Scenario Comparison Table */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Multi-Scenario ECL Comparison Matrix
                      </h3>
                      <p className="text-xs text-slate-500">
                        Total Portfolio EAD:{" "}
                        <span className="font-mono font-semibold text-slate-800">
                          {formatEurFull(bundle.total_ead)}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                          <th className="px-3 py-2.5">Scenario</th>
                          <th className="px-3 py-2.5 text-right">Weight</th>
                          <th className="px-3 py-2.5 text-right">Total ECL</th>
                          <th className="px-3 py-2.5 text-right">ECL / EAD</th>
                          <th className="px-3 py-2.5 text-right">Mortgage</th>
                          <th className="px-3 py-2.5 text-right">SME Corporate</th>
                          <th className="px-3 py-2.5 text-right">Consumer</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bundle.result.scenarios.map((s) => (
                          <tr key={s.name} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2.5 font-semibold text-slate-900">{s.name}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                              {formatPct(s.weight, 1)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                              {formatEurCompact(s.ecl)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                              {formatPct(bundle.total_ead > 0 ? s.ecl / bundle.total_ead : 0, 2)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                              {formatEurCompact(s.ecl_by_segment.mortgage ?? 0)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                              {formatEurCompact(s.ecl_by_segment.sme_corporate ?? 0)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                              {formatEurCompact(s.ecl_by_segment.consumer ?? 0)}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-sky-50/60 font-semibold">
                          <td className="px-3 py-2.5 text-[#0F3D6E]">Probability-Weighted</td>
                          <td className="px-3 py-2.5 text-right font-mono text-[#0F3D6E]">
                            100.0%
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[#0F3D6E]">
                            {formatEurCompact(bundle.result.weighted_ecl)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[#0F3D6E]">
                            {formatPct(
                              bundle.total_ead > 0
                                ? bundle.result.weighted_ecl / bundle.total_ead
                                : 0,
                              2
                            )}
                          </td>
                          <td colSpan={3} className="px-3 py-2.5 text-right text-xs text-teal-800">
                            Convexity Uplift vs. Baseline: +
                            {formatEurCompact(bundle.result.convexity_uplift)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: IFRS 9 Staging & Migration */}
            {activeTab === "staging" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
                  <span className="text-xs font-semibold text-slate-700">
                    Inspect IFRS 9 Stage Allocation for Scenario:
                  </span>
                  <div className="flex gap-1.5">
                    {bundle.result.scenarios.map((s) => (
                      <button
                        key={s.name}
                        type="button"
                        onClick={() => setSelectedStageScenario(s.name)}
                        className={cn(
                          "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                          inspectedScenarioName === s.name
                            ? "bg-[#0F3D6E] text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        )}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                  <MigrationMatrixCard
                    matrix={inspectedScenario.migration_matrix}
                    scenarioName={inspectedScenarioName}
                  />
                  <StageBreakdownChart
                    rows={inspectedStageRows}
                    scenarioName={inspectedScenarioName}
                  />
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                  <h3 className="mb-3 text-sm font-semibold text-slate-900">
                    Stage Coverage Ratio Summary ({inspectedScenarioName})
                  </h3>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                          <th className="px-3 py-2.5">IFRS 9 Stage</th>
                          <th className="px-3 py-2.5 text-right">Loan Count</th>
                          <th className="px-3 py-2.5 text-right">EAD</th>
                          <th className="px-3 py-2.5 text-right">EAD Share</th>
                          <th className="px-3 py-2.5 text-right">ECL</th>
                          <th className="px-3 py-2.5 text-right">ECL Share</th>
                          <th className="px-3 py-2.5 text-right">Coverage (ECL / EAD)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {inspectedStageRows.map((row) => (
                          <tr key={row.stage} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2.5 font-semibold text-slate-900">
                              {row.stage}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                              {row.loan_count.toLocaleString("en-US")}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-800">
                              {formatEurCompact(row.ead_eur)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                              {formatPct(row.ead_share, 1)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                              {formatEurCompact(row.ecl_eur)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                              {formatPct(row.ecl_share, 1)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#0F3D6E]">
                              {formatPct(row.coverage_ratio, 2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Macro Sensitivity & Quantitative Methodology */}
            {activeTab === "convexity" && (
              <div className="space-y-5">
                <ConvexityChart convexity={bundle.convexity} />

                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="mb-3 flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-[#0F3D6E]" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Quantitative Architecture &amp; Regulatory Alignment
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 gap-4 text-xs leading-relaxed text-slate-600 md:grid-cols-2">
                    <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5">
                      <div className="font-semibold text-slate-900">
                        1. Vasicek Single-Factor PiT PD
                      </div>
                      <p className="mt-1">
                        Macroeconomic deviations (GDP, unemployment, Euribor, HPI) map into
                        segment-specific systematic factors Z. Through-the-Cycle PD converts to
                        Point-in-Time PD via Φ((Φ⁻¹(PD_TTC) − √ρ·Z) / √(1−ρ)), using Basel III
                        asset correlations ρ.
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5">
                      <div className="font-semibold text-slate-900">
                        2. Frye–Jacobs Downturn LGD
                      </div>
                      <p className="mt-1">
                        Loss Given Default scales dynamically with credit cycle deterioration via
                        Φ(Φ⁻¹(LGD_TTC) + Φ⁻¹(PD_PiT) − Φ⁻¹(PD_TTC)), strictly preserving (0, 1)
                        bounds even under severe −5σ tail shocks.
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5">
                      <div className="font-semibold text-slate-900">
                        3. IFRS 9 SICR &amp; Lifetime ECL
                      </div>
                      <p className="mt-1">
                        Performing loans migrate to Stage 2 upon Significant Increase in Credit
                        Risk (PD multiplier ≥ {control.sicrRatio.toFixed(2)}x, +150 bps absolute PD
                        jump, or ≥ 30 DPD), triggering survival-weighted discounted Lifetime ECL
                        over amortizing EAD.
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5">
                      <div className="font-semibold text-slate-900">
                        4. Basel III IRB Capital &amp; SREP Waterfall
                      </div>
                      <p className="mt-1">
                        Unexpected loss capital K (99.9% confidence, corporate maturity adjustment)
                        drives stressed RWA inflation. Post-tax ΔECL erodes CET1 capital to test
                        breaches against the {control.srepThresholdPct.toFixed(2)}% SREP hurdle.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 4: Loan Explorer, CSV Upload & Audit Trail */}
            {activeTab === "explorer" && (
              <div className="space-y-5">
                <LoanExplorer
                  loans={bundle.top_loans}
                  worstScenarioName={bundle.worst_scenario_name}
                  onUploadValidatedCsv={handleUploadValidatedCsv}
                />
                <AuditTrailPanel
                  bundle={bundle}
                  nLoans={control.nLoans}
                  seed={control.seed}
                  apiHealthy={apiHealthy}
                  runs={auditRuns}
                  onLogRun={handleLogRun}
                  onRefreshRuns={refreshAuditRuns}
                />
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Institutional Footer */}
      <footer className="mt-10 border-t border-slate-200 bg-white py-4">
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-2 px-4 text-xs text-slate-500 sm:px-6">
          <span>
            Built by <strong className="text-slate-700">Antonio Aguilera González</strong> —
            Quantitative Credit Risk &amp; Data Governance Portfolio
          </span>
          <div className="flex items-center gap-4">
            <a
              href="https://github.com/antonioag14math/ifrs9-stress-engine"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#0F3D6E] hover:underline"
            >
              Backend Repo (FastAPI / DuckDB)
            </a>
            <a
              href="https://ifrs9-stress-engine-cypysriijxelqxftqxp5vw.streamlit.app/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#0F3D6E] hover:underline"
            >
              Streamlit Companion
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
