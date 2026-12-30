import fs from "node:fs";
import path from "node:path";
import { HmdError } from "../../core/errors.ts";
import { sha256 } from "../../core/hash.ts";
import type { J, Sha } from "../../core/types.ts";
import { assertLoopbackHost, assertValidPort } from "../rpc-client.ts";

export type LifecycleState =
  | "unconfigured"
  | "installed"
  | "built"
  | "configured"
  | "starting"
  | "ready"
  | "running"
  | "stopping"
  | "stopped"
  | "crashed"
  | "disconnected"
  | "failed";

export const VALID_TRANSITIONS: Readonly<Record<LifecycleState, readonly LifecycleState[]>> = {
  unconfigured: ["installed", "configured", "failed"],
  installed: ["built", "configured", "failed"],
  built: ["configured", "failed"],
  configured: ["starting", "failed", "stopped"],
  starting: ["ready", "crashed", "disconnected", "failed", "stopping"],
  ready: ["running", "stopping", "crashed", "disconnected", "failed"],
  running: ["stopping", "stopped", "crashed", "disconnected", "failed"],
  stopping: ["stopped", "crashed", "failed"],
  stopped: ["configured", "starting"],
  crashed: ["configured", "starting", "stopped"],
  disconnected: ["configured", "starting", "stopping", "stopped"],
  failed: ["configured", "stopped"],
};

export const READ_ONLY_RPC_METHODS: ReadonlySet<string> = new Set([
  "status",
  "plan_check",
  "path_to",
  "dungeon_status",
  "events",
  "party",
  "units",
  "gameobjects",
  "loot",
  "inventory",
  "death_status",
  "bot_view",
  "map_snapshot",
]);

export type ApprovalSet = {
  readonly g3IsolatedEditsApproved: boolean;
  readonly g4BuildVerified: boolean;
  readonly g5LiveRunApproved: boolean;
  readonly g5ApprovalRef: string | null;
  readonly gameRealmApproved: boolean;
};

export type RunnerLaunchSpec = {
  readonly backendId: "offline-mock" | "turtle-agent" | "tortoisebots" | "combined";
  readonly mode: "mock" | "live";
  readonly executablePath: string | null;
  readonly pinnedBinarySha256: Sha | null;
  readonly rpcHost: string;
  readonly rpcPort: number;
  readonly approvals: ApprovalSet;
  readonly startTimeoutMs: number;
  readonly rpcTimeoutMs: number;
  readonly shutdownTimeoutMs: number;
  readonly maxReadOnlyRetries: number;
};

export type TransportAdapter = {
  start(signal: AbortSignal): Promise<{ readonly pid: number | null }>;
  checkReady(deadlineMs: number, signal: AbortSignal): Promise<boolean>;
  sendRpc(method: string, params: J, deadlineMs: number, signal: AbortSignal): Promise<J>;
  stop(deadlineMs: number, signal: AbortSignal): Promise<{ readonly clean: boolean }>;
  killOrphan?(pid: number): Promise<boolean>;
};

export type StateTransitionRecord = {
  readonly from: LifecycleState;
  readonly to: LifecycleState;
  readonly timestamp: string;
  readonly reason: string;
};

export type OrphanTracker = {
  readonly pid: number;
  readonly recordedAt: string;
  cleaned: boolean;
  cleanupMethod: "graceful" | "orphan-kill" | "none";
};

function redactErrorText(text: string): string {
  return text
    .replace(/\bBearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, "$1[REDACTED]@")
    .replace(/(password|token|secret)\s*[:=]\s*\S+/gi, "$1=[REDACTED]");
}

