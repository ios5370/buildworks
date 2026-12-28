/**
 * Round 5: backend-only provider credential storage using Windows DPAPI (CurrentUser scope).
 * The key is encrypted at rest in the ignored runtime data folder (never in the repo, browser storage,
 * project data, logs or responses). On non-Windows systems the environment-variable path remains the
 * only supported option (explicit error).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { providerOrigin } from './providerOrigin';
import crypto from 'node:crypto';

const FILE = 'provider-credential.dpapi';
const cache = new Map<string, { mtimeMs: number; payload: string | undefined }>();
// Legacy raw keys are readable for diagnostics/local migration only; network use requires an origin-bound record.
function scopedKey(payload: string | undefined, baseUrl?: string): string | undefined {
  if (!payload) return undefined;
  try { const j=JSON.parse(payload); if (j?.version === 2 && typeof j.key === 'string' && typeof j.origin === 'string') return baseUrl === undefined || providerOrigin(baseUrl) === j.origin ? j.key : undefined; } catch { /* legacy raw credential */ }
  return baseUrl === undefined ? payload : undefined;
}

function runPowerShell(script: string, stdin: string): { ok: boolean; stdout: string; error?: string } {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
    input: stdin, encoding: 'utf8', timeout: 20000, windowsHide: true,
  });
  if (r.error) return { ok: false, stdout: '', error: r.error.message };
  if (r.status !== 0) return { ok: false, stdout: r.stdout ?? '', error: (r.stderr || `PowerShell exited ${r.status}`).slice(0, 300) };
  return { ok: true, stdout: (r.stdout ?? '').trim() };
}

function encryptedPath(dataDir: string): string { return path.join(dataDir, FILE); }

/** Encrypt and store a provider API key for the current Windows user. Returns no key material. */
export function saveStoredProviderKey(dataDir: string, apiKey: string, baseUrl = 'https://api.deepseek.com'): { stored: boolean; file: string } {
  const key = String(apiKey ?? '').trim();
  if (!key) throw new Error('API key cannot be empty.');
  if (key.length > 4096) throw new Error('API key is too long.');
  if (process.platform !== 'win32') throw new Error('Secure stored credentials use Windows DPAPI; on this platform set DEEPSEEK_API_KEY / BUILDWORKS_API_KEY / OPENAI_API_KEY in the server environment instead.');
  const script = "Add-Type -AssemblyName System.Security; $plain=[Console]::In.ReadToEnd(); $bytes=[Text.Encoding]::UTF8.GetBytes($plain); $enc=[System.Security.Cryptography.ProtectedData]::Protect($bytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($enc))";
  const payload = JSON.stringify({version:2,origin:providerOrigin(baseUrl),key});
  const r = runPowerShell(script, payload);
  if (!r.ok || !r.stdout) throw new Error(`Could not encrypt credential with Windows DPAPI: ${r.error ?? 'empty result'}`);
  fs.mkdirSync(dataDir, { recursive: true });
  const file = encryptedPath(dataDir);
  const tmp = file + '.tmp-' + crypto.randomUUID();
  let fd: number | undefined;
  try { fd = fs.openSync(tmp,'wx',0o600); fs.writeFileSync(fd,r.stdout,'utf8'); fs.fsyncSync(fd); fs.closeSync(fd); fd=undefined; fs.renameSync(tmp,file); } finally { if(fd !== undefined) try{fs.closeSync(fd);}catch{} try{fs.unlinkSync(tmp);}catch{} }
  cache.set(path.resolve(file), { mtimeMs: fs.statSync(file).mtimeMs, payload });
  return { stored: true, file: FILE };
}

/** Read the stored key for backend use only. Never expose the return value in responses/logs. */
export function readStoredProviderKey(dataDir: string, baseUrl?: string): string | undefined {
  if (process.platform !== 'win32') return undefined;
  const file = path.resolve(encryptedPath(dataDir));
  try {
    if (!fs.existsSync(file)) { cache.delete(file); return undefined; }
    const st = fs.statSync(file);
    const hit = cache.get(file);
    if (hit && hit.mtimeMs === st.mtimeMs) return scopedKey(hit.payload,baseUrl);
    const b64 = fs.readFileSync(file, 'utf8').trim();
    if (!b64) return undefined;
    const script = "Add-Type -AssemblyName System.Security; $b64=[Console]::In.ReadToEnd().Trim(); $enc=[Convert]::FromBase64String($b64); $dec=[System.Security.Cryptography.ProtectedData]::Unprotect($enc,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Text.Encoding]::UTF8.GetString($dec))";
    const r = runPowerShell(script, b64);
    if (!r.ok || !r.stdout) { cache.set(file, { mtimeMs: st.mtimeMs, payload: undefined }); return undefined; }
    cache.set(file, { mtimeMs: st.mtimeMs, payload: r.stdout });
    return scopedKey(r.stdout,baseUrl);
  } catch { return undefined; }
}

export function hasStoredProviderKey(dataDir: string): boolean { return !!readStoredProviderKey(dataDir); }

export function clearStoredProviderKey(dataDir: string): { removed: boolean } {
  const file = path.resolve(encryptedPath(dataDir));
  cache.delete(file);
  if (!fs.existsSync(file)) return { removed: false };
  fs.rmSync(file, { force: true });
  return { removed: true };
}
