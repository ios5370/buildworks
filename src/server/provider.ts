import type { ProviderConfig } from '../engine/types';
import { providerOrigin } from './providerOrigin';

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
  configurationBlocked?: boolean;
}

let storedKeyResolver: ((config: ProviderConfig) => string | undefined) | undefined;
let hasBoundOrLegacy: (() => boolean) | undefined;
/** Server wiring hook: resolve a backend-only stored credential (Windows DPAPI) when no env key is set. */
export function configureStoredProviderKey(resolver: ((config: ProviderConfig) => string | undefined) | undefined, hasAny?: () => boolean): void { storedKeyResolver = resolver; hasBoundOrLegacy = hasAny; }

/** Detect the API key by presence only. The value never leaves this module. */
function resolveKey(config: ProviderConfig): { key?: string; source?: string; blocked?: string } {
  let origin: string;
  try { origin = providerOrigin(config.baseUrl); } catch (e) { return {blocked:e instanceof Error ? e.message : 'Invalid provider URL.'}; }
  // An OpenAI credential must never fall back to DeepSeek (or vice versa).
  const candidates: Array<[string,string | undefined]> = [];
  if (origin === 'https://api.deepseek.com' && config.provider === 'deepseek') candidates.push(['DEEPSEEK_API_KEY',process.env.DEEPSEEK_API_KEY]);
  if (origin === 'https://api.openai.com' && config.provider === 'openai-compatible') candidates.push(['OPENAI_API_KEY',process.env.OPENAI_API_KEY]);
  // Generic key is an explicit app-specific setting; optionally pin it to an origin.
  const genericOrigin = process.env.BUILDWORKS_API_ORIGIN;
  if (!genericOrigin || (() => {try {return providerOrigin(genericOrigin)===origin;}catch{return false;}})()) candidates.push(['BUILDWORKS_API_KEY',process.env.BUILDWORKS_API_KEY]);
  for (const [name,val] of candidates) if (val?.trim()) return {key:val.trim(),source:name};
  try {
    const stored = storedKeyResolver?.(config);
    if (stored?.trim()) return {key:stored.trim(),source:'Windows DPAPI origin-bound credential'};
  } catch { /* can't decrypt */ }
  if (hasBoundOrLegacy?.() || process.env.DEEPSEEK_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim() || process.env.BUILDWORKS_API_KEY?.trim()) return {blocked:'No provider API key matches this selected origin. For a changed or legacy stored credential, save the correct provider settings and re-enter its key; for a custom compatible server use BUILDWORKS_API_KEY. No credential was sent.'};
  return {};
}

export function providerStatus(config: ProviderConfig): ProviderStatus {
  const { key, source, blocked } = resolveKey(config);
  return {
    hasKey: !!key,
    keySource: source ?? null,
    provider: config.provider,
    baseUrl: config.baseUrl,
    model: config.model,
    enabled: config.enabled,
    maxOutputTokens: config.maxOutputTokens,
    temperature: config.temperature,
    configurationBlocked: !!blocked,
    note: blocked ?? (key
      ? `API key detected via ${source} (value never displayed, returned to the browser or logged).`
      : 'No provider API key detected. Enter a key in these settings (stored backend-only with Windows DPAPI) or set DEEPSEEK_API_KEY / BUILDWORKS_API_KEY / OPENAI_API_KEY in the server environment before starting BuildWorks. The app remains fully usable with the limited key-free local parser and structured editor.'),
  };
}

function endpoint(baseUrl: string): string {
  providerOrigin(baseUrl);
  const b = baseUrl.replace(/\/+$/, '');
  return b.endsWith('/chat/completions') ? b : `${b}/chat/completions`;
}

