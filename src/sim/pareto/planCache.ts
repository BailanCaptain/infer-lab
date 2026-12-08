import {
  type DeployPlanInput,
  type DeployPlanReport,
  evaluateDeployPlan,
} from "../modelspec/deployCalculator";
import type { AscendCalcCardSpec } from "../modelspec/deployCards";
import { getCardMaxRanksPerNode } from "../modelspec/deployCards";
import {
  evaluatePdDeployPlan,
  type PdDeployPlanInput,
  type PdDeployPlanReport,
} from "../modelspec/pdDeployCalculator";

const MAX_DEPLOY_CACHE = 512;
const MAX_PD_CACHE = 256;

const deployPlanCache = new Map<string, DeployPlanReport>();
const pdBasePlanCache = new Map<string, PdDeployPlanReport>();

function lruGet<V>(cache: Map<string, V>, key: string): V | undefined {
  const hit = cache.get(key);
  if (hit === undefined) return undefined;
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

function lruSet<V>(cache: Map<string, V>, key: string, value: V, limit: number): void {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  if (cache.size > limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

export function clearParetoSolverCache(): void {
  deployPlanCache.clear();
  pdBasePlanCache.clear();
}

export function cachedEvaluateDeployPlan(cacheKey: string | null, input: DeployPlanInput): DeployPlanReport {
  if (cacheKey) {
    const hit = lruGet(deployPlanCache, cacheKey);
    if (hit) return hit;
  }
  const report = evaluateDeployPlan(input);
  if (cacheKey) {
    lruSet(deployPlanCache, cacheKey, report, MAX_DEPLOY_CACHE);
  }
  return report;
}

export function cachedEvaluatePdBasePlan(
  cacheKey: string | null,
  input: PdDeployPlanInput,
): PdDeployPlanReport {
  if (cacheKey) {
    const hit = lruGet(pdBasePlanCache, cacheKey);
    if (hit) return hit;
  }
  const report = evaluatePdDeployPlan(input);
  if (cacheKey) {
    lruSet(pdBasePlanCache, cacheKey, report, MAX_PD_CACHE);
  }
  return report;
}

/**
 * Projects a validated `1P1D` `PdDeployPlanReport` cleanly to any `mPnD` instance split
 * sharing the exact same Prefill & Decode per-instance HBM budgets, cross-pool checks,
 * and KV handoff payload accounting.
 */
export function scalePdReportClusterTotals(
  base: PdDeployPlanReport,
  prefillInstances: number,
  decodeInstances: number,
  card: AscendCalcCardSpec,
): PdDeployPlanReport {
  if (
    base.clusterTotals.prefillInstances === prefillInstances &&
    base.clusterTotals.decodeInstances === decodeInstances
  ) {
    return base;
  }
  const pRanksPerInst = base.clusterTotals.prefillRanksPerInstance;
  const dRanksPerInst = base.clusterTotals.decodeRanksPerInstance;
  const maxRanksPerNode = getCardMaxRanksPerNode(card.id);
  const pNodesPerInst = Math.ceil(pRanksPerInst / maxRanksPerNode);
  const dNodesPerInst = Math.ceil(dRanksPerInst / maxRanksPerNode);
  const pTotalRanks = pRanksPerInst * prefillInstances;
  const dTotalRanks = dRanksPerInst * decodeInstances;
  const pTotalPhys = Math.ceil(pTotalRanks / card.diesPerPhysicalCard);
  const dTotalPhys = Math.ceil(dTotalRanks / card.diesPerPhysicalCard);
  const pTotalNodes = Math.ceil(pTotalRanks / maxRanksPerNode);
  const dTotalNodes = Math.ceil(dTotalRanks / maxRanksPerNode);

  return {
    ...base,
    clusterTotals: {
      ...base.clusterTotals,
      prefillInstances,
      decodeInstances,
      prefillNodesPerInstance: pNodesPerInst,
      decodeNodesPerInstance: dNodesPerInst,
      prefillTotalRanks: pTotalRanks,
      decodeTotalRanks: dTotalRanks,
      prefillTotalPhysicalCards: pTotalPhys,
      decodeTotalPhysicalCards: dTotalPhys,
      prefillTotalNodes: pTotalNodes,
      decodeTotalNodes: dTotalNodes,
      totalRanks: pTotalRanks + dTotalRanks,
      totalPhysicalCards: pTotalPhys + dTotalPhys,
      totalNodes: pTotalNodes + dTotalNodes,
    },
  };
}
