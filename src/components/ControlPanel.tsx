"use client";

import React from "react";
import { Cpu, Database, RotateCcw, SlidersHorizontal, Wifi, WifiOff } from "lucide-react";
import { MACRO_PRESETS } from "@/lib/quantEngine";
import { cn } from "@/lib/format";
import type { MacroPresetKey, ScenarioShockInputs } from "@/lib/types";

export interface ControlPanelState {
  nLoans: number;
  seed: number;
  presetKey: MacroPresetKey;
  shocks: Record<"Baseline" | "Adverse" | "Severe", ScenarioShockInputs>;
  initialCet1Pct: number;
  srepThresholdPct: number;
  taxRatePct: number;
  sicrRatio: number;
  preferLiveApi: boolean;
}

interface ControlPanelProps {
  state: ControlPanelState;
  apiHealthy: boolean;
  isCustomCsv: boolean;
  customCsvName: string | null;
  onChangeState: (next: ControlPanelState) => void;
  onSelectPreset: (presetKey: MacroPresetKey) => void;
  onResetDefaults: () => void;
  onClearCustomCsv: () => void;
}

export function ControlPanel({
  state,
  apiHealthy,
  isCustomCsv,
  customCsvName,
  onChangeState,
  onSelectPreset,
  onResetDefaults,
  onClearCustomCsv,
}: ControlPanelProps) {
  const updateShock = (
    scenario: "Baseline" | "Adverse" | "Severe",
    field: keyof ScenarioShockInputs,
    value: number
  ) => {
    onChangeState({
      ...state,
      shocks: {
        ...state.shocks,
        [scenario]: {
          ...state.shocks[scenario],
          [field]: value,
        },
      },
    });
  };

  return (
    <aside className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-[#0F3D6E]" />
          <h2 className="text-sm font-semibold text-slate-900">Risk Parameters</h2>
        </div>
        <button
          type="button"
          onClick={onResetDefaults}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      </div>

      {/* Execution Engine Mode */}
      <div className="space-y-2 rounded-lg bg-slate-50 p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700">Compute Engine</span>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
              state.preferLiveApi && apiHealthy
                ? "bg-emerald-100 text-emerald-800"
                : "bg-slate-200 text-slate-700"
            )}
          >
            {state.preferLiveApi && apiHealthy ? (
              <>
                <Wifi className="h-3 w-3" /> FastAPI Online
              </>
            ) : (
              <>
                <Cpu className="h-3 w-3" /> Client Quant Core
              </>
            )}
          </span>
        </div>
        <label className="flex cursor-pointer items-center justify-between pt-1 text-xs text-slate-600">
          <span>Prefer FastAPI backend if reachable</span>
          <input
            type="checkbox"
            checked={state.preferLiveApi}
            onChange={(e) => onChangeState({ ...state, preferLiveApi: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-[#0F3D6E] focus:ring-[#0F3D6E]"
          />
        </label>
        {state.preferLiveApi && !apiHealthy && (
          <p className="flex items-center gap-1 text-[11px] text-slate-500">
            <WifiOff className="h-3 w-3 shrink-0" />
            Using instant browser Vasicek/IFRS9 engine.
          </p>
        )}
      </div>

      {/* Portfolio Scale */}
      <div className="space-y-2.5 border-t border-slate-100 pt-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">
          <Database className="h-3.5 w-3.5 text-[#0F3D6E]" />
          <span>European Loan Book</span>
        </div>

        {isCustomCsv ? (
          <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-2.5 text-xs">
            <div className="font-semibold text-sky-950">Active CSV Tape</div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-sky-800">
              {customCsvName}
            </div>
            <button
              type="button"
              onClick={onClearCustomCsv}
              className="mt-2 text-[11px] font-semibold text-[#0F3D6E] underline hover:text-sky-900"
            >
              Switch back to synthetic book
            </button>
          </div>
        ) : (
          <>
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-600">Portfolio size</span>
                <span className="font-mono font-semibold text-slate-900">
                  {state.nLoans.toLocaleString("en-US")} loans
                </span>
              </div>
              <input
                type="range"
                min={500}
                max={10000}
                step={500}
                value={state.nLoans}
                onChange={(e) => onChangeState({ ...state, nLoans: Number(e.target.value) })}
                className="mt-1.5 h-1.5 w-full cursor-pointer accent-[#0F3D6E]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-600">Random seed</span>
                <span className="font-mono font-semibold text-slate-900">{state.seed}</span>
              </div>
              <input
                type="number"
                min={1}
                max={99999}
                value={state.seed}
                onChange={(e) =>
                  onChangeState({ ...state, seed: Math.max(1, Number(e.target.value) || 42) })
                }
                className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1 font-mono text-xs text-slate-900"
              />
            </div>
          </>
        )}
      </div>

      {/* Macro Presets & Year-1 Severe Shock */}
      <div className="space-y-2.5 border-t border-slate-100 pt-3">
        <label className="block text-xs font-semibold tracking-wider text-slate-500 uppercase">
          Macro Regime Preset
        </label>
        <select
          value={state.presetKey}
          onChange={(e) => onSelectPreset(e.target.value as MacroPresetKey)}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-[#0F3D6E] focus:outline-none"
        >
          {Object.values(MACRO_PRESETS).map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </select>
        <p className="text-[11px] leading-relaxed text-slate-500">
          {MACRO_PRESETS[state.presetKey].description}
        </p>

        <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/80 p-2.5">
          <div className="text-xs font-semibold text-slate-800">Severe Scenario (Y1)</div>
          <div>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-600">GDP Growth</span>
              <span className="font-mono font-semibold text-slate-900">
                {state.shocks.Severe.gdp_pct.toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min={-8}
              max={4}
              step={0.1}
              value={state.shocks.Severe.gdp_pct}
              onChange={(e) => updateShock("Severe", "gdp_pct", Number(e.target.value))}
              className="mt-1 h-1.5 w-full cursor-pointer accent-[#0F3D6E]"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-600">Unemployment Rate</span>
              <span className="font-mono font-semibold text-slate-900">
                {state.shocks.Severe.unemp_pct.toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={16}
              step={0.1}
              value={state.shocks.Severe.unemp_pct}
              onChange={(e) => updateShock("Severe", "unemp_pct", Number(e.target.value))}
              className="mt-1 h-1.5 w-full cursor-pointer accent-[#0F3D6E]"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-600">House Price Index (HPI)</span>
              <span className="font-mono font-semibold text-slate-900">
                {state.shocks.Severe.hpi_pct.toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min={-18}
              max={6}
              step={0.5}
              value={state.shocks.Severe.hpi_pct}
              onChange={(e) => updateShock("Severe", "hpi_pct", Number(e.target.value))}
              className="mt-1 h-1.5 w-full cursor-pointer accent-[#0F3D6E]"
            />
          </div>
        </div>
      </div>

      {/* Basel III Capital & SICR Thresholds */}
      <div className="space-y-2.5 border-t border-slate-100 pt-3">
        <div className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
          Capital &amp; SICR Rules
        </div>
        <div>
          <div className="flex justify-between text-xs">
            <span className="text-slate-600">Initial CET1 Ratio</span>
            <span className="font-mono font-semibold text-slate-900">
              {state.initialCet1Pct.toFixed(2)}%
            </span>
          </div>
          <input
            type="range"
            min={10}
            max={22}
            step={0.25}
            value={state.initialCet1Pct}
            onChange={(e) => onChangeState({ ...state, initialCet1Pct: Number(e.target.value) })}
            className="mt-1.5 h-1.5 w-full cursor-pointer accent-[#0F3D6E]"
          />
        </div>
        <div>
          <div className="flex justify-between text-xs">
            <span className="text-slate-600">SREP / MDA Hurdle</span>
            <span className="font-mono font-semibold text-slate-900">
              {state.srepThresholdPct.toFixed(2)}%
            </span>
          </div>
          <input
            type="range"
            min={8}
            max={14}
            step={0.25}
            value={state.srepThresholdPct}
            onChange={(e) => onChangeState({ ...state, srepThresholdPct: Number(e.target.value) })}
            className="mt-1.5 h-1.5 w-full cursor-pointer accent-[#0F3D6E]"
          />
        </div>
        <div>
          <div className="flex justify-between text-xs">
            <span className="text-slate-600">SICR PD Multiplier</span>
            <span className="font-mono font-semibold text-slate-900">
              {state.sicrRatio.toFixed(2)}x
            </span>
          </div>
          <input
            type="range"
            min={1.25}
            max={3.5}
            step={0.25}
            value={state.sicrRatio}
            onChange={(e) => onChangeState({ ...state, sicrRatio: Number(e.target.value) })}
            className="mt-1.5 h-1.5 w-full cursor-pointer accent-[#0F3D6E]"
          />
        </div>
      </div>
    </aside>
  );
}