function redact(text: string, key: string): string {
  return String(text).split(key).join('[REDACTED]').replace(/sk-[A-Za-z0-9_-]+/g,'sk-***').replace(/Bearer\s+\S+/gi,'Bearer ***');
}
function containsSecret(value:unknown,key:string):boolean {
  if(typeof value==='string')return value.includes(key);
  if(Array.isArray(value))return value.some(v=>containsSecret(v,key));
  if(value!==null&&typeof value==='object')return Object.entries(value).some(([k,v])=>k.includes(key)||containsSecret(v,key));
  return false;
}
function safeUsage(value:unknown): {prompt_tokens?:number;completion_tokens?:number;total_tokens?:number} {
  const out: {prompt_tokens?:number;completion_tokens?:number;total_tokens?:number} = {};
  if(value&&typeof value==='object')for(const n of ['prompt_tokens','completion_tokens','total_tokens'] as const){
    const v=(value as Record<string,unknown>)[n];if(typeof v==='number'&&Number.isSafeInteger(v)&&v>=0)out[n]=v;
  }
  return out;
}
function safeError(body: string, key: string): string {
  // Keep errors readable and never echo credentials; cap length.
  let msg = body;
  try {
    const j = JSON.parse(body);
    msg = j?.error?.message || j?.message || body;
  } catch {
    /* not JSON */
  }
  return redact(String(msg),key).slice(0,400);
}

async function callChat(config: ProviderConfig, apiKey: string, body: Record<string, unknown>, timeoutMs = 60000, signal?: AbortSignal): Promise<{ ok: boolean; json?: any; status?: number; error?: string }> {
  const ctrl = new AbortController();
  const cancel=()=>ctrl.abort();
  if(signal?.aborted) return {ok:false,error:'Request cancelled before provider call.'};
  signal?.addEventListener('abort',cancel,{once:true});
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint(config.baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: config.model, temperature: config.temperature, ...body }),
      signal: ctrl.signal,
      redirect: 'error',
    });
    // A broken or malicious compatible endpoint must not allocate an unlimited response.
    const reader = res.body?.getReader();
    const parts: Uint8Array[] = [];
    let bytes = 0;
    if (reader) {
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          bytes += part.value.byteLength;
          if (bytes > 2 * 1024 * 1024) { await reader.cancel('Response size limit'); return {ok:false,status:res.status,error:'Provider response exceeded 2 MiB; no tool edits committed.'}; }
          parts.push(part.value);
        }
      } finally { reader.releaseLock(); }
    }
    const text = Buffer.concat(parts).toString('utf8');
    if (!res.ok) return { ok: false, status: res.status, error: `HTTP ${res.status}: ${safeError(text,apiKey)}` };
    try {
      return { ok: true, status: res.status, json: JSON.parse(text) };
    } catch {
      return { ok: false, status: res.status, error: 'Provider returned non-JSON response.' };
    }
  } catch (err) {
    const msg = err instanceof Error ? (err.name === 'AbortError' ? 'Request timed out.' : err.message) : String(err);
    return { ok: false, error: `Network/provider error: ${redact(msg,apiKey)}` };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort',cancel);
  }
}

