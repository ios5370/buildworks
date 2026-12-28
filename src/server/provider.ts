import type { ProviderConfig } from '../engine/types';

export interface ProviderStatus {
  hasKey: boolean;
  keySource: string | null;
  provider: ProviderConfig['provider'];
  baseUrl: string;
  model: string;
  enabled: boolean;
  maxOutputTokens: number;
  temperature: number;
  note: string;
}

let storedKeyResolver: (() => string | undefined) | undefined;
/** Server wiring hook: resolve a backend-only stored credential (Windows DPAPI) when no env key is set. */
export function configureStoredProviderKey(resolver: (() => string | undefined) | undefined): void { storedKeyResolver = resolver; }

/** Detect the API key by presence only. The value never leaves this module. */
function resolveKey(config: ProviderConfig): { key?: string; source?: string } {
  const candidates: Array<[string, string | undefined]> = config.provider === 'deepseek'
    ? [['DEEPSEEK_API_KEY', process.env.DEEPSEEK_API_KEY], ['BUILDWORKS_API_KEY', process.env.BUILDWORKS_API_KEY], ['OPENAI_API_KEY', process.env.OPENAI_API_KEY]]
    : [['BUILDWORKS_API_KEY', process.env.BUILDWORKS_API_KEY], ['OPENAI_API_KEY', process.env.OPENAI_API_KEY], ['DEEPSEEK_API_KEY', process.env.DEEPSEEK_API_KEY]];
  for (const [name, val] of candidates) {
    if (val && val.trim()) return { key: val.trim(), source: name };
  }
  try {
    const stored = storedKeyResolver?.();
    if (stored && stored.trim()) return { key: stored.trim(), source: 'Windows DPAPI stored credential (backend-only data file)' };
  } catch { /* stored credential unavailable: stay key-free */ }
  return {};
}

export function providerStatus(config: ProviderConfig): ProviderStatus {
  const { key, source } = resolveKey(config);
  return {
    hasKey: !!key,
    keySource: source ?? null,
    provider: config.provider,
    baseUrl: config.baseUrl,
    model: config.model,
    enabled: config.enabled,
    maxOutputTokens: config.maxOutputTokens,
    temperature: config.temperature,
    note: key
      ? `API key detected via ${source} (value never displayed, returned to the browser or logged).`
      : 'No provider API key detected. Enter a key in these settings (stored backend-only with Windows DPAPI) or set DEEPSEEK_API_KEY / BUILDWORKS_API_KEY / OPENAI_API_KEY in the server environment before starting BuildWorks. The app remains fully usable with the limited key-free local parser and structured editor.',
  };
}

function endpoint(baseUrl: string): string {
  const b = baseUrl.replace(/\/+$/, '');
  return b.endsWith('/chat/completions') ? b : `${b}/chat/completions`;
}

function safeError(body: string): string {
  // Keep errors readable and never echo credentials; cap length.
  let msg = body;
  try {
    const j = JSON.parse(body);
    msg = j?.error?.message || j?.message || body;
  } catch {
    /* not JSON */
  }
  return String(msg).replace(/sk-[A-Za-z0-9_-]+/g, 'sk-***').replace(/Bearer\s+\S+/gi, 'Bearer ***').slice(0, 400);
}

async function callChat(config: ProviderConfig, apiKey: string, body: Record<string, unknown>, timeoutMs = 60000): Promise<{ ok: boolean; json?: any; status?: number; error?: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint(config.baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: config.model, temperature: config.temperature, ...body }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    if (!res.ok) return { ok: false, status: res.status, error: `HTTP ${res.status}: ${safeError(text)}` };
    try {
      return { ok: true, status: res.status, json: JSON.parse(text) };
    } catch {
      return { ok: false, status: res.status, error: 'Provider returned non-JSON response.' };
    }
  } catch (err) {
    const msg = err instanceof Error ? (err.name === 'AbortError' ? 'Request timed out.' : err.message) : String(err);
    return { ok: false, error: `Network/provider error: ${msg}` };
  } finally {
    clearTimeout(timer);
  }
}

