import http from "node:http";
import type { AddressInfo } from "node:net";
import { HmdError } from "../../core/errors.ts";
import type { J } from "../../core/types.ts";
import {
  MAX_RPC_RESPONSE_BYTES,
  assertLoopbackHost,
  frameRequest,
  parseResultOrEnvelope,
} from "../rpc-client.ts";
import type { TransportAdapter } from "./lifecycle.ts";

export type MockFaultMode =
  | "normal"
  | "crash-mid-run"
  | "hang-timeout"
  | "disconnect-socket"
  | "auth-401"
  | "auth-403"
  | "dropped-events"
  | "navmesh-failure"
  | "hazard-hit"
  | "boss-unreachable"
  | "door-block"
  | "unplanned-aggro"
  | "bad-json"
  | "oversized-frame"
  | "orphan-pid";

export const ALL_MOCK_FAULT_MODES: readonly MockFaultMode[] = [
  "normal",
  "crash-mid-run",
  "hang-timeout",
  "disconnect-socket",
  "auth-401",
  "auth-403",
  "dropped-events",
  "navmesh-failure",
  "hazard-hit",
  "boss-unreachable",
  "door-block",
  "unplanned-aggro",
  "bad-json",
  "oversized-frame",
  "orphan-pid",
];

const SYNTHETIC_BEARER = "mock-loopback-token-do-not-use";

function readRequestBody(req: http.IncomingMessage): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const buf = Buffer.concat(chunks);
      resolve(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
    });
    req.on("error", reject);
  });
}

function buildMethodResult(method: string, mode: MockFaultMode): J {
  if (mode === "dropped-events" && method === "events") {
    return {
      firstSeq: 0,
      lastSeq: 5,
      sequenceGaps: 2,
      droppedObservations: true,
      events: [
        { seq: 0, kind: "navigation", elapsedMs: 100, payload: { result: "ok" } },
        { seq: 3, kind: "navigation", elapsedMs: 400, payload: { result: "ok" } },
      ],
    };
  }
  if (mode === "navmesh-failure" && (method === "path_to" || method === "walk_path" || method === "events")) {
    return {
      ok: false,
      result: "no_path",
      remainingYards: 14.2,
      replans: 3,
      events: [
        {
          eventId: "mock-ev-nav",
          seq: 1,
          kind: "navigation",
          elapsedMs: 150,
          planPointer: "/legs/0/to",
          payload: { goal: { x: 122, y: -192, z: 25 }, result: "no_path", remainingYards: 14.2, replans: 3 },
        },
      ],
    };
  }
  if (mode === "hazard-hit" && method === "events") {
    return {
      firstSeq: 0,
      lastSeq: 1,
      sequenceGaps: 0,
      events: [
        {
          eventId: "mock-ev-haz",
          seq: 1,
          kind: "hazard",
          elapsedMs: 250,
          planPointer: "/avoid/0",
          payload: { hazardBinding: "haz-lava", witnessedPosition: { x: 143, y: -183, z: 25 }, durationMs: 600 },
        },
      ],
    };
  }
  if (mode === "boss-unreachable" && (method === "path_to" || method === "walk_path" || method === "events")) {
    return {
      ok: false,
      result: "partial",
      remainingYards: 9.0,
      events: [
        {
          eventId: "mock-ev-boss",
          seq: 1,
          kind: "navigation",
          elapsedMs: 350,
          planPointer: "/legs/0/boss",
          payload: { goal: { x: 130, y: -190, z: 25 }, result: "partial", remainingYards: 9.0, replans: 2 },
        },
      ],
    };
  }
  if (mode === "door-block" && (method === "open_object" || method === "gameobjects" || method === "events")) {
    return {
      ok: false,
      state: "ready",
      locked: true,
      events: [
        {
          eventId: "mock-ev-door",
          seq: 1,
          kind: "object",
          elapsedMs: 450,
          planPointer: "/legs/0/after_boss/0/loot_object",
          payload: { objectEntry: 62001, spawnId: 72001, state: "ready", locked: true },
        },
      ],
    };
  }
  if (mode === "unplanned-aggro" && method === "events") {
    return {
      firstSeq: 0,
      lastSeq: 1,
      sequenceGaps: 0,
      events: [
        {
          eventId: "mock-ev-aggro",
          seq: 1,
          kind: "combat",
          elapsedMs: 300,
          planPointer: "/legs/0/pull_groups/0",
          payload: { spawnAlias: "mob-1", templateEntry: 61002, pulls: 2, kills: 1, deaths: 0, unexpected: true },
        },
      ],
    };
  }

  switch (method) {
    case "status":
      return { ok: true, state: "ready", map: 60001, position: { x: 104, y: -198, z: 25 } };
    case "dungeon_status":
      return { ok: true, state: "running", legIndex: 0 };
    case "events":
      return { firstSeq: 0, lastSeq: 0, sequenceGaps: 0, events: [] };
    default:
      return { ok: true, method };
  }
}

