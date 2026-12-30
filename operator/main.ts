import { argv, exit, stderr } from "node:process";

// Separate external G5 operator entrypoint.
// Strictly restricted to `playtest attach` with explicit consent flags.
// Has NO exports and is never imported by the offline CLI or src/playtest/.

function getFlag(args: readonly string[], name: string): string | null {
  const prefix = `${name}=`;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg.startsWith(prefix)) {
      const val = arg.slice(prefix.length);
      return val.length > 0 ? val : null;
    }
    if (arg === name) {
      if (i + 1 >= args.length) return null;
      const val = args[i + 1];
      return val && !val.startsWith("--") ? val : null;
    }
  }
  return null;
}

const args = argv.slice(2);
if (args[0] !== "playtest" || args[1] !== "attach") {
  stderr.write(
    JSON.stringify({
      ok: false,
      code: "OPERATOR_COMMAND_RESTRICTED",
      message: "operator/main.ts is restricted exclusively to `playtest attach`.",
    }) + "\n",
  );
  exit(2);
}

const allowLoopback = args.includes("--allow-loopback-test-server");
const approvalRef = getFlag(args, "--approval-ref");
const runnerPath = getFlag(args, "--runner");

if (!allowLoopback || !approvalRef || !runnerPath) {
  stderr.write(
    JSON.stringify({
      ok: false,
      code: "ATTACH_CONSENT_MISSING",
      message:
        "Refused: requires --allow-loopback-test-server, --approval-ref <ALIAS>, and --runner <FILE> under G5 authorization.",
    }) + "\n",
  );
  exit(3);
}

// Fail closed when G5 runtime context is not provisioned.
stderr.write(
  JSON.stringify({
    ok: false,
    code: "ATTACH_G5_NOT_AUTHORIZED",
    message:
      "Refused: G5 isolated test server attachment is disabled in this scaffold/offline build. No socket or subprocess was started. See operator/slot.ts and docs/project/v42-authorization-register.md (AUTH-05).",
    operatorModule: "operator/slot.ts",
    authorizationRef: "AUTH-05",
    registerPath: "docs/project/v42-authorization-register.md",
  }) + "\n",
);
exit(6);
