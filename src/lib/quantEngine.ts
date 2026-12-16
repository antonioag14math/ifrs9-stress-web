import {
  clip,
  computeDeterministicFingerprint,
  createRng,
  normCdf,
  normInv,
  sampleStandardNormal,
} from "./math";
import type {
  CET1WaterfallData,
  ConvexityAnalysis,
  ConvexityPoint,
  LoanRecord,
  MacroEquilibrium,
  MacroPath,
  MacroPreset,
  MacroPresetKey,
  ScenarioResult,
  Segment,
  StageSummaryRow,
  StressedLoanRow,
  StressSimulationBundle,
  StressTestConfig,
  StressTestResult,
} from "./types";

const PROB_EPS = 1e-6;
const IRB_PD_FLOOR = 3e-4;
const CONFIDENCE_Z = normInv(0.999);
const RWA_SCALAR = 12.5;

export const SEGMENTS: Segment[] = ["mortgage", "sme_corporate", "consumer"];

export const DEFAULT_EQUILIBRIUM: MacroEquilibrium = {
  gdp_growth: 0.018,
  unemployment_rate: 0.075,
  interest_rate: 0.025,
  hpi_growth: 0.025,
};

interface SegmentBetas {
  gdp: number;
  unemployment: number;
  interest_rate: number;
  hpi: number;
}

export const SEGMENT_BETAS: Record<Segment, SegmentBetas> = {
  mortgage: { gdp: 20.0, unemployment: 12.0, interest_rate: 8.0, hpi: 10.0 },
  sme_corporate: { gdp: 30.0, unemployment: 10.0, interest_rate: 10.0, hpi: 3.0 },
  consumer: { gdp: 22.0, unemployment: 18.0, interest_rate: 6.0, hpi: 2.0 },
};

export const MACRO_PRESETS: Record<MacroPresetKey, MacroPreset> = {
  eba_severe: {
    key: "eba_severe",
    label: "EBA Severe Tail (Default)",
    description:
      "Severe European recession (-4.5% GDP, 11.5% unemployment, -10% HPI) designed to test SREP capital resilience.",
    scenarios: {
      Baseline: { weight: 50, gdp_pct: 2.1, unemp_pct: 7.4, rate_pct: 2.5, hpi_pct: 3.0 },
      Adverse: { weight: 35, gdp_pct: -2.0, unemp_pct: 9.5, rate_pct: 3.0, hpi_pct: -5.0 },
      Severe: { weight: 15, gdp_pct: -4.5, unemp_pct: 11.5, rate_pct: 3.5, hpi_pct: -10.0 },
    },
  },
  moderate_recession: {
    key: "moderate_recession",
    label: "Moderate Recession (Passing Capital)",
    description:
      "Contained cyclical downturn (-1.8% GDP, 9.3% unemployment, -4.5% HPI) with positive CET1 headroom over SREP.",
    scenarios: {
      Baseline: { weight: 50, gdp_pct: 2.0, unemp_pct: 7.4, rate_pct: 2.5, hpi_pct: 2.8 },
      Adverse: { weight: 35, gdp_pct: -0.5, unemp_pct: 8.4, rate_pct: 2.8, hpi_pct: -2.0 },
      Severe: { weight: 15, gdp_pct: -1.8, unemp_pct: 9.3, rate_pct: 3.0, hpi_pct: -4.5 },
    },
  },
  stagflation: {
    key: "stagflation",
    label: "Rate Shock & Stagflation",
    description:
      "Persistent inflation forcing 5.5% Euribor alongside stagnant GDP (-1.5%) and real-estate repricing (-8% HPI).",
    scenarios: {
      Baseline: { weight: 45, gdp_pct: 1.5, unemp_pct: 7.6, rate_pct: 3.0, hpi_pct: 1.5 },
      Adverse: { weight: 35, gdp_pct: -0.8, unemp_pct: 9.2, rate_pct: 4.5, hpi_pct: -4.0 },
      Severe: { weight: 20, gdp_pct: -1.5, unemp_pct: 10.6, rate_pct: 5.5, hpi_pct: -8.0 },
    },
  },
};