export async function testProviderConnection(config: ProviderConfig): Promise<{ ok: boolean; message: string; model?: string; latencyMs?: number; usage?: unknown }> {
  const { key } = resolveKey(config);
  if (!key) return { ok: false, message: providerStatus(config).note };
  const started = Date.now();
  const res = await callChat(config, key, { messages: [{ role: 'user', content: 'Reply with exactly: OK' }], max_tokens: 5, stream: false }, 25000);
  if (!res.ok) return { ok: false, message: res.error ?? 'Connection failed.' };
  const response = res.json?.choices?.[0]?.message?.content;
  if (typeof response !== 'string' || response.trim().toUpperCase() !== 'OK') return {ok:false,message:'Provider returned JSON, but did not complete the expected test reply. Verify the model and endpoint.'};
  const actualModel=redact(String(res.json?.model ?? config.model),key);
  return {
    ok: true,
    model: actualModel,
    latencyMs: Date.now() - started,
    usage: safeUsage(res.json?.usage),
    message: `Connection succeeded to ${config.baseUrl.replace(/\/+$/, '')} using model ${actualModel} (${Date.now() - started} ms). Live model response: ${redact(String(response),key).trim().slice(0, 80)}`,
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
      description: 'Read actual project digest. For large models request nodeOffset, or exact nodeId with primitiveOffset and primitiveLimit (1–20) to inspect omitted primitives.',
      parameters: { type: 'object', properties: {nodeOffset:{type:'number'},nodeId:{type:'string'},primitiveOffset:{type:'number'},primitiveLimit:{type:'number'}} },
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

export async function runProviderAgent(config: ProviderConfig, systemPrompt: string, userPrompt: string, executor: AgentExecutor, opts: { maxRounds?: number; timeoutMs?: number; signal?: AbortSignal } = {}): Promise<AgentRunResult> {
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
    if(opts.signal?.aborted)return {ok:false,content:'',trace,usage,rounds:round,error:'Request cancelled; staged changes were not committed.'};
    const res = await callChat(config, key, { messages, tools: TOOLS, tool_choice: 'auto', max_tokens: config.maxOutputTokens, stream: false }, opts.timeoutMs ?? 60000,opts.signal);
    if (!res.ok || !res.json) return { ok: false, content, trace, usage, rounds: round, error: `${res.error ?? 'Provider error'} (key source: ${source})` };
    if (res.json.usage) { const counts=safeUsage(res.json.usage); usage={prompt_tokens:(usage.prompt_tokens??0)+(counts.prompt_tokens??0),completion_tokens:(usage.completion_tokens??0)+(counts.completion_tokens??0),total_tokens:(usage.total_tokens??0)+(counts.total_tokens??0)}; }
    const msg = res.json.choices?.[0]?.message;
    if (!msg) return { ok: false, content, trace, usage, rounds: round, error: 'Provider response contained no message.' };
    const choice = res.json.choices[0];
    if (choice?.finish_reason === 'length' || choice?.finish_reason === 'content_filter') return {ok:false,content:'',trace,usage,rounds:round,error:'Provider reply was truncated or filtered; no staged edits committed.'};
    const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
    if (toolCalls.length > 24) return {ok:false,content:'',trace,usage,rounds:round,error:'Provider exceeded the tool-call limit; narrow the request.'};
    if (!toolCalls.length) {
      content = redact(String(msg.content ?? '').trim(),key);
      if (!content) return {ok:false,content:'',trace,usage,rounds:round,error:'Provider returned an empty final answer.'};
      return { ok: true, content, trace, usage, rounds: round };
    }
    messages.push({ role: 'assistant', content: msg.content ?? null, tool_calls: toolCalls });
    for (const tc of toolCalls) {
      if(opts.signal?.aborted)return {ok:false,content:'',trace,usage,rounds:round,error:'Request cancelled; staged changes were not committed.'};
      const name = String(tc.function?.name ?? '');
      let args: Record<string, unknown> = {};
      try {
        args = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
      } catch {
        trace.push({tool:redact(name,key).slice(0,120),ok:false,summary:'Malformed tool arguments; no staged edits committed.'});
        return {ok:false,content:'',trace,usage,rounds:round,error:'Provider returned malformed tool arguments; no staged edits committed.'};
      }
      if (!args || typeof args !== 'object' || Array.isArray(args) || !tc.id) return {ok:false,content:'',trace,usage,rounds:round,error:'Provider returned invalid tool-call structure.'};
      if (containsSecret(args,key) || containsSecret(name,key)) {
        trace.push({tool:redact(name,key).slice(0,120),ok:false,summary:'Provider attempted to echo the credential in tool arguments; all staged edits discarded.'});
        return {ok:false,content:'',trace,usage,rounds:round,error:'Provider returned a credential in tool arguments. No staged edits were committed. Review or replace the provider credential.'};
      }
      const exec = await executor(name, args);
      const resultText = JSON.stringify(exec.result);
      trace.push({ tool: redact(name,key).slice(0,120), ok: exec.ok, summary: redact(summarizeTool(name, args, exec.result, exec.ok),key) });
      messages.push({ role: 'tool', tool_call_id: tc.id, content: resultText.length <= 24000 ? resultText : JSON.stringify({truncated:true,note:'Tool output exceeded summary budget; request scoped state detail, never assume missing fields.',excerpt:resultText.slice(0,22000)}) });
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
