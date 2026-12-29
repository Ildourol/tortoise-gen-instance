import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { HmdError } from "../src/core/errors.ts";
import type { J } from "../src/core/types.ts";
import {
  MAX_RPC_FRAME_BYTES,
  MAX_RPC_RESPONSE_BYTES,
  assertLoopbackHost,
  call,
  frameRequest,
  parseResponse,
} from "../src/playtest/rpc-client.ts";

const SYNTHETIC_TOKEN = "syn-test-token-do-not-use";

type MockMode =
  | "ok"
  | "wrong-id"
  | "malformed-json"
  | "batch"
  | "both-result-error"
  | "unauthorized"
  | "delay";

let server: http.Server;
let port = 0;
let mockMode: MockMode = "ok";
let requestCount = 0;

function readBody(req: http.IncomingMessage): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const buf = Buffer.concat(chunks);
      resolve(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
    });
    req.on("error", reject);
  });
}

function sendHttpRpc(
  host: string,
  targetPort: number,
  expectedId: number,
): (m: string, p: J, d: number, a: AbortSignal) => Promise<J> {
  return async (method, params, _deadline, signal) => {
    assertLoopbackHost(host);
    const body = frameRequest(expectedId, method, params);
    const rawResp = await new Promise<Uint8Array>((resolve, reject) => {
      const req = http.request(
        {
          hostname: host,
          port: targetPort,
          path: "/rpc",
          method: "POST",
          headers: {
            "content-type": "application/json",
            "content-length": String(body.byteLength),
            authorization: `Bearer ${SYNTHETIC_TOKEN}`,
          },
          signal,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () => {
            if (res.statusCode === 401 || res.statusCode === 403) {
              reject(new Error(`HTTP ${res.statusCode} Unauthorized`));
              return;
            }
            const buf = Buffer.concat(chunks);
            resolve(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
          });
        },
      );
      req.on("error", reject);
      req.write(body);
      req.end();
    });
    const text = new TextDecoder().decode(rawResp);
    try {
      return JSON.parse(text) as J;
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
  };
}

describe("IMPL-13 mock loopback JSON-RPC server", () => {
  before(async () => {
    server = http.createServer(async (req, res) => {
      requestCount++;
      if (mockMode === "unauthorized" || req.headers.authorization !== `Bearer ${SYNTHETIC_TOKEN}`) {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }
      const body = await readBody(req);
      if (body.byteLength > MAX_RPC_FRAME_BYTES) {
        res.writeHead(413, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "too large" }));
        return;
      }
      const parsed = JSON.parse(new TextDecoder().decode(body)) as { id: number; method: string };

      if (mockMode === "delay") {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ jsonrpc: "2.0", id: parsed.id, result: { ok: true } }));
          }
        }, 400);
        return;
      }
      if (mockMode === "wrong-id") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: parsed.id + 99, result: { ok: true } }));
        return;
      }
      if (mockMode === "malformed-json") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{not-json");
        return;
      }
      if (mockMode === "batch") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify([{ jsonrpc: "2.0", id: parsed.id, result: { ok: true } }]));
        return;
      }
      if (mockMode === "both-result-error") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: parsed.id,
            result: { ok: true },
            error: { code: -32000, message: "conflict" },
          }),
        );
        return;
      }

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: parsed.id,
          result: { ok: true, method: parsed.method },
        }),
      );
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    port = (server.address() as AddressInfo).port;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("performs framed round-trip over literal 127.0.0.1 ephemeral port", async () => {
    mockMode = "ok";
    const result = await call(
      "status",
      { slot: "slot-0" },
      Date.now() + 2000,
      new AbortController().signal,
      sendHttpRpc("127.0.0.1", port, 1),
      1,
    );
    assert.deepEqual({ ...(result as Record<string, unknown>) }, { ok: true, method: "status" });
  });

  it("enforces exact 65536-byte frame acceptance and 65537-byte rejection", () => {
    const prefix = '{"jsonrpc":"2.0","id":1,"method":"status","params":{"pad":"';
    const suffix = '"}}';
    const overhead = new TextEncoder().encode(prefix + suffix).byteLength;

    const exact = frameRequest(1, "status", { pad: "a".repeat(MAX_RPC_FRAME_BYTES - overhead) });
    assert.equal(exact.byteLength, MAX_RPC_FRAME_BYTES);

    assert.throws(
      () => frameRequest(1, "status", { pad: "a".repeat(MAX_RPC_FRAME_BYTES - overhead + 1) }),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_FRAME_LIMIT",
    );
  });

  it("rejects non-loopback hosts with zero HTTP connections", async () => {
    const beforeCount = requestCount;
    for (const badHost of ["localhost", "::1", "[::1]", "127.0.0.2", "0x7f000001", "http://127.0.0.1"]) {
      assert.throws(
        () => assertLoopbackHost(badHost),
        (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_NON_LOOPBACK",
      );
      await assert.rejects(
        () =>
          call(
            "status",
            { host: badHost },
            Date.now() + 1000,
            new AbortController().signal,
            sendHttpRpc("127.0.0.1", port, 2),
          ),
        (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_NON_LOOPBACK",
      );
    }
    assert.equal(requestCount, beforeCount);
  });

  it("rejects wrong ID, malformed JSON, batch, and result+error envelope", async () => {
    mockMode = "wrong-id";
    await assert.rejects(
      () => call("status", {}, Date.now() + 2000, new AbortController().signal, sendHttpRpc("127.0.0.1", port, 3), 3),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_ID_MISMATCH",
    );

    mockMode = "malformed-json";
    await assert.rejects(
      () => call("status", {}, Date.now() + 2000, new AbortController().signal, sendHttpRpc("127.0.0.1", port, 4), 4),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_MALFORMED_JSON",
    );

    mockMode = "batch";
    await assert.rejects(
      () => call("status", {}, Date.now() + 2000, new AbortController().signal, sendHttpRpc("127.0.0.1", port, 5), 5),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_BATCH_REJECTED",
    );

    mockMode = "both-result-error";
    await assert.rejects(
      () => call("status", {}, Date.now() + 2000, new AbortController().signal, sendHttpRpc("127.0.0.1", port, 6), 6),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_ENVELOPE_EXCLUSIVITY",
    );
  });

  it("maps HTTP 401/403 to exit 3 RPC_AUTH_FAILED", async () => {
    mockMode = "unauthorized";
    await assert.rejects(
      () => call("status", {}, Date.now() + 2000, new AbortController().signal, sendHttpRpc("127.0.0.1", port, 7)),
      (err: unknown) =>
        err instanceof HmdError && err.problem.exit === 3 && err.problem.code === "RPC_AUTH_FAILED",
    );
  });

  it("enforces timeout and AbortSignal cancellation", async () => {
    mockMode = "delay";
    await assert.rejects(
      () => call("status", {}, Date.now() + 60, new AbortController().signal, sendHttpRpc("127.0.0.1", port, 8)),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_TIMEOUT",
    );

    const ac = new AbortController();
    setTimeout(() => ac.abort(), 30);
    await assert.rejects(
      () => call("status", {}, Date.now() + 5000, ac.signal, sendHttpRpc("127.0.0.1", port, 9)),
      (err: unknown) => err instanceof HmdError && err.problem.code === "CANCELLED",
    );
  });

  it("rejects disallowed RPC methods before dispatch", async () => {
    const beforeCount = requestCount;
    await assert.rejects(
      () =>
        call(
          "gm_teleport",
          {},
          Date.now() + 2000,
          new AbortController().signal,
          sendHttpRpc("127.0.0.1", port, 10),
        ),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_METHOD_DISALLOWED",
    );
    assert.equal(requestCount, beforeCount);
  });

  it("allows 1 MiB RPC response and rejects 1 MiB + 1 byte", () => {
    const prefix = '{"jsonrpc":"2.0","id":1,"result":{"pad":"';
    const suffix = '"}}';
    const overhead = new TextEncoder().encode(prefix + suffix).byteLength;
    const okBytes = new TextEncoder().encode(
      `${prefix}${"x".repeat(MAX_RPC_RESPONSE_BYTES - overhead)}${suffix}`,
    );
    assert.equal(okBytes.byteLength, MAX_RPC_RESPONSE_BYTES);
    const parsed = parseResponse(okBytes, 1) as { pad: string };
    assert.equal(parsed.pad.length, MAX_RPC_RESPONSE_BYTES - overhead);

    const tooBig = new TextEncoder().encode(
      `${prefix}${"x".repeat(MAX_RPC_RESPONSE_BYTES - overhead + 1)}${suffix}`,
    );
    assert.throws(
      () => parseResponse(tooBig, 1),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_FRAME_LIMIT",
    );
  });

  it("redacts Bearer tokens and URL credentials in RPC errors", async () => {
    const secret = "super-secret-token-xyz";
    await assert.rejects(
      () =>
        call(
          "status",
          {},
          Date.now() + 1000,
          new AbortController().signal,
          async () => {
            throw new Error(`request to http://user:pass@127.0.0.1/rpc failed with Bearer ${secret}`);
          },
        ),
      (err: unknown) => {
        if (!(err instanceof HmdError)) return false;
        const msg = err.problem.message;
        const obs = String(err.problem.observed);
        assert.ok(!msg.includes(secret), "token leaked in message");
        assert.ok(!msg.includes("user:pass"), "URL creds leaked in message");
        assert.ok(!obs.includes(secret), "token leaked in observed");
        assert.ok(msg.includes("Bearer [REDACTED]"));
        assert.ok(msg.includes("http://[REDACTED]@"));
        return true;
      },
    );
  });

  it("rejects nested non-loopback host, non-string host, and invalid string port in params", async () => {
    const noopSend = async (): Promise<J> => ({ jsonrpc: "2.0", id: 1, result: { ok: true } });
    await assert.rejects(
      () => call("status", { nested: { host: "evil.example" } }, Date.now() + 1000, new AbortController().signal, noopSend),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_NON_LOOPBACK",
    );
    await assert.rejects(
      () => call("status", { host: 12345 }, Date.now() + 1000, new AbortController().signal, noopSend),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_NON_LOOPBACK",
    );
    await assert.rejects(
      () => call("status", { nested: { port: "99999" } }, Date.now() + 1000, new AbortController().signal, noopSend),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_INVALID_PORT",
    );
    await assert.rejects(
      () => call("status", { port: "18080/bad" }, Date.now() + 1000, new AbortController().signal, noopSend),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_INVALID_PORT",
    );
  });
});