export function buildThreeYearMacroPath(
  name: string,
  weight: number,
  gdpPct: number,
  unempPct: number,
  ratePct: number,
  hpiPct: number,
  eq: MacroEquilibrium = DEFAULT_EQUILIBRIUM
): MacroPath {
  const g1 = gdpPct / 100.0;
  const u1 = unempPct / 100.0;
  const r1 = ratePct / 100.0;
  const h1 = hpiPct / 100.0;
  return {
    name,
    weight,
    gdp_growth: [g1, 0.5 * (g1 + eq.gdp_growth), eq.gdp_growth],
    unemployment_rate: [u1, 0.5 * (u1 + eq.unemployment_rate), eq.unemployment_rate],
    interest_rate: [r1, 0.5 * (r1 + eq.interest_rate), eq.interest_rate],
    hpi_growth: [h1, 0.5 * (h1 + eq.hpi_growth), eq.hpi_growth],
  };
}

export function computeSystematicFactors(
  scenario: MacroPath,
  equilibrium: MacroEquilibrium
): Record<Segment, number[]> {
  const horizon = scenario.gdp_growth.length;
  const out: Record<Segment, number[]> = {
    mortgage: new Array<number>(horizon),
    sme_corporate: new Array<number>(horizon),
    consumer: new Array<number>(horizon),
  };

  for (const seg of SEGMENTS) {
    const b = SEGMENT_BETAS[seg];
    for (let t = 0; t < horizon; t += 1) {
      const gdpDev = scenario.gdp_growth[t] - equilibrium.gdp_growth;
      const unempDev = scenario.unemployment_rate[t] - equilibrium.unemployment_rate;
      const rateDev = scenario.interest_rate[t] - equilibrium.interest_rate;
      const hpiDev = scenario.hpi_growth[t] - equilibrium.hpi_growth;
      out[seg][t] =
        b.gdp * gdpDev - b.unemployment * unempDev - b.interest_rate * rateDev + b.hpi * hpiDev;
    }
  }
  return out;
}

export function baselAssetCorrelation(pd: number, segment: Segment): number {
  const pdEff = clip(pd, IRB_PD_FLOOR, 1.0 - PROB_EPS);
  if (segment === "mortgage") {
    return 0.15;
  }
  if (segment === "sme_corporate") {
    const w = (1.0 - Math.exp(-50.0 * pdEff)) / (1.0 - Math.exp(-50.0));
    return 0.12 * w + 0.24 * (1.0 - w);
  }
  const w = (1.0 - Math.exp(-35.0 * pdEff)) / (1.0 - Math.exp(-35.0));
  return 0.03 * w + 0.16 * (1.0 - w);
}

export function maturityAdjustment(pd: number, maturityYears: number, segment: Segment): number {
  if (segment !== "sme_corporate") {
    return 1.0;
  }
  const pdEff = clip(pd, IRB_PD_FLOOR, 1.0 - PROB_EPS);
  const m = clip(maturityYears, 1.0, 5.0);
  const b = (0.11852 - 0.05478 * Math.log(pdEff)) ** 2;
  return (1.0 + (m - 2.5) * b) / (1.0 - 1.5 * b);
}

export function vasicekPitPd(pdTtc: number, zFactor: number, rho: number): number {
  const pdClipped = clip(pdTtc, PROB_EPS, 1.0 - PROB_EPS);
  return normCdf((normInv(pdClipped) - Math.sqrt(rho) * zFactor) / Math.sqrt(1.0 - rho));
}

export function fryeJacobsLgd(lgdTtc: number, pdTtc: number, pdPit: number): number {
  const lgd = clip(lgdTtc, PROB_EPS, 1.0 - PROB_EPS);
  const pdT = clip(pdTtc, PROB_EPS, 1.0 - PROB_EPS);
  const pdP = clip(pdPit, PROB_EPS, 1.0 - PROB_EPS);
  const val = normCdf(normInv(lgd) + normInv(pdP) - normInv(pdT));
  return clip(val, PROB_EPS, 1.0 - PROB_EPS);
}

export function computeLoanRwa(
  pd: number,
  lgdDownturn: number,
  ead: number,
  maturityYears: number,
  segment: Segment,
  stage: 1 | 2 | 3
): number {
  if (stage === 3) {
    return 0.0;
  }
  const pdEff = clip(pd, IRB_PD_FLOOR, 1.0 - PROB_EPS);
  const lgd = clip(lgdDownturn, 0.0, 1.0);
  const rho = baselAssetCorrelation(pdEff, segment);
  const ma = maturityAdjustment(pdEff, maturityYears, segment);
  const condPd = normCdf((normInv(pdEff) + Math.sqrt(rho) * CONFIDENCE_Z) / Math.sqrt(1.0 - rho));
  const capital = Math.max((lgd * condPd - pdEff * lgd) * ma, 0.0);
  return capital * RWA_SCALAR * ead;
}

