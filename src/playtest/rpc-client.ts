import { HmdError } from "../core/errors.ts";
import { parse } from "../core/json.ts";
import type { Bytes, J, Limits } from "../core/types.ts";

export const MAX_RPC_FRAME_BYTES = 65536;
export const MAX_RPC_RESPONSE_BYTES = 1 << 20; // 1 MiB, matching upstream turtle-agent rpc_cmd.go
const MAX_TIMEOUT_DELAY_MS = 2_147_483_647;

export const RPC_ALLOWLIST: ReadonlySet<string> = new Set([
  "status",
  "plan_check",
  "path_to",
  "walk_path",
  "walk_to",
  "dungeon_run",
  "dungeon_status",
  "dungeon_pause",
  "dungeon_resume",
  "dungeon_skip",
  "dungeon_stop",
  "events",
  "logout",
  "teardown",
  "party",
  "units",
  "gameobjects",
  "open_object",
  "loot",
  "inventory",
  "death_status",
  "commander",
  "bot_view",
  "target",
  "attack",
  "cast",
  "map_snapshot",
]);

const DEFAULT_RPC_RESPONSE_LIMITS: Limits = {
  jsonBytes: MAX_RPC_RESPONSE_BYTES,
  depth: 32,
  tiles: 1,
  entities: 1,
  visits: 1,
  states: 1,
  files: 1,
  memberBytes: MAX_RPC_RESPONSE_BYTES,
  expandedBytes: MAX_RPC_RESPONSE_BYTES,
  pixels: 1,
  envelopeBytes: MAX_RPC_RESPONSE_BYTES,
  workers: 1,
  cacheBytes: 1,
};

const utf8Encoder = new TextEncoder();

function redactSecrets(text: string): string {
  return text
    .replace(/\bBearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, "$1[REDACTED]@");
}

function safeJsonStringify(value: unknown, code: string, stage = "rpc"): string {
  try {
    const out = JSON.stringify(value);
    if (out === undefined) {
      throw new TypeError("Value is not JSON-serializable");
    }
    return out;
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    throw new HmdError({
      exit: 2,
      code,
      stage,
      message: `Failed to serialize JSON payload: ${redactSecrets(rawMsg)}`,
      path: null,
      span: null,
      profile: null,
      expected: "JSON-serializable value without BigInt or circular references",
      observed: redactSecrets(rawMsg),
      retryable: false,
    });
  }
}

function assertParamsLoopback(val: J, path: string, seen: WeakSet<object>): void {
  if (val === null || typeof val !== "object") return;
  if (seen.has(val)) {
    throw new HmdError({
      exit: 2,
      code: "RPC_INVALID_PARAMS",
      stage: "rpc",
      message: "RPC params must not contain circular references.",
      path,
      span: null,
      profile: null,
      expected: "acyclic JSON object",
      observed: "circular reference",
      retryable: false,
    });
  }
  seen.add(val);
  if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i++) {
      assertParamsLoopback(val[i] as J, `${path}/${i}`, seen);
    }
    return;
  }
  for (const [k, v] of Object.entries(val)) {
    const childPath = `${path}/${k}`;
    if (k === "host") {
      if (typeof v !== "string") {
        throw new HmdError({
          exit: 3,
          code: "RPC_NON_LOOPBACK",
          stage: "rpc",
          message: `RPC host must be literal string "127.0.0.1"; rejected ${typeof v}.`,
          path: childPath,
          span: null,
          profile: null,
          expected: "127.0.0.1",
          observed: typeof v,
          retryable: false,
        });
      }
      assertLoopbackHost(v);
    } else if (k === "port") {
      if (typeof v === "number") {
        assertValidPort(v);
      } else if (typeof v === "string") {
        if (!/^\d+$/.test(v)) {
          throw new HmdError({
            exit: 2,
            code: "RPC_INVALID_PORT",
            stage: "rpc",
            message: `RPC port must be an integer in 1..65535; got "${redactSecrets(v)}".`,
            path: childPath,
            span: null,
            profile: null,
            expected: "1..65535",
            observed: redactSecrets(v),
            retryable: false,
          });
        }
        assertValidPort(Number(v));
      } else {
        throw new HmdError({
          exit: 2,
          code: "RPC_INVALID_PORT",
          stage: "rpc",
          message: `RPC port must be an integer in 1..65535; got ${typeof v}.`,
          path: childPath,
          span: null,
          profile: null,
          expected: "1..65535",
          observed: typeof v,
          retryable: false,
        });
      }
    } else {
      assertParamsLoopback(v as J, childPath, seen);
    }
  }
}

