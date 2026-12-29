import { HmdError } from "../core/errors.ts";
import { commit } from "../core/fs-safe.ts";
import { canonical, sha256 } from "../core/hash.ts";
import type {
  Build,
  Ctx,
  FileData,
  J,
  Path,
  Receipt,
  Root,
  Verified,
} from "../core/types.ts";
import { assemble } from "./index.ts";
import { BUNDLE_PATHS } from "./layout.ts";
import { manifest } from "./manifest.ts";
import { verify } from "./verify.ts";

export async function publish(
  b: Build,
  parent: Root,
  dest: Path,
): Promise<Receipt> {
  const closed = assemble(b);
  const manifestDoc = manifest(b, closed);
  const manifestBytes = canonical(manifestDoc as unknown as J);

  const receipt: Receipt = {
    bundleId: manifestDoc.bundleId,
    manifestSha256: sha256(manifestBytes),
    manifestByteCount: manifestBytes.byteLength,
  };

  // Stage all closed members first, manifest last
  const files: FileData[] = [
    ...closed.map((m) => ({ path: m.path, bytes: m.bytes })),
    { path: BUNDLE_PATHS.manifest, bytes: manifestBytes },
  ];

  const ctx = b.scene.input.ctx;
  await commit(
    parent,
    dest,
    files,
    false,
    async (stage) => {
      await verify(stage, receipt, ctx);
    },
    ctx.signal,
  );

  return receipt;
}

export async function copy(
  v: Verified,
  parent: Root,
  dest: Path,
  c: Ctx,
): Promise<Receipt> {
  const manifestBytes = canonical(v.manifest as unknown as J);
  const actualSha = sha256(manifestBytes);
  if (
    manifestBytes.byteLength !== v.receipt.manifestByteCount ||
    actualSha !== v.receipt.manifestSha256
  ) {
    throw new HmdError({
      exit: 2,
      code: "COPY_MANIFEST_MISMATCH",
      stage: "publish",
      message: "Verified manifest bytes do not match receipt digest/size.",
      path: BUNDLE_PATHS.manifest,
      span: null,
      profile: null,
      expected: `${v.receipt.manifestByteCount}:${v.receipt.manifestSha256}`,
      observed: `${manifestBytes.byteLength}:${actualSha}`,
      retryable: false,
    });
  }

  const files: FileData[] = [
    ...v.members.map((m) => ({ path: m.path, bytes: m.bytes })),
    { path: BUNDLE_PATHS.manifest, bytes: manifestBytes },
  ];

  await commit(
    parent,
    dest,
    files,
    false,
    async (stage) => {
      await verify(stage, v.receipt, c);
    },
    c.signal,
  );

  return v.receipt;
}
