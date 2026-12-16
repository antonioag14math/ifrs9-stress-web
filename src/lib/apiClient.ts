import { runStressTestLocal } from "./quantEngine";
import type {
  AuditRunSummary,
  EngineMode,
  LoanRecord,
  StressSimulationBundle,
  StressTestConfig,
  StressTestResult,
} from "./types";

const AUDIT_STORAGE_KEY = "ifrs9_stress_web_audit_runs_v1";

export function getConfiguredApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL ?? "";
  return raw.trim().replace(/\/+$/, "");
}

export async function checkApiHealth(baseUrl = getConfiguredApiBaseUrl()): Promise<boolean> {
  if (!baseUrl) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { status?: string };
    return body.status === "ok";
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

interface ApiRunResponse {
  run_id: string | null;
  n_loans: number;
  total_ead: number;
  result: StressTestResult;
}

/**
 * Executes a stress test via Live FastAPI if available and enabled, enriching the
 * response with client-side loan-level & convexity analytics. Falls back seamlessly
 * to the deterministic TypeScript quant core when offline (e.g. static Vercel demo).
 */
export async function runStressTestHybrid(params: {
  loans: LoanRecord[];
  nLoans: number;
  seed: number;
  config: StressTestConfig;
  preferLiveApi: boolean;
  isCustomCsv: boolean;
  rawCsvFile?: File | null;
  persistAudit?: boolean;
}): Promise<StressSimulationBundle> {
  const localBundle = runStressTestLocal(params.loans, params.config);
  const baseUrl = getConfiguredApiBaseUrl();

  if (!params.preferLiveApi || !baseUrl) {
    return localBundle;
  }

  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  try {
    let response: Response;
    if (params.isCustomCsv && params.rawCsvFile) {
      const form = new FormData();
      form.append("file", params.rawCsvFile);
      form.append("config_json", JSON.stringify(params.config));
      form.append("persist_audit", String(params.persistAudit ?? false));
      response = await fetch(`${baseUrl}/api/v1/stress-test/upload-csv`, {
        method: "POST",
        body: form,
      });
    } else {
      response = await fetch(`${baseUrl}/api/v1/stress-test/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          n_loans: params.nLoans,
          seed: params.seed,
          config: params.config,
          persist_audit: params.persistAudit ?? false,
        }),
      });
    }

    if (!response.ok) {
      return localBundle;
    }

    const apiData = (await response.json()) as ApiRunResponse;
    const elapsedMs = Math.round(
      (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0
    );

    const worstScenario = apiData.result.scenarios.reduce((acc, s) =>
      s.ecl > acc.ecl ? s : acc
    );
    const cap = params.config.capital;
    const deltaEcl = Math.max(worstScenario.ecl - apiData.result.baseline_ecl, 0);
    const stressedCet1 = cap.initial_cet1 - deltaEcl * (1.0 - cap.tax_rate);
    const initialRatio = cap.initial_cet1 / cap.initial_rwa;
    const afterEclRatio = stressedCet1 / cap.initial_rwa;

    return {
      ...localBundle,
      engine_mode: "live_api",
      run_id: apiData.run_id,
      n_loans: apiData.n_loans,
      total_ead: apiData.total_ead,
      result: apiData.result,
      worst_scenario_name: worstScenario.name,
      waterfall: {
        initial_ratio: initialRatio,
        ecl_impact: afterEclRatio - initialRatio,
        rwa_impact: apiData.result.stressed_cet1_ratio - afterEclRatio,
        stressed_ratio: apiData.result.stressed_cet1_ratio,
        srep_threshold: cap.srep_threshold,
        stressed_cet1_eur: stressedCet1,
        delta_ecl_eur: deltaEcl,
      },
      elapsed_ms: elapsedMs,
    };
  } catch {
    return localBundle;
  }
}

export function loadLocalAuditRuns(): AuditRunSummary[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AuditRunSummary[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalAuditRun(bundle: StressSimulationBundle): AuditRunSummary {
  const worst = bundle.result.scenarios.reduce((acc, s) => (s.ecl > acc.ecl ? s : acc));
  const runId =
    bundle.run_id ??
    (typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `run-${Date.now()}`);

  const record: AuditRunSummary = {
    run_id: runId,
    created_at_utc: new Date().toISOString(),
    portfolio_hash: bundle.portfolio_hash,
    n_loans: bundle.n_loans,
    total_ead: bundle.total_ead,
    weighted_ecl: bundle.result.weighted_ecl,
    baseline_ecl: bundle.result.baseline_ecl,
    convexity_uplift: bundle.result.convexity_uplift,
    worst_scenario_name: worst.name,
    worst_scenario_ecl: worst.ecl,
    stressed_rwa: bundle.result.stressed_rwa,
    stressed_cet1_ratio: bundle.result.stressed_cet1_ratio,
    srep_threshold: bundle.config.capital.srep_threshold,
    srep_breached: bundle.result.srep_breached,
    source: bundle.engine_mode,
  };

  if (typeof window !== "undefined") {
    const existing = loadLocalAuditRuns().filter((r) => r.run_id !== record.run_id);
    const updated = [record, ...existing].slice(0, 50);
    window.localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(updated));
  }
  return record;
}

export async function fetchAuditRunsHybrid(preferLiveApi: boolean): Promise<AuditRunSummary[]> {
  const localRuns = loadLocalAuditRuns();
  const baseUrl = getConfiguredApiBaseUrl();
  if (!preferLiveApi || !baseUrl) {
    return localRuns;
  }

  try {
    const res = await fetch(`${baseUrl}/api/v1/audit/runs?limit=50`, { cache: "no-store" });
    if (!res.ok) return localRuns;
    const body = (await res.json()) as { runs?: Array<Omit<AuditRunSummary, "source">> };
    const apiRuns: AuditRunSummary[] = (body.runs ?? []).map((r) => ({
      ...r,
      source: "live_api" as EngineMode,
    }));
    const apiIds = new Set(apiRuns.map((r) => r.run_id));
    return [...apiRuns, ...localRuns.filter((r) => !apiIds.has(r.run_id))];
  } catch {
    return localRuns;
  }
}

export async function exportReportViaApi(
  format: "pdf" | "xlsx",
  nLoans: number,
  seed: number,
  config: StressTestConfig
): Promise<Blob | null> {
  const baseUrl = getConfiguredApiBaseUrl();
  if (!baseUrl) return null;
  try {
    const res = await fetch(`${baseUrl}/api/v1/reports/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        format,
        n_loans: nLoans,
        seed,
        config,
        persist_audit: false,
      }),
    });
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