export function assertLoopbackHost(host: string): void {
  if (host !== "127.0.0.1") {
    throw new HmdError({
      exit: 3,
      code: "RPC_NON_LOOPBACK",
      stage: "rpc",
      message: `RPC host must be literal "127.0.0.1"; rejected "${host}".`,
      path: "/rpc/host",
      span: null,
      profile: null,
      expected: "127.0.0.1",
      observed: host,
      retryable: false,
    });
  }
}

export function assertValidPort(port: number): void {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new HmdError({
      exit: 2,
      code: "RPC_INVALID_PORT",
      stage: "rpc",
      message: `RPC port must be an integer in 1..65535; got ${String(port)}.`,
      path: "/rpc/port",
      span: null,
      profile: null,
      expected: "1..65535",
      observed: port,
      retryable: false,
    });
  }
}

export function frameRequest(id: number | string, method: string, params: J): Bytes {
  if (!RPC_ALLOWLIST.has(method)) {
    throw new HmdError({
      exit: 2,
      code: "RPC_METHOD_DISALLOWED",
      stage: "rpc",
      message: `RPC method "${method}" is not in the allowlist.`,
      path: "/method",
      span: null,
      profile: null,
      expected: [...RPC_ALLOWLIST],
      observed: method,
      retryable: false,
    });
  }
  if (params === null || typeof params !== "object" || Array.isArray(params)) {
    throw new HmdError({
      exit: 2,
      code: "RPC_INVALID_PARAMS",
      stage: "rpc",
      message: `RPC params for "${method}" must be a JSON object.`,
      path: "/params",
      span: null,
      profile: null,
      expected: "object",
      observed: params === null ? "null" : Array.isArray(params) ? "array" : typeof params,
      retryable: false,
    });
  }
  const payload = safeJsonStringify(
    {
      jsonrpc: "2.0",
      id,
      method,
      params,
    },
    "RPC_INVALID_PARAMS",
  );
  const bytes = utf8Encoder.encode(payload);
  if (bytes.byteLength > MAX_RPC_FRAME_BYTES) {
    throw new HmdError({
      exit: 6,
      code: "RPC_FRAME_LIMIT",
      stage: "rpc",
      message: `RPC request exceeds maximum frame size of ${MAX_RPC_FRAME_BYTES} UTF-8 bytes (${bytes.byteLength}).`,
      path: null,
      span: null,
      profile: null,
      expected: `<= ${MAX_RPC_FRAME_BYTES}`,
      observed: bytes.byteLength,
      retryable: false,
    });
  }
  return bytes;
}

function validateEnvelope(obj: Readonly<Record<string, J>>, expectedId: number | string): J {
  if (obj["jsonrpc"] !== "2.0") {
    throw new HmdError({
      exit: 5,
      code: "RPC_BAD_VERSION",
      stage: "rpc",
      message: `Expected jsonrpc "2.0", got ${String(obj["jsonrpc"])}.`,
      path: "/jsonrpc",
      span: null,
      profile: null,
      expected: "2.0",
      observed: obj["jsonrpc"] ?? null,
      retryable: false,
    });
  }
  if (obj["id"] !== expectedId) {
    throw new HmdError({
      exit: 5,
      code: "RPC_ID_MISMATCH",
      stage: "rpc",
      message: `RPC response id ${String(obj["id"])} does not match expected ${String(expectedId)}.`,
      path: "/id",
      span: null,
      profile: null,
      expected: expectedId,
      observed: obj["id"] ?? null,
      retryable: false,
    });
  }
  const hasResult = Object.prototype.hasOwnProperty.call(obj, "result");
  const hasError = Object.prototype.hasOwnProperty.call(obj, "error");
  if (hasResult === hasError) {
    throw new HmdError({
      exit: 5,
      code: "RPC_ENVELOPE_EXCLUSIVITY",
      stage: "rpc",
      message: "JSON-RPC response must contain exactly one of 'result' or 'error'.",
      path: null,
      span: null,
      profile: null,
      expected: "exactly one of result or error",
      observed: { hasResult, hasError },
      retryable: false,
    });
  }
  if (hasError) {
    const errObj =
      obj["error"] !== null && typeof obj["error"] === "object" && !Array.isArray(obj["error"])
        ? (obj["error"] as Readonly<Record<string, J>>)
        : null;
    const codeNum = errObj && typeof errObj["code"] === "number" ? errObj["code"] : -32000;
    const rawMsg =
      errObj && typeof errObj["message"] === "string" ? errObj["message"] : "RPC error";
    const msg = redactSecrets(rawMsg);
    const isAuth = codeNum === 401 || codeNum === 403;
    throw new HmdError({
      exit: isAuth ? 3 : 5,
      code: isAuth ? "RPC_AUTH_FAILED" : "RPC_ERROR",
      stage: "rpc",
      message: `RPC error (${codeNum}): ${msg}`,
      path: "/error",
      span: null,
      profile: null,
      expected: "success result",
      observed: { code: codeNum, message: msg },
      retryable: false,
    });
  }
  return obj["result"]!;
}

