import path from "node:path";
import { HmdError } from "../core/errors.ts";
import { member, read, scan } from "../core/fs-safe.ts";
import { sha256 } from "../core/hash.ts";
import { parse } from "../core/json.ts";
import { validate } from "../core/registry.ts";
import type {
  Ctx,
  Manifest,
  Member,
  Receipt,
  Root,
  Spec,
  Verified,
} from "../core/types.ts";
import { inspect as inspectAdt } from "../formats/adt/verify.ts";
import { inspect as inspectBlp } from "../formats/blp/verify.ts";
import { inspect as inspectDbc } from "../formats/dbc/verify.ts";
import { inspect as inspectMpq } from "../formats/mpq/verify.ts";
import { inspect as inspectWdl } from "../formats/wdl/verify.ts";
import { inspect as inspectWdt } from "../formats/wdt/verify.ts";
import { check as playtestCheck } from "../playtest/index.ts";
import { pixels } from "../preview/png.ts";
import { checkPairs as serverCheckPairs } from "../server-export/index.ts";
import { BUNDLE_PATHS } from "./layout.ts";

function failVerify(
  exit: 2 | 3 | 6,
  code: string,
  message: string,
  filePath: string | null = null,
  expected: string | number | null = null,
  observed: string | number | null = null,
): never {
  throw new HmdError({
    exit,
    code,
    stage: "verify",
    message,
    path: filePath,
    span: null,
    profile: null,
    expected,
    observed,
    retryable: false,
  });
}

function assertNoErrorFindings(
  label: string,
  filePath: string,
  findings: readonly { readonly severity: string; readonly code: string; readonly message: string }[],
): void {
  const err = findings.find((f) => f.severity === "error");
  if (err) {
    failVerify(
      2,
      err.code,
      `${label} verification failed for "${filePath}": ${err.message}`,
      filePath,
    );
  }
}