const SEGMENT_BOUNDS: Record<
  Segment,
  {
    ead: [number, number];
    maturity: [number, number];
    pd_ttc: [number, number];
    lgd_ttc: [number, number];
    eir: [number, number];
  }
> = {
  mortgage: {
    ead: [80_000, 450_000],
    maturity: [10, 30],
    pd_ttc: [0.003, 0.025],
    lgd_ttc: [0.12, 0.25],
    eir: [0.022, 0.045],
  },
  sme_corporate: {
    ead: [50_000, 1_200_000],
    maturity: [1, 7],
    pd_ttc: [0.01, 0.06],
    lgd_ttc: [0.35, 0.5],
    eir: [0.035, 0.07],
  },
  consumer: {
    ead: [2_000, 35_000],
    maturity: [1, 5],
    pd_ttc: [0.02, 0.1],
    lgd_ttc: [0.55, 0.75],
    eir: [0.065, 0.135],
  },
};

function inferStage(dpd: number, isDefault: boolean): 1 | 2 | 3 {
  if (dpd >= 90 || isDefault) return 3;
  if (dpd >= 30) return 2;
  return 1;
}

/** Deterministic synthetic European banking portfolio matching Python Phase 2 distributions. */
export function generateEuropeanPortfolio(nLoans = 2_500, seed = 42): LoanRecord[] {
  const rng = createRng(seed);
  const loans: LoanRecord[] = new Array<LoanRecord>(nLoans);

  for (let i = 0; i < nLoans; i += 1) {
    const uSeg = rng();
    const segment: Segment =
      uSeg < 0.5 ? "mortgage" : uSeg < 0.8 ? "sme_corporate" : "consumer";
    const b = SEGMENT_BOUNDS[segment];

    const uEad = rng();
    const ead =
      Math.round(
        Math.exp(Math.log(b.ead[0]) + uEad * (Math.log(b.ead[1]) - Math.log(b.ead[0]))) * 100
      ) / 100;

    const maturityYears = b.maturity[0] + Math.floor(rng() * (b.maturity[1] - b.maturity[0] + 1));

    // Skewed Beta-like shape via product of uniforms to mimic Beta(1.8, 4.5)
    const pdShape = Math.pow(rng(), 2.1) * 0.85 + rng() * 0.15;
    const pdTtc = Math.round((b.pd_ttc[0] + (b.pd_ttc[1] - b.pd_ttc[0]) * pdShape) * 1e6) / 1e6;
    const lgdTtc = Math.round((b.lgd_ttc[0] + (b.lgd_ttc[1] - b.lgd_ttc[0]) * rng()) * 1e4) / 1e4;
    const eirBlend = clip(0.5 * pdShape + 0.5 * rng(), 0.0, 1.0);
    const eir = Math.round((b.eir[0] + (b.eir[1] - b.eir[0]) * eirBlend) * 1e5) / 1e5;

    const uCountry = rng();
    const country =
      uCountry < 0.3 ? "ES" : uCountry < 0.58 ? "DE" : uCountry < 0.82 ? "FR" : "IT";

    const uStatus = rng();
    const isDefault = uStatus < 0.025;
    const isEarly = !isDefault && uStatus < 0.09;
    const isLight = !isDefault && !isEarly && uStatus < 0.13;

    let dpd = 0;
    if (isDefault) {
      dpd = rng() < 0.85 ? 90 + Math.floor(rng() * 631) : Math.floor(rng() * 90);
    } else if (isEarly) {
      dpd = 30 + Math.floor(rng() * 60);
    } else if (isLight) {
      dpd = 1 + Math.floor(rng() * 29);
    }

    const pDet = isEarly || isDefault ? 0.65 : 0.12;
    const deteriorated = rng() < pDet;
    const rawOrig = deteriorated
      ? pdTtc / (1.8 + rng() * 2.7)
      : pdTtc * Math.exp(sampleStandardNormal(rng) * 0.15);
    const pdOrigination = Math.round(clip(rawOrig, 0.0003, 0.6) * 1e6) / 1e6;

    loans[i] = {
      loan_id: `LN${String(i + 1).padStart(7, "0")}`,
      segment,
      country,
      ead,
      pd_origination: pdOrigination,
      pd_ttc: pdTtc,
      lgd_ttc: lgdTtc,
      eir,
      maturity_years: maturityYears,
      dpd,
      is_default: isDefault,
      initial_stage: inferStage(dpd, isDefault),
    };
  }
  return loans;
}