export async function testProviderConnection(config: ProviderConfig): Promise<{ ok: boolean; message: string; model?: string; latencyMs?: number; usage?: unknown }> {
  const { key } = resolveKey(config);
  if (!key) return { ok: false, message: providerStatus(config).note };
  const started = Date.now();
  const res = await callChat(config, key, { messages: [{ role: 'user', content: 'Reply with exactly: OK' }], max_tokens: 5, stream: false }, 25000);
  if (!res.ok) return { ok: false, message: res.error ?? 'Connection failed.' };
  return {
    ok: true,
    model: res.json?.model ?? config.model,
    latencyMs: Date.now() - started,
    usage: res.json?.usage,
    message: `Connection succeeded to ${config.baseUrl.replace(/\/+$/, '')} using model ${res.json?.model ?? config.model} (${Date.now() - started} ms). Live model response: ${String(res.json?.choices?.[0]?.message?.content ?? '').trim().slice(0, 80)}`,
  };
}

export interface AgentToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface AgentExecutor {
  (name: string, args: Record<string, unknown>): Promise<{ ok: boolean; result: unknown }>;
}

export interface AgentRunResult {
  ok: boolean;
  content: string;
  trace: Array<{ tool: string; ok: boolean; summary: string }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  error?: string;
  rounds: number;
}

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_project_state',
      description: 'Read the current project digest and analysis summary. Call this first if you need current values.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_analysis',
      description: 'Re-run all validations, stock allocation, shopping and (for sheds) bounded candidate search. Returns statuses, issue counts, top issues, cut exceptions, totals, and shed candidates/relaxations.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'apply_operations',
      description: 'Apply validated typed operations to the project. Never invent final BOM numbers; quantities come from the engine. Allowed ops: setNodeParam{nodeId,key,value}, setNodePlacement{nodeId,patch}, adjustShedSize{deltaWidth?,deltaDepth?,deltaWallHeight?}, setConstraintByKey{key,value} (key: noRips|sheetCutPolicy[allow|prefer-zero|hard-zero]|requireOwnedTools), setSpace{patch}, setErgonomics{patch}, setLoads{patch}, setPreferences{patch}, setSite{patch}, setTools{owned,notes?}, setShedConstraints{patch}, acceptRelaxation{key,value?,label}, addExistingObject{preset?,object?,x?,z?}, updateExistingObject{objectId,patch}, removeExistingObject{objectId}, addComponent{type,name?,params?,placement?}, addComposedPrimitive{nodeId,primitive}, updateComposedPrimitive{nodeId,primitiveId,patch,instance?}, removeComposedPrimitive{nodeId,primitiveId,instance?}, reorderComposedPrimitive{nodeId,primitiveId,toIndex}, addUnknown{unknown}, removeNode{nodeId}, setNodeParam, setConstraintByKey, applyShedCandidate{params}, insertAssemblyById{libraryItemId,x?,z?,y?,rotY?}, rename{name}, setNotes{notes}, addConstraint{constraint}, updateConstraint{id,patch}, removeConstraint{id}, updateUnknown{id,patch}. Hard constraints may only be relaxed via acceptRelaxation and only after the user explicitly accepts the tradeoff.',
      parameters: {
        type: 'object',
        properties: {
          operations: {
            type: 'array',
            description: 'Typed operation objects, each with an "op" field.',
            items: { type: 'object', additionalProperties: true },
          },
        },
        required: ['operations'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'apply_shed_candidate',
      description: 'Apply a feasible shed candidate returned by run_analysis by candidateId (its params are applied and the shed is positioned in available space).',
      parameters: { type: 'object', properties: { candidateId: { type: 'string' } }, required: ['candidateId'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'accept_relaxation',
      description: 'Apply one explicitly user-accepted relaxation: key = sheet-cut-policy (value allow|prefer-zero), no-rips, owned-tools, or min-area (value new numeric minimum). Use only after the user explicitly agrees.',
      parameters: { type: 'object', properties: { key: { type: 'string' }, value: { type: ['string', 'number'] }, label: { type: 'string' } }, required: ['key', 'label'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_catalog',
      description: 'Search the editable purchase catalog by text and/or kind (sheet, linear, item). Returns prices with confidence and links; sample estimates are not live stock.',
      parameters: { type: 'object', properties: { query: { type: 'string' }, kind: { type: 'string' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_library',
      description: 'List reusable assemblies in the library (id, name, dims, category).',
      parameters: { type: 'object', properties: {} },
    },
  },
];

export async function runProviderAgent(config: ProviderConfig, systemPrompt: string, userPrompt: string, executor: AgentExecutor, opts: { maxRounds?: number; timeoutMs?: number } = {}): Promise<AgentRunResult> {
  const { key, source } = resolveKey(config);
  const trace: AgentRunResult['trace'] = [];
  if (!key) return { ok: false, content: '', trace, rounds: 0, error: providerStatus(config).note };
  if (!config.enabled) return { ok: false, content: '', trace, rounds: 0, error: 'Model provider is disabled in Conversation settings. Enable it or use the local parser.' };
  const maxRounds = opts.maxRounds ?? 6;
  const messages: any[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];
  let usage: AgentRunResult['usage'] = {};
  let content = '';
  for (let round = 1; round <= maxRounds; round++) {
    const res = await callChat(config, key, { messages, tools: TOOLS, tool_choice: 'auto', max_tokens: config.maxOutputTokens, stream: false }, opts.timeoutMs ?? 60000);
    if (!res.ok || !res.json) return { ok: false, content, trace, usage, rounds: round, error: `${res.error ?? 'Provider error'} (key source: ${source})` };
    if (res.json.usage) usage = { prompt_tokens: (usage.prompt_tokens ?? 0) + (res.json.usage.prompt_tokens ?? 0), completion_tokens: (usage.completion_tokens ?? 0) + (res.json.usage.completion_tokens ?? 0), total_tokens: (usage.total_tokens ?? 0) + (res.json.usage.total_tokens ?? 0) };
    const msg = res.json.choices?.[0]?.message;
    if (!msg) return { ok: false, content, trace, usage, rounds: round, error: 'Provider response contained no message.' };
    const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
    if (!toolCalls.length) {
      content = String(msg.content ?? '').trim();
      return { ok: true, content, trace, usage, rounds: round };
    }
    messages.push({ role: 'assistant', content: msg.content ?? null, tool_calls: toolCalls });
    for (const tc of toolCalls) {
      const name = String(tc.function?.name ?? '');
      let args: Record<string, unknown> = {};
      try {
        args = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
      } catch {
        args = {};
      }
      const exec = await executor(name, args);
      const resultText = JSON.stringify(exec.result);
      trace.push({ tool: name, ok: exec.ok, summary: summarizeTool(name, args, exec.result, exec.ok) });
      messages.push({ role: 'tool', tool_call_id: tc.id, content: resultText.slice(0, 24000) });
    }
  }
  return { ok: false, content: content || 'I reached the tool-call round limit before finishing. No further changes were made. Re-run the request or give a narrower instruction.', trace, usage, rounds: maxRounds, error: content ? undefined : 'Tool-call round limit reached.' };
}

function summarizeTool(name: string, args: Record<string, unknown>, result: unknown, ok: boolean): string {
  if (!ok) return `${name} failed: ${String((result as { error?: string })?.error ?? 'error').slice(0, 160)}`;
  if (name === 'apply_operations') {
    const r = result as { changes?: string[] };
    return `${r?.changes?.length ?? 0} change(s): ${(r?.changes ?? []).slice(0, 3).join('; ')}`;
  }
  if (name === 'apply_shed_candidate') return `Applied candidate: ${String((result as { label?: string })?.label ?? args.candidateId ?? '')}`;
  if (name === 'accept_relaxation') return `Relaxation accepted: ${String(args.label ?? args.key ?? '')}`;
  if (name === 'run_analysis') {
    const r = result as { counts?: { errors: number; warnings: number }; shed?: { status: string; feasible?: number } };
    return `${r?.counts?.errors ?? '?'} error(s), ${r?.counts?.warnings ?? '?'} warning(s)${r?.shed ? `, shed search ${r.shed.status} (${r.shed.feasible ?? 0} feasible)` : ''}`;
  }
  if (name === 'search_catalog') return `${((result as { items?: unknown[] })?.items ?? []).length} catalog match(es)`;
  if (name === 'list_library') return `${((result as { items?: unknown[] })?.items ?? []).length} reusable assembly(ies)`;
  if (name === 'get_project_state') return 'Project state read';
  return 'ok';
}

export { TOOLS as PROVIDER_TOOLS };