function validateExecutable(spec: RunnerLaunchSpec): void {
  if (spec.mode === "mock" && spec.executablePath === null) {
    return;
  }
  if (!spec.executablePath) {
    throw new HmdError({
      exit: 2,
      code: "LIFECYCLE_EXECUTABLE_MISSING",
      stage: "lifecycle",
      message: "Executable path is required for live backend runs.",
      path: "/executablePath",
      span: null,
      profile: null,
      expected: "absolute path to verified binary",
      observed: null,
      retryable: false,
    });
  }
  if (!path.isAbsolute(spec.executablePath)) {
    throw new HmdError({
      exit: 2,
      code: "LIFECYCLE_EXECUTABLE_RELATIVE",
      stage: "lifecycle",
      message: `Executable path must be absolute; got "${spec.executablePath}".`,
      path: "/executablePath",
      span: null,
      profile: null,
      expected: "absolute path",
      observed: spec.executablePath,
      retryable: false,
    });
  }
  if (!fs.existsSync(spec.executablePath) || !fs.statSync(spec.executablePath).isFile()) {
    throw new HmdError({
      exit: 4,
      code: "LIFECYCLE_EXECUTABLE_NOT_FOUND",
      stage: "lifecycle",
      message: `Executable file does not exist: ${spec.executablePath}`,
      path: "/executablePath",
      span: null,
      profile: null,
      expected: "existing regular file",
      observed: "missing",
      retryable: false,
    });
  }
  if (spec.pinnedBinarySha256 !== null) {
    const buf = fs.readFileSync(spec.executablePath);
    const actualSha = sha256(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
    if (actualSha !== spec.pinnedBinarySha256) {
      throw new HmdError({
        exit: 4,
        code: "LIFECYCLE_BINARY_DIGEST_MISMATCH",
        stage: "lifecycle",
        message: `Executable SHA-256 mismatch: expected ${spec.pinnedBinarySha256}, observed ${actualSha}.`,
        path: "/pinnedBinarySha256",
        span: null,
        profile: null,
        expected: spec.pinnedBinarySha256,
        observed: actualSha,
        retryable: false,
      });
    }
  }
}

function validateApprovals(spec: RunnerLaunchSpec): void {
  if (spec.mode === "mock") return;
  const missing: string[] = [];
  if (!spec.approvals.g3IsolatedEditsApproved) missing.push("G3");
  if (!spec.approvals.g4BuildVerified) missing.push("G4");
  if (!spec.approvals.g5LiveRunApproved) missing.push("G5");
  if (!spec.approvals.g5ApprovalRef || spec.approvals.g5ApprovalRef.trim().length === 0) {
    missing.push("G5-approval-ref");
  }
  if (!spec.approvals.gameRealmApproved) {
    missing.push("game-realm-approval");
  }
  if (missing.length > 0) {
    throw new HmdError({
      exit: 3,
      code: "LIFECYCLE_APPROVAL_MISSING",
      stage: "lifecycle",
      message: `Live run refused; missing required approvals: ${missing.join(", ")}.`,
      path: "/approvals",
      span: null,
      profile: null,
      expected: ["G3", "G4", "G5", "G5-approval-ref", "game-realm-approval"],
      observed: missing,
      retryable: false,
    });
  }
}

export class BackendLifecycle {
  private _state: LifecycleState;
  private readonly _history: StateTransitionRecord[] = [];
  private _activePid: number | null = null;
  private readonly _orphans: OrphanTracker[] = [];
  private readonly _spec: RunnerLaunchSpec;
  private readonly _transport: TransportAdapter;

  constructor(
    spec: RunnerLaunchSpec,
    transport: TransportAdapter,
    initialState: LifecycleState = "unconfigured",
  ) {
    this._spec = spec;
    this._transport = transport;
    this._state = initialState;
  }

  get state(): LifecycleState {
    return this._state;
  }

  get history(): readonly StateTransitionRecord[] {
    return this._history;
  }

  get activePid(): number | null {
    return this._activePid;
  }

  get orphans(): readonly OrphanTracker[] {
    return this._orphans;
  }

  transition(to: LifecycleState, reason: string): void {
    const allowed = VALID_TRANSITIONS[this._state];
    if (!allowed.includes(to)) {
      throw new HmdError({
        exit: 5,
        code: "LIFECYCLE_INVALID_TRANSITION",
        stage: "lifecycle",
        message: `Invalid lifecycle transition from "${this._state}" to "${to}" (${redactErrorText(reason)}).`,
        path: "/lifecycle/state",
        span: null,
        profile: null,
        expected: [...allowed],
        observed: to,
        retryable: false,
      });
    }
    const prev = this._state;
    this._state = to;
    this._history.push({
      from: prev,
      to,
      timestamp: new Date().toISOString(),
      reason: redactErrorText(reason),
    });
  }

  configure(): void {
    assertLoopbackHost(this._spec.rpcHost);
    assertValidPort(this._spec.rpcPort);
    validateExecutable(this._spec);
    validateApprovals(this._spec);
    this.transition("configured", "Validated loopback endpoint, executable, and gate approvals.");
  }

  async start(signal: AbortSignal = new AbortController().signal): Promise<void> {
    if (this._state !== "configured" && this._state !== "stopped" && this._state !== "crashed" && this._state !== "disconnected") {
      throw new HmdError({
        exit: 5,
        code: "LIFECYCLE_INVALID_STATE",
        stage: "lifecycle",
        message: `Cannot start backend from state "${this._state}".`,
        path: "/lifecycle/state",
        span: null,
        profile: null,
        expected: ["configured", "stopped", "crashed", "disconnected"],
        observed: this._state,
        retryable: false,
      });
    }
    assertLoopbackHost(this._spec.rpcHost);
    assertValidPort(this._spec.rpcPort);
    validateExecutable(this._spec);
    validateApprovals(this._spec);

    this.transition("starting", "Starting backend transport.");
    const deadlineMs = Date.now() + Math.max(1, this._spec.startTimeoutMs);
    try {
      const started = await this._transport.start(signal);
      this._activePid = started.pid;
      if (started.pid !== null) {
        this._orphans.push({
          pid: started.pid,
          recordedAt: new Date().toISOString(),
          cleaned: false,
          cleanupMethod: "none",
        });
      }
      const ready = await this._transport.checkReady(deadlineMs, signal);
      if (!ready) {
        this.transition("failed", "Backend readiness check returned false.");
        throw new HmdError({
          exit: 5,
          code: "LIFECYCLE_NOT_READY",
          stage: "lifecycle",
          message: "Backend did not pass readiness check.",
          path: null,
          span: null,
          profile: null,
          expected: true,
          observed: false,
          retryable: false,
        });
      }
      this.transition("ready", "Backend passed readiness check.");
    } catch (err) {
      if ((this._state as LifecycleState) === "starting") {
        const msg = err instanceof Error ? err.message : String(err);
        if (/disconnect|ECONNRESET|socket/i.test(msg)) {
          this.transition("disconnected", msg);
        } else if (/crash|killed|SIG/i.test(msg)) {
          this.transition("crashed", msg);
        } else {
          this.transition("failed", msg);
        }
      }
      if (err instanceof HmdError) throw err;
      throw new HmdError({
        exit: 5,
        code: "LIFECYCLE_START_FAILED",
        stage: "lifecycle",
        message: `Backend start failed: ${redactErrorText(err instanceof Error ? err.message : String(err))}`,
        path: null,
        span: null,
        profile: null,
        expected: "ready",
        observed: this._state,
        retryable: false,
      });
    }
  }

  markRunning(reason = "Scenario execution started."): void {
    this.transition("running", reason);
  }

  async invokeRpc(
    method: string,
    params: J,
    signal: AbortSignal = new AbortController().signal,
  ): Promise<J> {
    if (this._state !== "ready" && this._state !== "running") {
      throw new HmdError({
        exit: 5,
        code: "LIFECYCLE_NOT_RUNNING",
        stage: "lifecycle",
        message: `Cannot invoke RPC "${method}" in state "${this._state}".`,
        path: "/lifecycle/state",
        span: null,
        profile: null,
        expected: ["ready", "running"],
        observed: this._state,
        retryable: false,
      });
    }

    const isReadOnly = READ_ONLY_RPC_METHODS.has(method);
    const maxAttempts = isReadOnly ? 1 + Math.max(0, this._spec.maxReadOnlyRetries) : 1;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (signal.aborted) {
        throw new HmdError({
          exit: 5,
          code: "CANCELLED",
          stage: "lifecycle",
          message: `RPC "${method}" cancelled before attempt ${attempt}.`,
          path: null,
          span: null,
          profile: null,
          expected: "active signal",
          observed: "aborted",
          retryable: false,
        });
      }
      const deadlineMs = Date.now() + Math.max(1, this._spec.rpcTimeoutMs);
      try {
        return await this._transport.sendRpc(method, params, deadlineMs, signal);
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (err instanceof HmdError && (err.problem.code === "RPC_AUTH_FAILED" || err.problem.exit === 3)) {
          throw err;
        }
        // Mutations are NEVER blindly retried
        if (!isReadOnly) {
          this.classifyRuntimeFailure(msg);
          throw err;
        }
        if (attempt === maxAttempts) {
          this.classifyRuntimeFailure(msg);
          throw err;
        }
      }
    }

    throw lastError;
  }

  private classifyRuntimeFailure(msg: string): void {
    if (this._state !== "ready" && this._state !== "running") return;
    if (/crash|SIGSEGV|SIGKILL|process exited/i.test(msg)) {
      this.transition("crashed", msg);
    } else if (/disconnect|ECONNRESET|socket hang up|closed/i.test(msg)) {
      this.transition("disconnected", msg);
    }
  }

  async stop(signal: AbortSignal = new AbortController().signal): Promise<{
    readonly clean: boolean;
    readonly orphansCleaned: number;
  }> {
    if (this._state === "stopped") {
      return { clean: true, orphansCleaned: 0 };
    }
    if (
      this._state === "ready" ||
      this._state === "running" ||
      this._state === "starting" ||
      this._state === "disconnected"
    ) {
      this.transition("stopping", "Graceful shutdown requested.");
    }

    let clean = false;
    const deadlineMs = Date.now() + Math.max(1, this._spec.shutdownTimeoutMs);
    try {
      const res = await this._transport.stop(deadlineMs, signal);
      clean = res.clean;
      if (clean && this._activePid !== null) {
        const entry = this._orphans.find((o) => o.pid === this._activePid && !o.cleaned);
        if (entry) {
          entry.cleaned = true;
          entry.cleanupMethod = "graceful";
        }
      }
    } catch {
      clean = false;
    }

    let orphansCleaned = 0;
    if (this._transport.killOrphan) {
      for (const orphan of this._orphans) {
        if (!orphan.cleaned) {
          const killed = await this._transport.killOrphan(orphan.pid);
          if (killed) {
            orphan.cleaned = true;
            orphan.cleanupMethod = "orphan-kill";
            orphansCleaned++;
          }
        }
      }
    }

    this._activePid = null;
    if (this._state === "stopping") {
      this.transition(clean || orphansCleaned > 0 ? "stopped" : "failed", clean ? "Graceful stop completed." : "Stop completed via orphan cleanup or failed.");
    } else if (this._state === "crashed" || this._state === "failed") {
      if (orphansCleaned > 0 || clean) {
        this.transition("stopped", "Post-failure orphan cleanup completed.");
      }
    }

    return { clean, orphansCleaned };
  }
}
