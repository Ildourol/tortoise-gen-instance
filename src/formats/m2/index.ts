import { view } from "../../core/binary.ts";
import { rational } from "../../core/coords.ts";
import { HmdError } from "../../core/errors.ts";
import { sha256 } from "../../core/hash.ts";
import type {
  Box,
  Bytes,
  Finding,
  Inspection,
  Length,
  Model,
  Offset,
  Path,
  Q,
  RecordData,
  Span,
  Spec,
} from "../../core/types.ts";

const MD20_MIN_HEADER = 0x104;
const latin1 = new TextDecoder("latin1");

function fail(code: string, message: string, expected: string | number | null, observed: string | number | null): never {
  throw new HmdError({
    exit: 2,
    code,
    stage: "m2",
    message,
    path: null,
    span: null,
    profile: null,
    expected,
    observed,
    retryable: false,
  });
}

function copyBytes(src: Bytes): Bytes {
  const out = new Uint8Array(src.byteLength);
  out.set(src);
  return out;
}

function floatToQ(v: number): Q {
  if (!Number.isFinite(v)) {
    fail("M2_NONFINITE_FLOAT", `Non-finite float encountered in M2 bounding box: ${v}.`, "finite float", String(v));
  }
  if (v === 0) return [0n, 1n];
  return rational(BigInt(Math.round(v * 1_000_000)), 1_000_000n);
}

function readBox(dv: DataView, offset: number): Box {
  return {
    min: [
      floatToQ(dv.getFloat32(offset, true)),
      floatToQ(dv.getFloat32(offset + 4, true)),
      floatToQ(dv.getFloat32(offset + 8, true)),
    ],
    max: [
      floatToQ(dv.getFloat32(offset + 12, true)),
      floatToQ(dv.getFloat32(offset + 16, true)),
      floatToQ(dv.getFloat32(offset + 20, true)),
    ],
  };
}

function readArrayRef(dv: DataView, offset: number): { count: number; offset: number } {
  return {
    count: dv.getUint32(offset, true),
    offset: dv.getUint32(offset + 4, true),
  };
}