export function computePortfolioFingerprint(loans: LoanRecord[]): string {
  const sample = loans
    .slice(0, 250)
    .map((l) => `${l.loan_id}:${l.segment}:${l.ead.toFixed(2)}:${l.pd_ttc.toFixed(5)}`)
    .join("|");
  return computeDeterministicFingerprint(`${loans.length}|${sample}`);
}

export interface CsvParseResult {
  loans: LoanRecord[];
  errors: string[];
}

const REQUIRED_CSV_COLS = [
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
] as const;

export function parseAndValidateCsv(csvText: string): CsvParseResult {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return { loans: [], errors: ["CSV file must contain a header row and at least one loan row."] };
  }

  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_CSV_COLS.filter((col) => !headers.includes(col));
  if (missing.length > 0) {
    return { loans: [], errors: [`Missing required column(s): ${missing.join(", ")}`] };
  }

  const idx = Object.fromEntries(headers.map((h, i) => [h, i])) as Record<string, number>;
  const errors: string[] = [];
  const loans: LoanRecord[] = [];
  const seenIds = new Set<string>();
  const validSegments = new Set<string>(SEGMENTS);

  for (let rowNum = 1; rowNum < lines.length; rowNum += 1) {
    const cols = lines[rowNum].split(",").map((c) => c.trim());
    if (cols.length < headers.length) {
      errors.push(`Row ${rowNum}: expected ${headers.length} columns, got ${cols.length}`);
      if (errors.length >= 15) break;
      continue;
    }

    const loanId = cols[idx.loan_id];
    const segRaw = cols[idx.segment].toLowerCase();
    const ead = Number(cols[idx.ead]);
    const pdOrig = Number(cols[idx.pd_origination]);
    const pdTtc = Number(cols[idx.pd_ttc]);
    const lgdTtc = Number(cols[idx.lgd_ttc]);
    const eir = Number(cols[idx.eir]);
    const maturity = Number(cols[idx.maturity_years]);
    const dpd = Number(cols[idx.dpd]);
    const defToken = cols[idx.is_default].toLowerCase();
    const isDefault = defToken === "true" || defToken === "1" || defToken === "yes";
    const isValidBool =
      isDefault || defToken === "false" || defToken === "0" || defToken === "no";

    if (!loanId) errors.push(`Row ${rowNum}: blank loan_id`);
    if (seenIds.has(loanId)) errors.push(`Row ${rowNum}: duplicate loan_id '${loanId}'`);
    seenIds.add(loanId);

    if (!validSegments.has(segRaw)) {
      errors.push(`Row ${rowNum}: invalid segment '${segRaw}'`);
    }
    if (!Number.isFinite(ead) || ead <= 0) errors.push(`Row ${rowNum}: ead must be > 0`);
    if (!Number.isFinite(pdOrig) || pdOrig <= 0 || pdOrig >= 1) {
      errors.push(`Row ${rowNum}: pd_origination must be in (0, 1)`);
    }
    if (!Number.isFinite(pdTtc) || pdTtc <= 0 || pdTtc >= 1) {
      errors.push(`Row ${rowNum}: pd_ttc must be in (0, 1)`);
    }
    if (!Number.isFinite(lgdTtc) || lgdTtc <= 0 || lgdTtc >= 1) {
      errors.push(`Row ${rowNum}: lgd_ttc must be in (0, 1)`);
    }
    if (!Number.isFinite(eir) || eir < 0) errors.push(`Row ${rowNum}: eir must be >= 0`);
    if (!Number.isFinite(maturity) || maturity <= 0) {
      errors.push(`Row ${rowNum}: maturity_years must be > 0`);
    }
    if (!Number.isFinite(dpd) || dpd < 0) errors.push(`Row ${rowNum}: dpd must be >= 0`);
    if (!isValidBool) errors.push(`Row ${rowNum}: is_default must be boolean`);

    if (errors.length >= 15) break;

    const country =
      idx.country !== undefined && cols[idx.country]
        ? cols[idx.country].toUpperCase()
        : "UNKNOWN";
    const stageRaw =
      idx.initial_stage !== undefined && cols[idx.initial_stage]
        ? Number(cols[idx.initial_stage])
        : NaN;
    const initialStage: 1 | 2 | 3 =
      stageRaw === 1 || stageRaw === 2 || stageRaw === 3
        ? stageRaw
        : inferStage(dpd, isDefault);

    loans.push({
      loan_id: loanId,
      segment: segRaw as Segment,
      country,
      ead,
      pd_origination: pdOrig,
      pd_ttc: pdTtc,
      lgd_ttc: lgdTtc,
      eir,
      maturity_years: maturity,
      dpd: Math.round(dpd),
      is_default: isDefault,
      initial_stage: initialStage,
    });
  }

  return errors.length > 0 ? { loans: [], errors } : { loans, errors: [] };
}

