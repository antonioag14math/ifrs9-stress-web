"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatEurCompact, formatPct, formatSegmentLabel } from "@/lib/format";
import type {
  CET1WaterfallData,
  ConvexityAnalysis,
  ScenarioResult,
  StageSummaryRow,
} from "@/lib/types";

interface Cet1WaterfallChartProps {
  waterfall: CET1WaterfallData;
}

interface WaterfallBarDatum {
  step: string;
  base: number;
  barHeight: number;
  displayValue: number;
  fill: string;
  isReference?: boolean;
}

export function Cet1WaterfallChart({ waterfall }: Cet1WaterfallChartProps) {
  const initPct = waterfall.initial_ratio * 100;
  const eclPct = waterfall.ecl_impact * 100;
  const rwaPct = waterfall.rwa_impact * 100;
  const stressedPct = waterfall.stressed_ratio * 100;
  const srepPct = waterfall.srep_threshold * 100;

  const afterEcl = initPct + eclPct;

  const data: WaterfallBarDatum[] = [
    {
      step: "Initial CET1",
      base: Math.min(0, initPct),
      barHeight: Math.abs(initPct),
      displayValue: initPct,
      fill: "#0F3D6E",
    },
    {
      step: "Post-Tax ECL",
      base: Math.min(initPct, afterEcl),
      barHeight: Math.abs(eclPct),
      displayValue: eclPct,
      fill: eclPct < 0 ? "#D97706" : "#0D9488",
    },
    {
      step: "RWA Inflation",
      base: Math.min(afterEcl, stressedPct),
      barHeight: Math.abs(rwaPct),
      displayValue: rwaPct,
      fill: rwaPct < 0 ? "#E11D48" : "#0D9488",
    },
    {
      step: "Stressed CET1",
      base: Math.min(0, stressedPct),
      barHeight: Math.abs(stressedPct),
      displayValue: stressedPct,
      fill: stressedPct < srepPct ? "#DC2626" : "#16A34A",
    },
  ];

  const allVals = [0, initPct, afterEcl, stressedPct, srepPct];
  const minDomain = Math.min(...allVals) - 1.5;
  const maxDomain = Math.max(...allVals) + 1.8;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            CET1 Capital Ratio Waterfall
          </h3>
          <p className="text-xs text-slate-500">
            Binding scenario bridge from initial CET1 to post-stress capital adequacy
          </p>
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs text-slate-700">
          SREP Hurdle: {srepPct.toFixed(2)}%
        </span>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 14, right: 16, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis dataKey="step" tick={{ fontSize: 11, fill: "#475569" }} />
            <YAxis
              domain={[minDomain, maxDomain]}
              tickFormatter={(v: number) => `${v.toFixed(1)}%`}
              tick={{ fontSize: 11, fill: "#475569" }}
            />
            <Tooltip
              formatter={(_value, _name, item) => {
                const payload = item?.payload as WaterfallBarDatum | undefined;
                if (!payload) return ["", ""];
                const formatted =
                  payload.step === "Initial CET1" || payload.step === "Stressed CET1"
                    ? `${payload.displayValue.toFixed(2)}%`
                    : `${payload.displayValue >= 0 ? "+" : ""}${payload.displayValue.toFixed(2)} pp`;
                return [formatted, payload.step];
              }}
              contentStyle={{
                borderRadius: "8px",
                borderColor: "#E2E8F0",
                fontSize: "12px",
              }}
            />
            <ReferenceLine y={0} stroke="#94A3B8" strokeWidth={1} />
            <ReferenceLine
              y={srepPct}
              stroke="#DC2626"
              strokeDasharray="5 5"
              strokeWidth={1.75}
              label={{
                value: `SREP ${srepPct.toFixed(1)}%`,
                position: "insideTopRight",
                fill: "#DC2626",
                fontSize: 11,
                fontWeight: 600,
              }}
            />
            <Bar dataKey="base" stackId="wf" fill="transparent" isAnimationActive={false} />
            <Bar
              dataKey="barHeight"
              stackId="wf"
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            >
              {data.map((entry) => (
                <Cell key={entry.step} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

interface ScenarioEclChartProps {
  scenarios: ScenarioResult[];
  weightedEcl: number;
}

export function ScenarioEclChart({ scenarios, weightedEcl }: ScenarioEclChartProps) {
  const chartData = scenarios.map((s) => ({
    name: s.name,
    weightPct: (s.weight * 100).toFixed(0),
    Mortgage: (s.ecl_by_segment.mortgage ?? 0) / 1e6,
    "SME Corporate": (s.ecl_by_segment.sme_corporate ?? 0) / 1e6,
    Consumer: (s.ecl_by_segment.consumer ?? 0) / 1e6,
    totalEur: s.ecl,
  }));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            IFRS 9 ECL by Scenario &amp; Segment
          </h3>
          <p className="text-xs text-slate-500">
            Expected Credit Loss (€M) broken down by asset class vs. probability-weighted mean
          </p>
        </div>
        <span className="rounded-md bg-sky-50 px-2 py-1 font-mono text-xs font-medium text-[#0F3D6E]">
          PW ECL: {formatEurCompact(weightedEcl)}
        </span>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 14, right: 16, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#475569" }} />
            <YAxis
              tickFormatter={(v: number) => `€${v.toFixed(1)}M`}
              tick={{ fontSize: 11, fill: "#475569" }}
            />
            <Tooltip
              formatter={(v: unknown, name: unknown) => [
                `€${Number(v ?? 0).toFixed(2)}M`,
                String(name ?? ""),
              ]}
              contentStyle={{
                borderRadius: "8px",
                borderColor: "#E2E8F0",
                fontSize: "12px",
              }}
            />
            <ReferenceLine
              y={weightedEcl / 1e6}
              stroke="#0F3D6E"
              strokeDasharray="4 4"
              strokeWidth={1.5}
            />
            <Bar dataKey="Mortgage" stackId="ecl" fill="#0F3D6E" isAnimationActive={false} />
            <Bar dataKey="SME Corporate" stackId="ecl" fill="#0D9488" isAnimationActive={false} />
            <Bar
              dataKey="Consumer"
              stackId="ecl"
              fill="#D97706"
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#0F3D6E]" />
          {formatSegmentLabel("mortgage")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-teal-600" />
          {formatSegmentLabel("sme_corporate")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-amber-600" />
          {formatSegmentLabel("consumer")}
        </span>
      </div>
    </div>
  );
}

interface MigrationMatrixCardProps {
  matrix: number[][];
  scenarioName: string;
}

export function MigrationMatrixCard({ matrix, scenarioName }: MigrationMatrixCardProps) {
  const toLabels = ["To Stage 1", "To Stage 2", "To Stage 3"];
  const fromLabels = ["From Stage 1", "From Stage 2", "From Stage 3"];

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-900">
          3×3 IFRS 9 Stage Transition Matrix ({scenarioName})
        </h3>
        <p className="text-xs text-slate-500">
          Row-normalized loan migration shares from initial stage to stressed stage
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-center text-xs">
          <thead>
            <tr>
              <th className="border border-slate-200 bg-slate-50 p-2 text-left font-semibold text-slate-600">
                Initial \ Stressed
              </th>
              {toLabels.map((col) => (
                <th
                  key={col}
                  className="border border-slate-200 bg-slate-50 p-2 font-semibold text-slate-700"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fromLabels.map((rowLabel, rIdx) => (
              <tr key={rowLabel}>
                <td className="border border-slate-200 bg-slate-50/70 p-2 text-left font-semibold text-slate-800">
                  {rowLabel}
                </td>
                {[0, 1, 2].map((cIdx) => {
                  const val = matrix[rIdx]?.[cIdx] ?? 0;
                  const intensity = Math.min(0.85, Math.max(0.06, val * 0.85));
                  const isAdverseMove = cIdx > rIdx && val > 0.01;
                  return (
                    <td
                      key={cIdx}
                      style={{
                        backgroundColor: isAdverseMove
                          ? `rgba(217, 119, 6, ${intensity.toFixed(2)})`
                          : `rgba(15, 61, 110, ${(intensity * 0.55).toFixed(2)})`,
                      }}
                      className="border border-slate-200 p-3 font-mono font-semibold text-slate-900"
                    >
                      {formatPct(val, 1)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface StageBreakdownChartProps {
  rows: StageSummaryRow[];
  scenarioName: string;
}

export function StageBreakdownChart({ rows, scenarioName }: StageBreakdownChartProps) {
  const data = rows.map((r) => ({
    stage: r.stage,
    "EAD Share (%)": Number((r.ead_share * 100).toFixed(1)),
    "ECL Share (%)": Number((r.ecl_share * 100).toFixed(1)),
  }));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-900">
          EAD vs. ECL Concentration by Stage ({scenarioName})
        </h3>
        <p className="text-xs text-slate-500">
          Compares exposure share against credit loss share across IFRS 9 stages
        </p>
      </div>
      <div className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis dataKey="stage" tick={{ fontSize: 11, fill: "#475569" }} />
            <YAxis
              tickFormatter={(v: number) => `${v}%`}
              tick={{ fontSize: 11, fill: "#475569" }}
            />
            <Tooltip
              formatter={(v: unknown, name: unknown) => [
                `${Number(v ?? 0).toFixed(1)}%`,
                String(name ?? ""),
              ]}
            />
            <Bar dataKey="EAD Share (%)" fill="#0F3D6E" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="ECL Share (%)" fill="#D97706" radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

interface ConvexityChartProps {
  convexity: ConvexityAnalysis;
}

export function ConvexityChart({ convexity }: ConvexityChartProps) {
  const points = convexity.curve.map((pt) => ({
    zLabel: `${pt.mean_z >= 0 ? "+" : ""}${pt.mean_z.toFixed(1)}σ`,
    meanZ: pt.mean_z,
    eclMillions: Number((pt.ecl_eur / 1e6).toFixed(2)),
  }));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Non-Linearity &amp; Jensen&apos;s Inequality Across Systematic Factor Z
          </h3>
          <p className="text-xs text-slate-500">
            Recessionary shocks (negative Z) steepen Vasicek PiT PD, Frye-Jacobs LGD, and Stage 2 cliffs
          </p>
        </div>
        <span className="rounded-md bg-teal-50 px-2.5 py-1 font-mono text-xs font-semibold text-teal-800">
          ±{convexity.z_band.toFixed(2)}σ Uplift: +{formatEurCompact(convexity.jensen_uplift)}
        </span>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 14, right: 16, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
            <XAxis dataKey="zLabel" tick={{ fontSize: 11, fill: "#475569" }} />
            <YAxis
              tickFormatter={(v: number) => `€${v.toFixed(1)}M`}
              tick={{ fontSize: 11, fill: "#475569" }}
            />
            <Tooltip
              formatter={(v: unknown) => [`€${Number(v ?? 0).toFixed(2)}M`, "Portfolio ECL"]}
              labelFormatter={(label: unknown) => `Systematic Factor Z: ${String(label ?? "")}`}
            />
            <ReferenceLine
              x="0.0σ"
              stroke="#64748B"
              strokeDasharray="3 3"
              label={{ value: "Equilibrium (Z=0)", position: "top", fontSize: 10, fill: "#475569" }}
            />
            <Line
              type="monotone"
              dataKey="eclMillions"
              stroke="#0F3D6E"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: "#0F3D6E" }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-3">
        <div>
          <span className="text-slate-500">Equilibrium ECL (Z = 0):</span>
          <div className="font-mono font-semibold text-slate-900">
            {formatEurCompact(convexity.equilibrium_ecl)}
          </div>
        </div>
        <div>
          <span className="text-slate-500">50/50 Symmetric Shock ECL:</span>
          <div className="font-mono font-semibold text-slate-900">
            {formatEurCompact(convexity.symmetric_weighted_ecl)}
          </div>
        </div>
        <div>
          <span className="text-slate-500">Explicit Jensen Convexity Uplift:</span>
          <div className="font-mono font-semibold text-teal-700">
            +{formatEurCompact(convexity.jensen_uplift)}
          </div>
        </div>
      </div>
    </div>
  );
}