function parseM2Core(b: Bytes): {
  readonly version: number;
  readonly records: readonly RecordData[];
  readonly spans: readonly Span[];
  readonly dependencies: readonly Path[];
  readonly bounds: Box;
  readonly header: Record<string, number | string>;
  readonly findings: Finding[];
} {
  if (b.byteLength < MD20_MIN_HEADER) {
    fail("M2_TRUNCATED_HEADER", `M2 buffer shorter than MD20 header (${b.byteLength} < ${MD20_MIN_HEADER}).`, MD20_MIN_HEADER, b.byteLength);
  }
  const magic = String.fromCharCode(b[0]!, b[1]!, b[2]!, b[3]!);
  if (magic !== "MD20") {
    fail("M2_INVALID_MAGIC", `Expected MD20 magic header, got "${magic}".`, "MD20", magic);
  }

  const dv = view(b, 0, MD20_MIN_HEADER);
  const version = dv.getUint32(0x04, true);
  if (version !== 256 && version !== 257) {
    fail("M2_UNSUPPORTED_VERSION", `Unsupported MD20 version ${version} (expected 256 or 257).`, "256|257", version);
  }

  const findings: Finding[] = [];
  const spans: Span[] = [
    {
      tag: "MD20_HEADER",
      start: 0 as Offset,
      size: MD20_MIN_HEADER as Length,
      parent: null,
    },
  ];

  const nameRef = readArrayRef(dv, 0x08);
  let name = "";
  if (nameRef.count > 0) {
    if (BigInt(nameRef.offset) + BigInt(nameRef.count) > BigInt(b.byteLength)) {
      findings.push({
        code: "M2_NAME_OOB",
        severity: "error",
        phase: "structure",
        message: `M2 name array (${nameRef.offset}+${nameRef.count}) exceeds buffer length ${b.byteLength}.`,
      });
    } else {
      name = latin1.decode(b.subarray(nameRef.offset, nameRef.offset + nameRef.count)).replace(/\0.*$/s, "");
      spans.push({
        tag: "NAME",
        start: nameRef.offset as Offset,
        size: nameRef.count as Length,
        parent: 0,
      });
    }
  }

  const verticesRef = readArrayRef(dv, 0x44);
  const texturesRef = readArrayRef(dv, 0x5c);
  const bounds = readBox(dv, 0xb4);
  const boundingSphereRadius = dv.getFloat32(0xcc, true);
  if (!Number.isFinite(boundingSphereRadius)) {
    fail("M2_NONFINITE_FLOAT", `Non-finite M2 boundingSphereRadius: ${boundingSphereRadius}.`, "finite float", String(boundingSphereRadius));
  }
  const collisionBox = readBox(dv, 0xd0);
  const collisionSphereRadius = dv.getFloat32(0xe8, true);
  if (!Number.isFinite(collisionSphereRadius)) {
    fail("M2_NONFINITE_FLOAT", `Non-finite M2 collisionSphereRadius: ${collisionSphereRadius}.`, "finite float", String(collisionSphereRadius));
  }
  const colTrisRef = readArrayRef(dv, 0xec);
  const colVertsRef = readArrayRef(dv, 0xf4);
  const colNormsRef = readArrayRef(dv, 0xfc);

  // Bounds-check vertex array (48 bytes per ModelVertex in WoW 1.12.1 MD20)
  if (verticesRef.count > 0) {
    const vertTableBytes = BigInt(verticesRef.count) * 48n;
    if (BigInt(verticesRef.offset) + vertTableBytes > BigInt(b.byteLength)) {
      findings.push({
        code: "M2_VERTICES_OOB",
        severity: "error",
        phase: "structure",
        message: `M2 vertices array (${verticesRef.offset}+${vertTableBytes}) exceeds buffer length ${b.byteLength}.`,
      });
    } else {
      spans.push({
        tag: "VERTICES",
        start: verticesRef.offset as Offset,
        size: Number(vertTableBytes) as Length,
        parent: 0,
      });
    }
  }

  // Check bounding box ordering
  for (let axis = 0; axis < 3; axis++) {
    const min = bounds.min[axis]!;
    const max = bounds.max[axis]!;
    if (min[0] * max[1] > max[0] * min[1]) {
      findings.push({
        code: "M2_INVALID_AABB",
        severity: "error",
        phase: "structure",
        message: `M2 bounding box min > max on axis ${axis}.`,
      });
    }
  }

  // Validate collision triangle bounds
  if (colTrisRef.count > 0) {
    const triBytes = BigInt(colTrisRef.count) * 2n;
    if (colTrisRef.count % 3 !== 0) {
      findings.push({
        code: "M2_COLLISION_TRIS_NOT_MULTIPLE_OF_3",
        severity: "error",
        phase: "structure",
        message: `M2 collisionTriangles count ${colTrisRef.count} is not a multiple of 3.`,
      });
    }
    if (BigInt(colTrisRef.offset) + triBytes > BigInt(b.byteLength)) {
      findings.push({
        code: "M2_COLLISION_TRIS_OOB",
        severity: "error",
        phase: "structure",
        message: `M2 collisionTriangles (${colTrisRef.offset}+${triBytes}) exceeds buffer length ${b.byteLength}.`,
      });
    } else {
      spans.push({
        tag: "COLLISION_TRIS",
        start: colTrisRef.offset as Offset,
        size: Number(triBytes) as Length,
        parent: 0,
      });
      const tdv = view(b, colTrisRef.offset, Number(triBytes));
      for (let i = 0; i < colTrisRef.count; i++) {
        const idx = tdv.getUint16(i * 2, true);
        if (idx >= colVertsRef.count) {
          findings.push({
            code: "M2_TRIANGLE_INDEX_OUT_OF_BOUNDS",
            severity: "error",
            phase: "structure",
            message: `M2 collision triangle index ${idx} >= collisionVertices count ${colVertsRef.count}.`,
          });
          break;
        }
      }
    }
  }

  if (colVertsRef.count > 0) {
    const vertBytes = BigInt(colVertsRef.count) * 12n;
    if (BigInt(colVertsRef.offset) + vertBytes > BigInt(b.byteLength)) {
      findings.push({
        code: "M2_COLLISION_VERTS_OOB",
        severity: "error",
        phase: "structure",
        message: `M2 collisionVertices exceeds buffer length ${b.byteLength}.`,
      });
    } else {
      spans.push({
        tag: "COLLISION_VERTS",
        start: colVertsRef.offset as Offset,
        size: Number(vertBytes) as Length,
        parent: 0,
      });
    }
  }

  if (colNormsRef.count > 0) {
    const normBytes = BigInt(colNormsRef.count) * 12n;
    if (BigInt(colNormsRef.offset) + normBytes > BigInt(b.byteLength)) {
      findings.push({
        code: "M2_COLLISION_NORMS_OOB",
        severity: "error",
        phase: "structure",
        message: `M2 collisionNormals (${colNormsRef.offset}+${normBytes}) exceeds buffer length ${b.byteLength}.`,
      });
    } else {
      spans.push({
        tag: "COLLISION_NORMS",
        start: colNormsRef.offset as Offset,
        size: Number(normBytes) as Length,
        parent: 0,
      });
    }
  }

  // Extract texture path dependencies
  const dependencies: Path[] = [];
  if (texturesRef.count > 0) {
    const texBytes = BigInt(texturesRef.count) * 16n;
    if (BigInt(texturesRef.offset) + texBytes > BigInt(b.byteLength)) {
      findings.push({
        code: "M2_TEXTURES_OOB",
        severity: "error",
        phase: "structure",
        message: `M2 textures table exceeds buffer length ${b.byteLength}.`,
      });
    } else {
      spans.push({
        tag: "TEXTURES",
        start: texturesRef.offset as Offset,
        size: Number(texBytes) as Length,
        parent: 0,
      });
      const tdv = view(b, texturesRef.offset, Number(texBytes));
      for (let i = 0; i < texturesRef.count; i++) {
        const nameLen = tdv.getUint32(i * 16 + 8, true);
        const nameOff = tdv.getUint32(i * 16 + 12, true);
        if (nameLen === 0) continue;
        if (BigInt(nameOff) + BigInt(nameLen) > BigInt(b.byteLength)) {
          findings.push({
            code: "M2_TEXTURE_NAME_OOB",
            severity: "error",
            phase: "structure",
            message: `M2 texture ${i} name (${nameOff}+${nameLen}) exceeds buffer length ${b.byteLength}.`,
          });
          continue;
        }
        const texPath = latin1
          .decode(b.subarray(nameOff, nameOff + nameLen))
          .replace(/\0.*$/s, "")
          .replaceAll("\\", "/")
          .trim();
        if (texPath.length === 0) continue;
        const segments = texPath.split("/");
        if (
          /[\x00-\x1f]/.test(texPath) ||
          texPath.startsWith("/") ||
          /^[a-zA-Z]:/.test(texPath) ||
          segments.includes("..")
        ) {
          findings.push({
            code: "M2_INVALID_TEXTURE_PATH",
            severity: "error",
            phase: "structure",
            message: `M2 texture ${i} path "${texPath}" is unsafe or invalid.`,
          });
          continue;
        }
        dependencies.push(texPath as Path);
      }
    }
  }

  const header: Record<string, number | string> = {
    magic,
    version,
    name,
    vertexCount: verticesRef.count,
    textureCount: texturesRef.count,
    boundingSphereRadius,
    collisionSphereRadius,
    collisionTriangleCount: colTrisRef.count,
    collisionVertexCount: colVertsRef.count,
    collisionNormalCount: colNormsRef.count,
  };

  // Validate collisionBox ordering only as warning if non-zero
  for (let axis = 0; axis < 3; axis++) {
    const min = collisionBox.min[axis]!;
    const max = collisionBox.max[axis]!;
    if (min[0] * max[1] > max[0] * min[1]) {
      findings.push({
        code: "M2_INVALID_COLLISION_AABB",
        severity: "warning",
        phase: "structure",
        message: `M2 collision bounding box min > max on axis ${axis}.`,
      });
    }
  }

  const records: RecordData[] = [
    {
      tag: "MD20_HEADER",
      key: "0",
      fields: header,
      payload: copyBytes(b.subarray(0, MD20_MIN_HEADER)),
    },
  ];

  return { version, records, spans, dependencies, bounds, header, findings };
}