export function parseResponse(raw: Bytes, expectedId: number | string): J {
  if (raw.byteLength > MAX_RPC_RESPONSE_BYTES) {
    throw new HmdError({
      exit: 6,
      code: "RPC_FRAME_LIMIT",
      stage: "rpc",
      message: `RPC response exceeds maximum frame size of ${MAX_RPC_RESPONSE_BYTES} UTF-8 bytes (${raw.byteLength}).`,
      path: null,
      span: null,
      profile: null,
      expected: `<= ${MAX_RPC_RESPONSE_BYTES}`,
      observed: raw.byteLength,
      retryable: false,
    });
  }
  let parsed: J;
  try {
    parsed = parse(raw, DEFAULT_RPC_RESPONSE_LIMITS).value;
  } catch {
    throw new HmdError({
      exit: 5,
      code: "RPC_MALFORMED_JSON",
      stage: "rpc",
      message: "RPC response is not valid strict JSON.",
      path: null,
      span: null,
      profile: null,
      expected: "single JSON-RPC 2.0 response object",
      observed: "malformed JSON",
      retryable: false,
    });
  }
  if (Array.isArray(parsed)) {
    throw new HmdError({
      exit: 5,
      code: "RPC_BATCH_REJECTED",
      stage: "rpc",
      message: "JSON-RPC batch responses are not permitted.",
      path: null,
      span: null,
      profile: null,
      expected: "single JSON-RPC 2.0 object",
      observed: "array",
      retryable: false,
    });
  }
  if (parsed === null || typeof parsed !== "object") {
    throw new HmdError({
      exit: 5,
      code: "RPC_MALFORMED_ENVELOPE",
      stage: "rpc",
      message: "RPC response must be a JSON object.",
      path: null,
      span: null,
      profile: null,
      expected: "JSON-RPC 2.0 object",
      observed: typeof parsed,
      retryable: false,
    });
  }
  return validateEnvelope(parsed as Readonly<Record<string, J>>, expectedId);
}

/**
 * Parses either a full JSON-RPC 2.0 `{ jsonrpc, id, result | error }` envelope
 * OR an unwrapped JSON result object printed by `turtle-agent rpc`.
 * Enforces the same 1 MiB response bound, strict JSON parsing, and batch rejection.
 */
export function parseResultOrEnvelope(raw: Bytes, expectedId: number | string): J {
  if (raw.byteLength > MAX_RPC_RESPONSE_BYTES) {
    throw new HmdError({
      exit: 6,
      code: "RPC_FRAME_LIMIT",
      stage: "rpc",
      message: `RPC response exceeds maximum frame size of ${MAX_RPC_RESPONSE_BYTES} UTF-8 bytes (${raw.byteLength}).`,
      path: null,
      span: null,
      profile: null,
      expected: `<= ${MAX_RPC_RESPONSE_BYTES}`,
      observed: raw.byteLength,
      retryable: false,
    });
  }
  let parsed: J;
  try {
    parsed = parse(raw, DEFAULT_RPC_RESPONSE_LIMITS).value;
  } catch {
    throw new HmdError({
      exit: 5,
      code: "RPC_MALFORMED_JSON",
      stage: "rpc",
      message: "RPC response is not valid strict JSON.",
      path: null,
      span: null,
      profile: null,
      expected: "JSON-RPC 2.0 envelope or unwrapped result object",
      observed: "malformed JSON",
      retryable: false,
    });
  }
  if (Array.isArray(parsed)) {
    throw new HmdError({
      exit: 5,
      code: "RPC_BATCH_REJECTED",
      stage: "rpc",
      message: "JSON-RPC batch responses are not permitted.",
      path: null,
      span: null,
      profile: null,
      expected: "single JSON object",
      observed: "array",
      retryable: false,
    });
  }
  if (parsed === null || typeof parsed !== "object") {
    throw new HmdError({
      exit: 5,
      code: "RPC_MALFORMED_ENVELOPE",
      stage: "rpc",
      message: "RPC response must be a JSON object.",
      path: null,
      span: null,
      profile: null,
      expected: "JSON-RPC 2.0 envelope or unwrapped result object",
      observed: typeof parsed,
      retryable: false,
    });
  }
  const obj = parsed as Readonly<Record<string, J>>;
  if (Object.prototype.hasOwnProperty.call(obj, "jsonrpc")) {
    return validateEnvelope(obj, expectedId);
  }
  return obj;
}

