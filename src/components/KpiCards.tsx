"use client";

import React from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Layers,
  Landmark,
  TrendingUp,
} from "lucide-react";
import { cn, formatBps, formatEurCompact, formatPct } from "@/lib/format";
import type { StressSimulationBundle } from "@/lib/types";

interface KpiCardsProps {
  bundle: StressSimulationBundle;
}

export function KpiCards({ bundle }: KpiCardsProps) {
  const { result, config, total_ead, worst_scenario_name, waterfall } = bundle;
  const worstScenario =
    result.scenarios.find((s) => s.name === worst_scenario_name) ?? result.scenarios[0];

  const eclRatio = total_ead > 0 ? result.weighted_ecl / total_ead : 0;
  const upliftPct =
    result.baseline_ecl > 0 ? (result.convexity_uplift / result.baseline_ecl) * 100 : 0;
  const rwaGrowthPct =
    config.capital.initial_rwa > 0
      ? ((result.stressed_rwa / config.capital.initial_rwa) - 1) * 100
      : 0;
  const srepDelta = result.stressed_cet1_ratio - config.capital.srep_threshold;
  const s1ToS2 = worstScenario?.migration_matrix?.[0]?.[1] ?? 0;
  const s1ToS3 = worstScenario?.migration_matrix?.[0]?.[2] ?? 0;

  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
      {/* 1. Probability-Weighted ECL */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between text-xs font-semibold tracking-wider text-slate-500 uppercase">
          <span>Prob.-Weighted ECL</span>
          <Landmark className="h-4 w-4 text-[#0F3D6E]" />
        </div>
        <div className="mt-2 font-mono text-2xl font-bold text-slate-900">
          {formatEurCompact(result.weighted_ecl)}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600">
          <span>{formatBps(eclRatio)} of EAD</span>
          <span className="font-mono text-slate-500">
            Base {formatEurCompact(result.baseline_ecl)}
          </span>
        </div>
      </div>

      {/* 2. Stage 1 -> Stage 2 SICR Migration */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between text-xs font-semibold tracking-wider text-slate-500 uppercase">
          <span>Stage 1 → 2 SICR</span>
          <Layers className="h-4 w-4 text-amber-600" />
        </div>
        <div className="mt-2 font-mono text-2xl font-bold text-slate-900">
          {formatPct(s1ToS2, 1)}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600">
          <span>{worstScenario?.name ?? "Worst"} scenario</span>
          <span className="font-mono text-amber-700">
            1→3: {formatPct(s1ToS3, 1)}
          </span>
        </div>
      </div>

      {/* 3. Jensen Convexity Uplift */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between text-xs font-semibold tracking-wider text-slate-500 uppercase">
          <span>Convexity Uplift</span>
          <TrendingUp className="h-4 w-4 text-teal-600" />
        </div>
        <div className="mt-2 font-mono text-2xl font-bold text-slate-900">
          {formatEurCompact(result.convexity_uplift)}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600">
          <span>Jensen&apos;s Inequality</span>
          <span className="font-mono font-medium text-teal-700">
            {upliftPct >= 0 ? `+${upliftPct.toFixed(1)}%` : `${upliftPct.toFixed(1)}%`}
          </span>
        </div>
      </div>

      {/* 4. Stressed RWA */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between text-xs font-semibold tracking-wider text-slate-500 uppercase">
          <span>Stressed RWA</span>
          <Activity className="h-4 w-4 text-[#0F3D6E]" />
        </div>
        <div className="mt-2 font-mono text-2xl font-bold text-slate-900">
          {formatEurCompact(result.stressed_rwa)}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600">
          <span>Basel III IRB (99.9%)</span>
          <span className="font-mono text-slate-700">
            {rwaGrowthPct >= 0 ? `+${rwaGrowthPct.toFixed(1)}%` : `${rwaGrowthPct.toFixed(1)}%`}
          </span>
        </div>
      </div>

      {/* 5. Stressed CET1 Ratio vs SREP */}
      <div
        className={cn(
          "rounded-xl border p-4 shadow-xs transition-colors",
          result.srep_breached
            ? "border-red-200 bg-red-50/70"
            : "border-emerald-200 bg-emerald-50/60"
        )}
      >
        <div className="flex items-center justify-between text-xs font-semibold tracking-wider uppercase">
          <span className={result.srep_breached ? "text-red-800" : "text-emerald-800"}>
            Stressed CET1
          </span>
          {result.srep_breached ? (
            <AlertTriangle className="h-4 w-4 text-red-600" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          )}
        </div>
        <div
          className={cn(
            "mt-2 flex items-baseline gap-2 font-mono text-2xl font-bold",
            result.srep_breached ? "text-red-900" : "text-emerald-950"
          )}
        >
          <span>{formatPct(result.stressed_cet1_ratio, 2)}</span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 font-sans text-[10px] font-bold tracking-wide uppercase",
              result.srep_breached
                ? "bg-red-600 text-white"
                : "bg-emerald-600 text-white"
            )}
          >
            {result.srep_breached ? "SREP Breach" : "SREP Pass"}
          </span>
        </div>
        <div
          className={cn(
            "mt-1.5 flex items-center justify-between text-xs",
            result.srep_breached ? "text-red-700" : "text-emerald-800"
          )}
        >
          <span>{formatBps(srepDelta, true)} vs SREP</span>
          <span className="font-mono">
            {formatEurCompact(waterfall.stressed_cet1_eur)}
          </span>
        </div>
      </div>
    </section>
  );
}