export class MockLoopbackRunner {
  private _server: http.Server | null = null;
  private _port = 0;
  private _faultMode: MockFaultMode;
  private _unwrappedResult: boolean;
  private _nextId = 1;
  private _requestCount = 0;
  private _fakePid = 90000;
  private readonly _orphanPids: number[] = [];
  private readonly _killedOrphanPids: number[] = [];
  private _closed = false;

  constructor(options: {
    readonly faultMode?: MockFaultMode;
    readonly unwrappedResult?: boolean;
  } = {}) {
    this._faultMode = options.faultMode ?? "normal";
    this._unwrappedResult = options.unwrappedResult ?? false;
  }

  get port(): number {
    return this._port;
  }

  get baseUrl(): string {
    return `http://127.0.0.1:${this._port}`;
  }

  get faultMode(): MockFaultMode {
    return this._faultMode;
  }

  get requestCount(): number {
    return this._requestCount;
  }

  get orphanPids(): readonly number[] {
    return this._orphanPids;
  }

  get killedOrphanPids(): readonly number[] {
    return this._killedOrphanPids;
  }

  setFaultMode(mode: MockFaultMode): void {
    this._faultMode = mode;
  }

  setUnwrappedResult(unwrapped: boolean): void {
    this._unwrappedResult = unwrapped;
  }