export async function call(
  method: string,
  params: J,
  deadline: number,
  signal: AbortSignal,
  send: (m: string, p: J, d: number, a: AbortSignal) => Promise<J>,
  expectedId: number | string = 1,
): Promise<J> {
  if (!RPC_ALLOWLIST.has(method)) {
    throw new HmdError({
      exit: 2,
      code: "RPC_METHOD_DISALLOWED",
      stage: "rpc",
      message: `RPC method "${method}" is not in the allowlist.`,
      path: "/method",
      span: null,
      profile: null,
      expected: [...RPC_ALLOWLIST],
      observed: method,
      retryable: false,
    });
  }
  if (params === null || typeof params !== "object" || Array.isArray(params)) {
    throw new HmdError({
      exit: 2,
      code: "RPC_INVALID_PARAMS",
      stage: "rpc",
      message: `RPC params for "${method}" must be a JSON object.`,
      path: "/params",
      span: null,
      profile: null,
      expected: "object",
      observed: params === null ? "null" : Array.isArray(params) ? "array" : typeof params,
      retryable: false,
    });
  }

  // Recursively reject non-loopback hosts (incl. non-strings) and invalid ports (incl. strings)
  assertParamsLoopback(params, "/params", new WeakSet());

  // Enforce 65536-byte bounded framing before sending
  frameRequest(expectedId, method, params);

  if (signal.aborted) {
    throw new HmdError({
      exit: 5,
      code: "CANCELLED",
      stage: "rpc",
      message: `RPC call "${method}" cancelled before dispatch.`,
      path: null,
      span: null,
      profile: null,
      expected: "active signal",
      observed: "aborted",
      retryable: false,
    });
  }

  const remainingMs = deadline - Date.now();
  if (!Number.isFinite(deadline) || remainingMs <= 0) {
    throw new HmdError({
      exit: 5,
      code: "RPC_TIMEOUT",
      stage: "rpc",
      message: `RPC deadline already expired for "${method}".`,
      path: null,
      span: null,
      profile: null,
      expected: "deadline > now",
      observed: remainingMs,
      retryable: false,
    });
  }

  const ac = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const onParentAbort = (): void => {
    ac.abort(signal.reason);
  };
  signal.addEventListener("abort", onParentAbort, { once: true });

  const abortPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      ac.abort(new Error("RPC_TIMEOUT"));
      reject(
        new HmdError({
          exit: 5,
          code: "RPC_TIMEOUT",
          stage: "rpc",
          message: `RPC call "${method}" timed out.`,
          path: null,
          span: null,
          profile: null,
          expected: `response before deadline (${deadline})`,
          observed: "timeout",
          retryable: false,
        }),
      );
    }, Math.min(MAX_TIMEOUT_DELAY_MS, Math.max(1, remainingMs)));

    ac.signal.addEventListener(
      "abort",
      () => {
        if (!timedOut) {
          reject(
            new HmdError({
              exit: 5,
              code: "CANCELLED",
              stage: "rpc",
              message: `RPC call "${method}" cancelled.`,
              path: null,
              span: null,
              profile: null,
              expected: "active signal",
              observed: "aborted",
              retryable: false,
            }),
          );
        }
      },
      { once: true },
    );
  });

  try {
    const rawResult = await Promise.race([
      send(method, params, deadline, ac.signal),
      abortPromise,
    ]);
    // Always validate send() output through parseResponse() with 1 MiB response cap
    const encoded = utf8Encoder.encode(safeJsonStringify(rawResult, "RPC_MALFORMED_JSON"));
    return parseResponse(encoded, expectedId);
  } catch (err) {
    if (err instanceof HmdError) throw err;
    if (timedOut) {
      throw new HmdError({
        exit: 5,
        code: "RPC_TIMEOUT",
        stage: "rpc",
        message: `RPC call "${method}" timed out.`,
        path: null,
        span: null,
        profile: null,
        expected: `response before deadline (${deadline})`,
        observed: "timeout",
        retryable: false,
      });
    }
    if (signal.aborted || ac.signal.aborted) {
      throw new HmdError({
        exit: 5,
        code: "CANCELLED",
        stage: "rpc",
        message: `RPC call "${method}" cancelled.`,
        path: null,
        span: null,
        profile: null,
        expected: "active signal",
        observed: "aborted",
        retryable: false,
      });
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    const msg = redactSecrets(rawMsg);
    const isAuth = /\b(401|403|unauthori[sz]ed|forbidden)\b/i.test(rawMsg);
    throw new HmdError({
      exit: isAuth ? 3 : 5,
      code: isAuth ? "RPC_AUTH_FAILED" : "RPC_UNREACHABLE",
      stage: "rpc",
      message: `RPC call "${method}" failed: ${msg}`,
      path: null,
      span: null,
      profile: null,
      expected: "valid RPC response",
      observed: msg,
      retryable: false,
    });
  } finally {
    if (timer !== null) clearTimeout(timer);
    signal.removeEventListener("abort", onParentAbort);
  }
}