interface InternalScenarioDetail {
  result: ScenarioResult;
  totalRwa: number;
  stageSummary: StageSummaryRow[];
  loanRows: StressedLoanRow[];
}

function evaluateScenario(
  loans: LoanRecord[],
  scenario: MacroPath,
  config: StressTestConfig,
  includeLoanRows: boolean
): InternalScenarioDetail {
  const factors = computeSystematicFactors(scenario, config.equilibrium);
  const horizon = scenario.gdp_growth.length;

  let totalEcl = 0;
  let totalRwa = 0;
  let totalEad = 0;

  const eclBySegment: Record<Segment, number> = {
    mortgage: 0,
    sme_corporate: 0,
    consumer: 0,
  };
  const migCounts: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const stageCounts = [0, 0, 0];
  const stageEad = [0, 0, 0];
  const stageEcl = [0, 0, 0];
  const loanRows: StressedLoanRow[] = includeLoanRows ? new Array<StressedLoanRow>(loans.length) : [];

  for (let i = 0; i < loans.length; i += 1) {
    const loan = loans[i];
    const zPath = factors[loan.segment];
    const rho = baselAssetCorrelation(loan.pd_ttc, loan.segment);

    const pdPit1 = vasicekPitPd(loan.pd_ttc, zPath[0], rho);
    const lgdPit1 = fryeJacobsLgd(loan.lgd_ttc, loan.pd_ttc, pdPit1);

    let stage: 1 | 2 | 3 = 1;
    if (loan.dpd >= 90 || loan.is_default) {
      stage = 3;
    } else {
      const pdRatio = pdPit1 / Math.max(loan.pd_origination, PROB_EPS);
      if (
        loan.dpd >= 30 ||
        pdRatio >= config.sicr_pd_ratio ||
        pdPit1 - loan.pd_origination >= config.sicr_pd_abs_diff
      ) {
        stage = 2;
      }
    }

    let ecl = 0;
    if (stage === 3) {
      ecl = lgdPit1 * loan.ead;
    } else if (stage === 1) {
      ecl = (pdPit1 * lgdPit1 * loan.ead) / (1.0 + loan.eir);
    } else {
      const tCap = Math.min(Math.ceil(loan.maturity_years), horizon);
      let survival = 1.0;
      for (let t = 1; t <= tCap; t += 1) {
        const pdT = t === 1 ? pdPit1 : vasicekPitPd(loan.pd_ttc, zPath[t - 1], rho);
        const lgdT = t === 1 ? lgdPit1 : fryeJacobsLgd(loan.lgd_ttc, loan.pd_ttc, pdT);
        const eadT = loan.ead * Math.max(1.0 - (t - 1) / loan.maturity_years, 0.0);
        ecl += (survival * pdT * lgdT * eadT) / Math.pow(1.0 + loan.eir, t);
        survival *= 1.0 - pdT;
      }
    }

    const rwa = computeLoanRwa(pdPit1, lgdPit1, loan.ead, loan.maturity_years, loan.segment, stage);

    totalEcl += ecl;
    totalRwa += rwa;
    totalEad += loan.ead;
    eclBySegment[loan.segment] += ecl;
    migCounts[loan.initial_stage - 1][stage - 1] += 1;
    stageCounts[stage - 1] += 1;
    stageEad[stage - 1] += loan.ead;
    stageEcl[stage - 1] += ecl;

    if (includeLoanRows) {
      loanRows[i] = {
        loan_id: loan.loan_id,
        segment: loan.segment,
        country: loan.country,
        ead_eur: loan.ead,
        pd_ttc: loan.pd_ttc,
        lgd_ttc: loan.lgd_ttc,
        dpd: loan.dpd,
        initial_stage: loan.initial_stage,
        stressed_stage: stage,
        pd_pit_1: pdPit1,
        lgd_pit_1: lgdPit1,
        stressed_ecl_eur: ecl,
      };
    }
  }

  const migrationMatrix = migCounts.map((row) => {
    const rowSum = row[0] + row[1] + row[2];
    return rowSum > 0 ? [row[0] / rowSum, row[1] / rowSum, row[2] / rowSum] : [0, 0, 0];
  });

  const stageNames: Array<"Stage 1" | "Stage 2" | "Stage 3"> = ["Stage 1", "Stage 2", "Stage 3"];
  const stageSummary: StageSummaryRow[] = stageNames.map((label, sIdx) => ({
    stage: label,
    loan_count: stageCounts[sIdx],
    ead_eur: stageEad[sIdx],
    ead_share: totalEad > 0 ? stageEad[sIdx] / totalEad : 0,
    ecl_eur: stageEcl[sIdx],
    ecl_share: totalEcl > 0 ? stageEcl[sIdx] / totalEcl : 0,
    coverage_ratio: stageEad[sIdx] > 0 ? stageEcl[sIdx] / stageEad[sIdx] : 0,
  }));

  return {
    result: {
      name: scenario.name,
      weight: scenario.weight,
      ecl: totalEcl,
      ecl_by_segment: eclBySegment,
      migration_matrix: migrationMatrix,
    },
    totalRwa,
    stageSummary,
    loanRows,
  };
}