  async listen(): Promise<number> {
    if (this._server) return this._port;
    const server = http.createServer(async (req, res) => {
      this._requestCount++;
      const mode = this._faultMode;

      if (mode === "auth-401") {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }
      if (mode === "auth-403") {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "forbidden" }));
        return;
      }
      if (req.headers.authorization !== `Bearer ${SYNTHETIC_BEARER}`) {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "missing bearer token" }));
        return;
      }
      if (mode === "disconnect-socket") {
        req.socket.destroy();
        return;
      }

      const rawBody = await readRequestBody(req);
      let reqId: number | string = 1;
      let method = "status";
      try {
        const parsed = JSON.parse(new TextDecoder().decode(rawBody)) as { id?: number | string; method?: string };
        reqId = parsed.id ?? 1;
        method = parsed.method ?? "status";
      } catch {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "bad request" }));
        return;
      }

      if (mode === "hang-timeout") {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ jsonrpc: "2.0", id: reqId, result: { ok: true } }));
          }
        }, 500);
        return;
      }
      if (mode === "crash-mid-run" && method !== "status") {
        req.socket.destroy();
        return;
      }
      if (mode === "bad-json") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{not-valid-json");
        return;
      }
      if (mode === "oversized-frame") {
        res.writeHead(200, { "content-type": "application/json" });
        const pad = "x".repeat(MAX_RPC_RESPONSE_BYTES + 16);
        res.end(JSON.stringify({ jsonrpc: "2.0", id: reqId, result: { pad } }));
        return;
      }

      const result = buildMethodResult(method, mode);
      res.writeHead(200, { "content-type": "application/json" });
      if (this._unwrappedResult) {
        res.end(JSON.stringify(result));
      } else {
        res.end(JSON.stringify({ jsonrpc: "2.0", id: reqId, result }));
      }
    });

    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve());
    });
    this._server = server;
    this._port = (server.address() as AddressInfo).port;
    this._closed = false;
    return this._port;
  }

  async close(): Promise<void> {
    if (!this._server || this._closed) return;
    this._closed = true;
    const srv = this._server;
    this._server = null;
    await new Promise<void>((resolve, reject) => {
      srv.close((err) => (err ? reject(err) : resolve()));
      srv.closeAllConnections?.();
    });
  }

  createTransportAdapter(): TransportAdapter {
    const self = this;
    return {
      async start(): Promise<{ readonly pid: number | null }> {
        await self.listen();
        const pid = ++self._fakePid;
        if (self._faultMode === "orphan-pid") {
          self._orphanPids.push(pid);
        }
        return { pid };
      },

      async checkReady(deadlineMs: number, signal: AbortSignal): Promise<boolean> {
        if (self._faultMode === "auth-401" || self._faultMode === "auth-403") {
          return true; // Let caller observe auth failure on RPC or check
        }
        if (self._faultMode === "disconnect-socket") {
          throw new Error("ECONNRESET socket closed during readiness check");
        }
        if (self._faultMode === "hang-timeout") {
          // Wait briefly and return true if within budget, else fail
          if (deadlineMs - Date.now() <= 10) return false;
        }
        const res = await this.sendRpc("status", {}, deadlineMs, signal);
        return res !== null && typeof res === "object";
      },

      async sendRpc(method: string, params: J, deadlineMs: number, signal: AbortSignal): Promise<J> {
        assertLoopbackHost("127.0.0.1");
        const id = self._nextId++;
        const body = frameRequest(id, method, params);
        const timeoutMs = Math.max(1, deadlineMs - Date.now());
        const ac = new AbortController();
        const onParentAbort = (): void => ac.abort(signal.reason);
        signal.addEventListener("abort", onParentAbort, { once: true });
        const timer = setTimeout(() => ac.abort(new Error("RPC_TIMEOUT")), timeoutMs);

        try {
          if (self._faultMode === "crash-mid-run" && method !== "status") {
            throw new Error("process exited unexpectedly (SIGSEGV crash-mid-run)");
          }
          const rawBytes = await new Promise<Uint8Array>((resolve, reject) => {
            const req = http.request(
              {
                hostname: "127.0.0.1",
                port: self._port,
                path: "/rpc",
                method: "POST",
                headers: {
                  "content-type": "application/json",
                  "content-length": String(body.byteLength),
                  authorization: `Bearer ${SYNTHETIC_BEARER}`,
                },
                signal: ac.signal,
              },
              (res) => {
                const chunks: Buffer[] = [];
                res.on("data", (chunk: Buffer) => chunks.push(chunk));
                res.on("end", () => {
                  if (res.statusCode === 401 || res.statusCode === 403) {
                    reject(
                      new HmdError({
                        exit: 3,
                        code: "RPC_AUTH_FAILED",
                        stage: "rpc",
                        message: `HTTP ${res.statusCode} authentication failed`,
                        path: "/rpc",
                        span: null,
                        profile: null,
                        expected: "HTTP 200",
                        observed: res.statusCode,
                        retryable: false,
                      }),
                    );
                    return;
                  }
                  const buf = Buffer.concat(chunks);
                  resolve(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
                });
                res.on("error", reject);
              },
            );
            req.on("error", reject);
            req.write(body);
            req.end();
          });

          return parseResultOrEnvelope(rawBytes, id);
        } catch (err) {
          if (err instanceof HmdError) throw err;
          const msg = err instanceof Error ? err.message : String(err);
          if (ac.signal.aborted && !signal.aborted) {
            throw new HmdError({
              exit: 5,
              code: "RPC_TIMEOUT",
              stage: "rpc",
              message: `Mock RPC "${method}" timed out after ${timeoutMs}ms.`,
              path: null,
              span: null,
              profile: null,
              expected: `response before ${timeoutMs}ms`,
              observed: "timeout",
              retryable: false,
            });
          }
          throw err instanceof Error ? err : new Error(msg);
        } finally {
          clearTimeout(timer);
          signal.removeEventListener("abort", onParentAbort);
        }
      },

      async stop(): Promise<{ readonly clean: boolean }> {
        const isOrphan = self._faultMode === "orphan-pid";
        await self.close();
        return { clean: !isOrphan };
      },

      async killOrphan(pid: number): Promise<boolean> {
        self._killedOrphanPids.push(pid);
        return true;
      },
    };
  }
}
