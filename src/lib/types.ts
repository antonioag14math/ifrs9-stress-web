export type Segment = "mortgage" | "sme_corporate" | "consumer";

export type EngineMode = "live_api" | "client_quant";

export type MacroPresetKey = "eba_severe" | "moderate_recession" | "stagflation";

export interface MacroPath {
  name: string;
  weight: number;
  gdp_growth: number[];
  unemployment_rate: number[];
  interest_rate: number[];
  hpi_growth: number[];
}

export interface MacroEquilibrium {
  gdp_growth: number;
  unemployment_rate: number;
  interest_rate: number;
  hpi_growth: number;
}

export interface CapitalConfig {
  initial_cet1: number;
  initial_rwa: number;
  tax_rate: number;
  srep_threshold: number;
}

export interface StressTestConfig {
  scenarios: MacroPath[];
  equilibrium: MacroEquilibrium;
  capital: CapitalConfig;
  sicr_pd_ratio: number;
  sicr_pd_abs_diff: number;
}

export interface ScenarioResult {
  name: string;
  weight: number;
  ecl: number;
  ecl_by_segment: Record<Segment, number>;
  migration_matrix: number[][];
}

export interface StressTestResult {
  scenarios: ScenarioResult[];
  weighted_ecl: number;
  baseline_ecl: number;
  convexity_uplift: number;
  stressed_rwa: number;
  stressed_cet1_ratio: number;
  srep_breached: boolean;
}

export interface LoanRecord {
  loan_id: string;
  segment: Segment;
  country: string;
  ead: number;
  pd_origination: number;
  pd_ttc: number;
  lgd_ttc: number;
  eir: number;
  maturity_years: number;
  dpd: number;
  is_default: boolean;
  initial_stage: 1 | 2 | 3;
}

export interface StressedLoanRow {
  loan_id: string;
  segment: Segment;
  country: string;
  ead_eur: number;
  pd_ttc: number;
  lgd_ttc: number;
  dpd: number;
  initial_stage: 1 | 2 | 3;
  stressed_stage: 1 | 2 | 3;
  pd_pit_1: number;
  lgd_pit_1: number;
  stressed_ecl_eur: number;
}

export interface StageSummaryRow {
  stage: "Stage 1" | "Stage 2" | "Stage 3";
  loan_count: number;
  ead_eur: number;
  ead_share: number;
  ecl_eur: number;
  ecl_share: number;
  coverage_ratio: number;
}

export interface CET1WaterfallData {
  initial_ratio: number;
  ecl_impact: number;
  rwa_impact: number;
  stressed_ratio: number;
  srep_threshold: number;
  stressed_cet1_eur: number;
  delta_ecl_eur: number;
}

export interface ConvexityPoint {
  macro_delta: number;
  mean_z: number;
  ecl_eur: number;
}

export interface ConvexityAnalysis {
  curve: ConvexityPoint[];
  z_band: number;
  equilibrium_ecl: number;
  symmetric_weighted_ecl: number;
  jensen_uplift: number;
}

export interface StressSimulationBundle {
  engine_mode: EngineMode;
  run_id: string | null;
  n_loans: number;
  total_ead: number;
  portfolio_hash: string;
  config: StressTestConfig;
  result: StressTestResult;
  worst_scenario_name: string;
  stage_summaries: Record<string, StageSummaryRow[]>;
  waterfall: CET1WaterfallData;
  convexity: ConvexityAnalysis;
  top_loans: StressedLoanRow[];
  elapsed_ms: number;
}

export interface AuditRunSummary {
  run_id: string;
  created_at_utc: string;
  portfolio_hash: string;
  n_loans: number;
  total_ead: number;
  weighted_ecl: number;
  baseline_ecl: number;
  convexity_uplift: number;
  worst_scenario_name: string;
  worst_scenario_ecl: number;
  stressed_rwa: number;
  stressed_cet1_ratio: number;
  srep_threshold: number;
  srep_breached: boolean;
  source: EngineMode;
}

export interface ScenarioShockInputs {
  weight: number;
  gdp_pct: number;
  unemp_pct: number;
  rate_pct: number;
  hpi_pct: number;
}

export interface MacroPreset {
  key: MacroPresetKey;
  label: string;
  description: string;
  scenarios: Record<"Baseline" | "Adverse" | "Severe", ScenarioShockInputs>;
}