export async function verify(
  root: Root,
  receipt: Receipt,
  c: Ctx,
): Promise<Verified> {
  // Validate receipt shape strictly
  const receiptBytes = new TextEncoder().encode(JSON.stringify(receipt));
  const validatedReceipt = validate("receipt", parse(receiptBytes, c.limits));

  // Read bundle-manifest.json independently from disk
  const manifestBytes = await read(root, BUNDLE_PATHS.manifest, c.limits.jsonBytes);
  const actualManifestSha = sha256(manifestBytes);
  if (
    manifestBytes.byteLength !== validatedReceipt.manifestByteCount ||
    actualManifestSha !== validatedReceipt.manifestSha256
  ) {
    failVerify(
      2,
      "RECEIPT_MANIFEST_MISMATCH",
      `Stale or mismatched receipt: expected ${validatedReceipt.manifestByteCount}:${validatedReceipt.manifestSha256}, observed ${manifestBytes.byteLength}:${actualManifestSha}.`,
      BUNDLE_PATHS.manifest,
      `${validatedReceipt.manifestByteCount}:${validatedReceipt.manifestSha256}`,
      `${manifestBytes.byteLength}:${actualManifestSha}`,
    );
  }

  const parsedManifest = parse(manifestBytes, c.limits);
  const rawObj = parsedManifest.value;
  if (rawObj === null || typeof rawObj !== "object" || Array.isArray(rawObj)) {
    failVerify(2, "MANIFEST_INVALID", "bundle-manifest.json must be a JSON object.", BUNDLE_PATHS.manifest);
  }
  const version = (rawObj as Readonly<Record<string, unknown>>)["schemaVersion"];
  const manifestDoc: Manifest =
    version === 1
      ? validate("v1/bundle-manifest", parsedManifest)
      : validate("bundle-manifest", parsedManifest);

  if (manifestDoc.bundleId !== validatedReceipt.bundleId) {
    failVerify(
      2,
      "RECEIPT_BUNDLE_ID_MISMATCH",
      `Receipt bundleId "${validatedReceipt.bundleId}" does not match manifest bundleId "${manifestDoc.bundleId}".`,
      BUNDLE_PATHS.manifest,
      validatedReceipt.bundleId,
      manifestDoc.bundleId,
    );
  }

  // Scan disk tree independently to detect missing, extra, or tampered files
  const diskFiles = await scan(root, c.limits);
  const diskByPath = new Map<string, Uint8Array>();
  for (const f of diskFiles) {
    diskByPath.set(f.path, f.bytes);
  }

  const declaredPaths = new Set<string>([BUNDLE_PATHS.manifest]);
  const members: Member[] = [];
  const baseSpec: Spec = { ctx: c, table: null, siblings: [] };
  const mpqActualByPath = new Map<
    string,
    Map<string, { readonly sha256: string; readonly byteCount: number; readonly path: string }>
  >();

  for (const art of manifestDoc.artifacts) {
    const safePath = member(art.path);
    if (declaredPaths.has(safePath)) {
      failVerify(2, "MANIFEST_DUPLICATE_ARTIFACT", `Duplicate artifact path "${safePath}" in manifest.`, safePath);
    }
    declaredPaths.add(safePath);

    const bytes = diskByPath.get(safePath);
    if (bytes === undefined) {
      failVerify(2, "BUNDLE_MISSING_FILE", `Declared artifact "${safePath}" is missing on disk.`, safePath);
    }

    const actualSha = sha256(bytes);
    if (bytes.byteLength !== art.byteCount || actualSha !== art.sha256) {
      failVerify(
        2,
        "BUNDLE_DIGEST_MISMATCH",
        `Artifact "${safePath}" digest/size mismatch: expected ${art.byteCount}:${art.sha256}, observed ${bytes.byteLength}:${actualSha}.`,
        safePath,
        `${art.byteCount}:${art.sha256}`,
        `${bytes.byteLength}:${actualSha}`,
      );
    }

    // Independent format verification by artifact role (also force MPQ inspection on patch-*.mpq)
    const lowerBase = path.posix.basename(safePath).toLowerCase();
    const isPatchMpq = lowerBase.startsWith("patch-") && lowerBase.endsWith(".mpq");
    const effectiveRole = art.role === "client-mpq" || isPatchMpq ? "client-mpq" : art.role;

    switch (effectiveRole) {
      case "client-mpq": {
        const ins = inspectMpq(bytes, baseSpec);
        assertNoErrorFindings("MPQ", safePath, ins.findings);
        const actualByUpper = new Map<string, { readonly sha256: string; readonly byteCount: number; readonly path: string }>();
        for (const entry of ins.members) {
          const norm = entry.path.replaceAll("\\", "/").toUpperCase();
          if (norm === "(LISTFILE)") continue;
          actualByUpper.set(norm, entry);
        }
        if (actualByUpper.size === 0) {
          failVerify(2, "MPQ_EMPTY_ARCHIVE", `MPQ "${safePath}" contains no payload members.`, safePath);
        }
        if (art.archiveMembers) {
          for (const exp of art.archiveMembers) {
            const key = exp.logicalPath.replaceAll("\\", "/").toUpperCase();
            const act = actualByUpper.get(key);
            if (!act) {
              failVerify(2, "MPQ_MISSING_MEMBER", `MPQ missing declared logical member "${exp.logicalPath}".`, safePath);
            }
            if (act.sha256 !== exp.sha256) {
              failVerify(2, "MPQ_MEMBER_DIGEST_MISMATCH", `MPQ member "${exp.logicalPath}" SHA-256 mismatch.`, safePath);
            }
            if ("byteCount" in exp && typeof exp.byteCount === "number" && act.byteCount !== exp.byteCount) {
              failVerify(2, "MPQ_MEMBER_SIZE_MISMATCH", `MPQ member "${exp.logicalPath}" byte count mismatch.`, safePath);
            }
          }
          if (actualByUpper.size !== art.archiveMembers.length) {
            failVerify(
              2,
              "MPQ_MEMBER_COUNT_MISMATCH",
              `MPQ contains ${actualByUpper.size} member(s), manifest declares ${art.archiveMembers.length}.`,
              safePath,
            );
          }
        }
        mpqActualByPath.set(safePath, actualByUpper);
        break;
      }
      case "client-adt": {
        const ins = inspectAdt(bytes, baseSpec);
        assertNoErrorFindings("ADT", safePath, ins.findings);
        break;
      }
      case "client-wdt": {
        const ins = inspectWdt(bytes, baseSpec);
        assertNoErrorFindings("WDT", safePath, ins.findings);
        break;
      }
      case "client-wdl": {
        const ins = inspectWdl(bytes, baseSpec);
        assertNoErrorFindings("WDL", safePath, ins.findings);
        break;
      }
      case "client-dbc": {
        const tableName = path.posix.basename(safePath, ".dbc");
        const ins = inspectDbc(bytes, { ...baseSpec, table: tableName });
        assertNoErrorFindings("DBC", safePath, ins.findings);
        break;
      }
      case "client-blp": {
        const ins = inspectBlp(bytes, baseSpec);
        assertNoErrorFindings("BLP", safePath, ins.findings);
        break;
      }
      case "preview-png": {
        const img = pixels(bytes, c.limits);
        if (art.preview) {
          if (img.width !== art.preview.widthPx || img.height !== art.preview.heightPx) {
            failVerify(
              2,
              "PREVIEW_DIMENSIONS_MISMATCH",
              `PNG dimensions ${img.width}x${img.height} do not match manifest ${art.preview.widthPx}x${art.preview.heightPx}.`,
              safePath,
            );
          }
        }
        break;
      }
      default:
        break;
    }

    members.push({
      path: safePath,
      bytes,
      sha256: actualSha,
      byteCount: bytes.byteLength,
      role: art.role,
      logicalPath: null,
      pairId: art.pairId ?? null,
    });
  }

  // Reject any extra/untracked file on disk
  for (const diskPath of diskByPath.keys()) {
    if (!declaredPaths.has(diskPath)) {
      failVerify(2, "BUNDLE_EXTRA_FILE", `Unexpected untracked file "${diskPath}" in bundle tree.`, diskPath);
    }
  }

  const membersByPath = new Map<string, Member>();
  for (const m of members) {
    membersByPath.set(m.path, m);
  }

  // Cross-check client/archive-index.txt against loose members and MPQ internal members
  const archiveIndexMember = membersByPath.get(BUNDLE_PATHS.clientArchiveIndex);
  if (archiveIndexMember) {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(archiveIndexMember.bytes);
    const indexRows = new Map<string, { readonly loosePath: string; readonly byteCount: number; readonly sha256: string }>();
    for (const rawLine of text.split("\n")) {
      const line = rawLine.trim();
      if (line.length === 0 || line.startsWith("#")) continue;
      const parts = line.split("\t");
      if (parts.length !== 4) {
        failVerify(
          2,
          "ARCHIVE_INDEX_INVALID",
          `Invalid archive-index.txt row: expected 4 tab-separated columns.`,
          BUNDLE_PATHS.clientArchiveIndex,
        );
      }
      const logical = parts[0]!.replaceAll("\\", "/");
      const loosePath = parts[1]!;
      const byteCount = Number(parts[2]!);
      const expectedSha = parts[3]!;
      if (!Number.isSafeInteger(byteCount) || byteCount < 0 || !/^[0-9a-f]{64}$/.test(expectedSha)) {
        failVerify(
          2,
          "ARCHIVE_INDEX_INVALID",
          `Malformed byteCount or sha256 in archive-index.txt for "${logical}".`,
          BUNDLE_PATHS.clientArchiveIndex,
        );
      }
      const looseMember = membersByPath.get(loosePath);
      if (!looseMember) {
        failVerify(
          2,
          "ARCHIVE_INDEX_MISSING_LOOSE",
          `archive-index.txt references missing loose file "${loosePath}".`,
          BUNDLE_PATHS.clientArchiveIndex,
        );
      }
      if (looseMember.byteCount !== byteCount || looseMember.sha256 !== expectedSha) {
        failVerify(
          2,
          "ARCHIVE_INDEX_DIGEST_MISMATCH",
          `archive-index.txt digest/size mismatch for "${loosePath}".`,
          BUNDLE_PATHS.clientArchiveIndex,
        );
      }
      const upperKey = logical.toUpperCase();
      if (indexRows.has(upperKey)) {
        failVerify(
          2,
          "ARCHIVE_INDEX_DUPLICATE",
          `Duplicate logical path "${logical}" in archive-index.txt.`,
          BUNDLE_PATHS.clientArchiveIndex,
        );
      }
      indexRows.set(upperKey, { loosePath, byteCount, sha256: expectedSha });
    }

    for (const [mpqPath, actualByUpper] of mpqActualByPath.entries()) {
      if (indexRows.size !== actualByUpper.size) {
        failVerify(
          2,
          "ARCHIVE_INDEX_MPQ_MISMATCH",
          `archive-index.txt lists ${indexRows.size} member(s) but MPQ "${mpqPath}" contains ${actualByUpper.size}.`,
          BUNDLE_PATHS.clientArchiveIndex,
        );
      }
      for (const [upperKey, row] of indexRows.entries()) {
        const act = actualByUpper.get(upperKey);
        if (!act || act.byteCount !== row.byteCount || act.sha256 !== row.sha256) {
          failVerify(
            2,
            "ARCHIVE_INDEX_MPQ_MISMATCH",
            `archive-index.txt entry "${upperKey}" does not match MPQ "${mpqPath}" member contents.`,
            BUNDLE_PATHS.clientArchiveIndex,
          );
        }
      }
    }
  }

  // Cross-check server/id-allocation.json schema & internal consistency
  const allocMember = membersByPath.get(BUNDLE_PATHS.idAllocation);
  let actualAllocSha: string | null = null;
  if (allocMember) {
    actualAllocSha = allocMember.sha256;
    const allocDoc = validate("v1/id-allocation", parse(allocMember.bytes, c.limits));
    if (allocDoc.profileId !== manifestDoc.subject.targetProfileId) {
      failVerify(
        2,
        "ALLOCATION_PROFILE_MISMATCH",
        `id-allocation.json profileId "${allocDoc.profileId}" does not match manifest "${manifestDoc.subject.targetProfileId}".`,
        BUNDLE_PATHS.idAllocation,
      );
    }
    const seenSymbols = new Set<string>();
    const seenDomainIds = new Map<string, Set<number>>();
    for (const entry of allocDoc.entries) {
      const sym = `${entry.namespace}/${entry.id}`;
      if (seenSymbols.has(sym)) {
        failVerify(2, "ALLOCATION_DUPLICATE_SYMBOL", `Duplicate allocation symbol "${sym}".`, BUNDLE_PATHS.idAllocation);
      }
      seenSymbols.add(sym);
      const dom = entry.scope?.physicalDomain ?? entry.namespace;
      const domSet = seenDomainIds.get(dom) ?? new Set<number>();
      if (domSet.has(entry.numericId)) {
        failVerify(
          2,
          "ALLOCATION_COLLISION",
          `Duplicate numericId ${entry.numericId} in domain "${dom}".`,
          BUNDLE_PATHS.idAllocation,
        );
      }
      domSet.add(entry.numericId);
      seenDomainIds.set(dom, domSet);
    }
  }

  // Cross-check server/ownership/*.json schema, allocationSha256, and ownershipRef digests
  for (const m of members) {
    const isOwnership =
      m.role === "server-ownership" ||
      (m.path.startsWith("server/ownership/") && m.path.endsWith(".json"));
    if (!isOwnership) continue;

    const ownerDoc = validate("ownership", parse(m.bytes, c.limits));
    if (actualAllocSha !== null && ownerDoc.allocationSha256 !== actualAllocSha) {
      failVerify(
        2,
        "OWNERSHIP_ALLOCATION_MISMATCH",
        `Ownership "${m.path}" allocationSha256 "${ownerDoc.allocationSha256}" does not match "${BUNDLE_PATHS.idAllocation}" digest "${actualAllocSha}".`,
        m.path,
      );
    }
    const expectedRef = `owner-${m.sha256.slice(0, 56)}`;
    for (const pair of manifestDoc.rollbackPairs) {
      if ("ownershipPath" in pair && pair.ownershipPath === m.path && pair.ownershipRef !== expectedRef) {
        failVerify(
          2,
          "OWNERSHIP_REF_MISMATCH",
          `Rollback pair "${pair.id}" ownershipRef "${pair.ownershipRef}" does not match computed "${expectedRef}".`,
          m.path,
        );
      }
    }
  }

  const verified: Verified = {
    manifest: manifestDoc,
    receipt: {
      bundleId: validatedReceipt.bundleId,
      manifestSha256: validatedReceipt.manifestSha256,
      manifestByteCount: validatedReceipt.manifestByteCount,
    },
    members,
  };

  // Verify SQL rollback pairs independently
  if (manifestDoc.rollbackPairs.length > 0) {
    const pairChecks = serverCheckPairs(verified, null);
    for (const pc of pairChecks) {
      if (!pc.markers || pc.prerequisites.length > 0) {
        failVerify(
          2,
          "SERVER_PAIR_INVALID",
          `Rollback pair "${pc.id}" failed verification: markers=${pc.markers}, prerequisites=[${pc.prerequisites.join(", ")}].`,
          null,
        );
      }
    }
  }

  // Verify playtest plan and bindings independently
  if (manifestDoc.playtest) {
    const ptFindings = playtestCheck(verified, c);
    assertNoErrorFindings("Playtest", manifestDoc.playtest.planPath, ptFindings);
  }

  return verified;
}