export function read(b: Bytes, _s: Spec): Model {
  const parsed = parseM2Core(b);
  return {
    family: "m2",
    version: String(parsed.version),
    records: parsed.records,
    spans: parsed.spans,
    dependencies: parsed.dependencies,
    bounds: parsed.bounds,
    faces: [],
    original: copyBytes(b),
  };
}

export function validate(m: Model, _s: Spec): readonly Finding[] {
  const findings: Finding[] = [];
  if (m.family !== "m2") {
    findings.push({
      code: "M2_WRONG_FAMILY",
      severity: "error",
      phase: "structure",
      message: `Expected family "m2", got "${m.family}".`,
    });
    return findings;
  }
  if (m.version !== "256" && m.version !== "257") {
    findings.push({
      code: "M2_UNSUPPORTED_VERSION",
      severity: "error",
      phase: "structure",
      message: `Unsupported M2 version "${m.version}".`,
    });
  }
  if (m.bounds) {
    for (let axis = 0; axis < 3; axis++) {
      const min = m.bounds.min[axis]!;
      const max = m.bounds.max[axis]!;
      if (min[0] * max[1] > max[0] * min[1]) {
        findings.push({
          code: "M2_INVALID_AABB",
          severity: "error",
          phase: "structure",
          message: `M2 bounding box min > max on axis ${axis}.`,
        });
      }
    }
  }
  return findings;
}

export function inspect(b: Bytes, _s: Spec): Inspection {
  const digest = sha256(b);
  const parsed = parseM2Core(b);
  const counts: Record<string, number> = {};
  for (const sp of parsed.spans) {
    counts[sp.tag] = (counts[sp.tag] ?? 0) + 1;
  }
  const hasError = parsed.findings.some((f) => f.severity === "error");
  return {
    sha256: digest,
    byteCount: b.byteLength,
    family: "m2",
    version: String(parsed.version),
    spans: parsed.spans,
    counts,
    dependencies: parsed.dependencies,
    bounds: parsed.bounds,
    findings: parsed.findings,
    coverage: hasError ? "unverified" : "complete",
    header: parsed.header,
    members: [],
    unnamedBlocks: [],
  };
}