function interpolateLinear(x: number, xs: number[], ys: number[]): number {
  if (xs.length === 0) return 0;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  for (let i = 0; i < xs.length - 1; i += 1) {
    if (x >= xs[i] && x <= xs[i + 1]) {
      const t = (x - xs[i]) / Math.max(xs[i + 1] - xs[i], 1e-12);
      return ys[i] + t * (ys[i + 1] - ys[i]);
    }
  }
  return ys[ys.length - 1];
}

export function computeConvexityAnalysis(
  loans: LoanRecord[],
  config: StressTestConfig
): ConvexityAnalysis {
  const sampleSize = Math.min(loans.length, 600);
  const stride = Math.max(1, Math.floor(loans.length / sampleSize));
  const sample: LoanRecord[] = [];
  for (let i = 0; i < loans.length && sample.length < sampleSize; i += stride) {
    sample.push(loans[i]);
  }
  const scale = sample.length > 0 ? loans.length / sample.length : 1;
  const horizon = config.scenarios[0]?.gdp_growth.length ?? 3;
  const eq = config.equilibrium;

  const steps = 13;
  const deltaMin = -0.04;
  const deltaMax = 0.03;
  const curve: ConvexityPoint[] = [];

  for (let k = 0; k < steps; k += 1) {
    const delta = deltaMin + ((deltaMax - deltaMin) * k) / (steps - 1);
    const path: MacroPath = {
      name: `shock_${k}`,
      weight: 1.0,
      gdp_growth: new Array<number>(horizon).fill(eq.gdp_growth + delta),
      unemployment_rate: new Array<number>(horizon).fill(eq.unemployment_rate - delta),
      interest_rate: new Array<number>(horizon).fill(eq.interest_rate - delta),
      hpi_growth: new Array<number>(horizon).fill(eq.hpi_growth + delta),
    };
    const factors = computeSystematicFactors(path, eq);
    const meanZ =
      (factors.mortgage[0] + factors.sme_corporate[0] + factors.consumer[0]) / 3.0;
    const detail = evaluateScenario(sample, path, config, false);
    curve.push({
      macro_delta: delta,
      mean_z: meanZ,
      ecl_eur: detail.result.ecl * scale,
    });
  }

  curve.sort((a, b) => a.mean_z - b.mean_z);
  const zs = curve.map((c) => c.mean_z);
  const ecls = curve.map((c) => c.ecl_eur);

  const zMaxSym = Math.min(Math.abs(zs[0]), Math.abs(zs[zs.length - 1]));
  const zBand = Math.round(clip(zMaxSym * 0.8, 0.5, 1.5) * 100) / 100;
  const eqEcl = interpolateLinear(0.0, zs, ecls);
  const negEcl = interpolateLinear(-zBand, zs, ecls);
  const posEcl = interpolateLinear(zBand, zs, ecls);
  const symWeighted = 0.5 * (negEcl + posEcl);

  return {
    curve,
    z_band: zBand,
    equilibrium_ecl: eqEcl,
    symmetric_weighted_ecl: symWeighted,
    jensen_uplift: symWeighted - eqEcl,
  };
}

