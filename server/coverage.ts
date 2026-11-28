import { z } from "zod";
import type { GapSignal } from "../scripts/wiki/gap-ledger";
import {
  citationCheck,
  citationProse,
  extractRenderedHastText,
  parseCitationMarkdownAst,
} from "../src/content/wiki/retrieve";

export const COVERAGE_REPORT_INSTRUCTION =
  '回答末尾必须附上隐藏的结构化覆盖状态：<!-- wiki-coverage: {"satisfied":true,"reason":"依据"} -->。satisfied 为 true 表示所问版本与结论有足够本库证据，false 表示材料不足，null 表示无法判明；正文保持自然语言。联网得来的新结论不算已收录。reason 说明范围，不能只凭检索分数判断。';
const reportSchema = z
  .object({ satisfied: z.boolean().nullable(), reason: z.string().trim().min(1).max(2000) })
  .strict();
const legacyUncertainty =
  /(?:现有|已有|当前|所给|本库|库内|这些).{0,12}(?:材料|资料|证据|信息).{0,12}(?:不足|不够|无法|不能)|(?:无法|不能).{0,10}(?:已有|现有|当前|本库).{0,10}(?:判断|确定|确认)/;

function stripUnusedFootnotesForMarker(text: string): string {
  const ast = parseCitationMarkdownAst(text);
  type AstNode = {
    type?: string;
    identifier?: string;
    children?: unknown[];
    position?: { start?: { offset?: number }; end?: { offset?: number } };
  };
  const rootRefs = new Set<string>();
  const firstDefById = new Map<string, { start: number; end: number; refs: Set<string> }>();
  const allDefs: { id: string; start: number; end: number; isDuplicate: boolean }[] = [];

  const collectRefsInSubtree = (node: AstNode, target: Set<string>) => {
    if (node.type === "footnoteReference" && typeof node.identifier === "string") {
      target.add(node.identifier.toLowerCase());
    }
    for (const child of (node.children as AstNode[] | undefined) ?? []) {
      if (child.type !== "footnoteDefinition") collectRefsInSubtree(child, target);
    }
  };

  const walk = (node: AstNode, insideDef: boolean) => {
    if (node.type === "footnoteDefinition" && typeof node.identifier === "string") {
      const id = node.identifier.toLowerCase();
      const start = node.position?.start?.offset;
      const end = node.position?.end?.offset;
      const isDuplicate = firstDefById.has(id);
      if (typeof start === "number" && typeof end === "number" && end > start) {
        allDefs.push({ id, start, end, isDuplicate });
        if (!isDuplicate) {
          const refs = new Set<string>();
          collectRefsInSubtree(node, refs);
          firstDefById.set(id, { start, end, refs });
        }
      }
      for (const child of (node.children as AstNode[] | undefined) ?? []) {
        if (child.type === "footnoteDefinition") walk(child, true);
      }
      return;
    }
    if (!insideDef && node.type === "footnoteReference" && typeof node.identifier === "string") {
      rootRefs.add(node.identifier.toLowerCase());
    }
    for (const child of (node.children as AstNode[] | undefined) ?? []) walk(child, insideDef);
  };
  walk(ast as unknown as AstNode, false);

  if (!allDefs.length) return text;
  const reachable = new Set<string>();
  const queue = [...rootRefs];
  while (queue.length > 0) {
    const cur = queue.pop()!;
    if (reachable.has(cur)) continue;
    const def = firstDefById.get(cur);
    if (!def) continue;
    reachable.add(cur);
    for (const childId of def.refs) {
      if (!reachable.has(childId)) queue.push(childId);
    }
  }
  const dropRanges = allDefs
    .filter((d) => d.isDuplicate || !reachable.has(d.id))
    .sort((a, b) => a.start - b.start);
  if (!dropRanges.length) return text;
  let out = "";
  let cursor = 0;
  for (const r of dropRanges) {
    if (r.start < cursor) continue;
    out += text.slice(cursor, r.start);
    cursor = r.end;
  }
  out += text.slice(cursor);
  return out;
}

/** These are observations, not the budgeted satisfied/classification decision from F004 AC3. */
export function coverageSignals(answer: string, tools: { name: string; target?: string }[]): GapSignal[] {
  const signals: GapSignal[] = [];
  const markerSource = citationProse(stripUnusedFootnotesForMarker(answer));
  const visibleProse = extractRenderedHastText(answer);
  const marker = /<!--\s*wiki-coverage:\s*(\{[^\n]*\})\s*-->\s*$/.exec(markerSource);
  let report: z.infer<typeof reportSchema> | undefined;
  if (marker) {
    try {
      report = reportSchema.parse(JSON.parse(marker[1]!));
    } catch {
      report = { satisfied: null, reason: "覆盖状态格式无效，需要核对" };
    }
  }
  if (
    (report && report.satisfied !== true) ||
    citationCheck(answer).selfDeclaredUncovered ||
    (!report && legacyUncertainty.test(visibleProse))
  )
    signals.push({
      kind: "agent-uncovered",
      reason: report
        ? `模型覆盖状态 ${report.satisfied}：${report.reason}；仍需独立分类核对。`.slice(0, 2000)
        : "问答模型自述材料不足；尚未独立判定是否缺知识、漏检或版本过期。",
    });
  for (const tool of tools) {
    if (tool.name !== "WebFetch" && tool.name !== "WebSearch") continue;
    const signal: GapSignal = {
      kind: "web-attempt",
      tool: tool.name,
      reason: "模型发起联网工具调用；未核实访问成功、来源性质或知识库是否缺失。",
      ...(tool.target ? { target: tool.target.slice(0, 8000) } : {}),
    };
    if (!signals.some((prior) => JSON.stringify(prior) === JSON.stringify(signal))) signals.push(signal);
    if (signals.length >= 21) break;
  }
  return signals;
}