export function runStressTestLocal(
  loans: LoanRecord[],
  config: StressTestConfig
): StressSimulationBundle {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const totalEad = loans.reduce((acc, l) => acc + l.ead, 0);

  const details = config.scenarios.map((scenario) =>
    evaluateScenario(loans, scenario, config, false)
  );

  const baseIdx = Math.max(
    0,
    config.scenarios.findIndex((s) => s.name.trim().toLowerCase() === "baseline")
  );
  const baselineEcl = details[baseIdx].result.ecl;
  const baselineRwa = details[baseIdx].totalRwa;

  const weightedEcl = details.reduce(
    (acc, d) => acc + d.result.weight * d.result.ecl,
    0
  );

  let worstIdx = 0;
  for (let i = 1; i < details.length; i += 1) {
    if (details[i].result.ecl > details[worstIdx].result.ecl) {
      worstIdx = i;
    }
  }

  const cap = config.capital;
  let bindingRwa = cap.initial_rwa;
  let bindingCet1 = cap.initial_cet1;
  let bindingRatio = Number.POSITIVE_INFINITY;
  let bindingDeltaEcl = 0;

  for (let i = 0; i < details.length; i += 1) {
    const stressedRwa = cap.initial_rwa + Math.max(details[i].totalRwa - baselineRwa, 0);
    const deltaEcl = Math.max(details[i].result.ecl - baselineEcl, 0);
    const stressedCet1 = cap.initial_cet1 - deltaEcl * (1.0 - cap.tax_rate);
    const ratio = stressedCet1 / stressedRwa;
    if (ratio < bindingRatio) {
      bindingRatio = ratio;
      bindingRwa = stressedRwa;
      bindingCet1 = stressedCet1;
      bindingDeltaEcl = deltaEcl;
    }
  }

  const result: StressTestResult = {
    scenarios: details.map((d) => d.result),
    weighted_ecl: weightedEcl,
    baseline_ecl: baselineEcl,
    convexity_uplift: weightedEcl - baselineEcl,
    stressed_rwa: bindingRwa,
    stressed_cet1_ratio: bindingRatio,
    srep_breached: bindingRatio < cap.srep_threshold,
  };

  const worstDetailWithLoans = evaluateScenario(
    loans,
    config.scenarios[worstIdx],
    config,
    true
  );
  const topLoans = worstDetailWithLoans.loanRows
    .sort((a, b) => b.stressed_ecl_eur - a.stressed_ecl_eur)
    .slice(0, 300);

  const stageSummaries: Record<string, StageSummaryRow[]> = {};
  for (const d of details) {
    stageSummaries[d.result.name] = d.stageSummary;
  }

  const initialRatio = cap.initial_cet1 / cap.initial_rwa;
  const afterEclRatio = bindingCet1 / cap.initial_rwa;
  const waterfall: CET1WaterfallData = {
    initial_ratio: initialRatio,
    ecl_impact: afterEclRatio - initialRatio,
    rwa_impact: bindingRatio - afterEclRatio,
    stressed_ratio: bindingRatio,
    srep_threshold: cap.srep_threshold,
    stressed_cet1_eur: bindingCet1,
    delta_ecl_eur: bindingDeltaEcl,
  };

  const convexity = computeConvexityAnalysis(loans, config);
  const elapsedMs = Math.round(
    (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0
  );

  return {
    engine_mode: "client_quant",
    run_id: null,
    n_loans: loans.length,
    total_ead: totalEad,
    portfolio_hash: computePortfolioFingerprint(loans),
    config,
    result,
    worst_scenario_name: details[worstIdx].result.name,
    stage_summaries: stageSummaries,
    waterfall,
    convexity,
    top_loans: topLoans,
    elapsed_ms: elapsedMs,
  };
}
