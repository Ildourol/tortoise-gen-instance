/**
 * Multi-pass dungeon audit loop ledger + top-down elevation heatmap SVG renderer.
 * Designed so multi-run / multi-agent pipelines produce deterministic diffs across
 * passes and clear visual feedback without requiring a 3D WoW renderer.
 */

import { evaluateHeightfield, type HeightfieldSpec } from "../geometry/heightfield.ts";

export type AuditPassSnapshot = {
  readonly pass: number;
  readonly label: string;
  readonly timestamp: string;
  readonly adtErrors: number;
  readonly missingAssets: number;
  readonly doodadCount: number;
  readonly wmoCount: number;
  readonly spawnCount: number;
  readonly bossLootRows: number;
  readonly minZ: number;
  readonly maxZ: number;
};

export type AuditPassDelta = {
  readonly fromPass: number;
  readonly toPass: number;
  readonly adtErrorsDelta: number;
  readonly missingAssetsDelta: number;
  readonly doodadDelta: number;
  readonly wmoDelta: number;
  readonly spawnDelta: number;
  readonly bossLootDelta: number;
  readonly elevationSpanZ: number;
  readonly regressions: readonly string[];
};

export type AuditLoopReport = {
  readonly totalPasses: number;
  readonly latestOk: boolean;
  readonly snapshots: readonly AuditPassSnapshot[];
  readonly deltas: readonly AuditPassDelta[];
};

export type PreviewMarker = {
  readonly wx: number;
  readonly wy: number;
  readonly label: string;
  readonly color: string;
  readonly radius?: number;
};

export function diffAuditPasses(prev: AuditPassSnapshot, next: AuditPassSnapshot): AuditPassDelta {
  const regressions: string[] = [];
  if (next.adtErrors > prev.adtErrors) {
    regressions.push(`adtErrors increased (${prev.adtErrors} -> ${next.adtErrors})`);
  }
  if (next.missingAssets > prev.missingAssets) {
    regressions.push(`missingAssets increased (${prev.missingAssets} -> ${next.missingAssets})`);
  }
  const spanZ = Math.round((next.maxZ - next.minZ) * 1000) / 1000;
  if (spanZ < 0.5) {
    regressions.push(`terrain appears flat (spanZ=${spanZ})`);
  }
  if (next.bossLootRows < prev.bossLootRows) {
    regressions.push(`bossLootRows decreased (${prev.bossLootRows} -> ${next.bossLootRows})`);
  }

  return {
    fromPass: prev.pass,
    toPass: next.pass,
    adtErrorsDelta: next.adtErrors - prev.adtErrors,
    missingAssetsDelta: next.missingAssets - prev.missingAssets,
    doodadDelta: next.doodadCount - prev.doodadCount,
    wmoDelta: next.wmoCount - prev.wmoCount,
    spawnDelta: next.spawnCount - prev.spawnCount,
    bossLootDelta: next.bossLootRows - prev.bossLootRows,
    elevationSpanZ: spanZ,
    regressions,
  };
}

export function buildAuditLoopReport(snapshots: readonly AuditPassSnapshot[]): AuditLoopReport {
  const ordered = [...snapshots].sort((a, b) => a.pass - b.pass);
  const deltas: AuditPassDelta[] = [];
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1];
    const next = ordered[i];
    if (prev && next) deltas.push(diffAuditPasses(prev, next));
  }
  const last = ordered[ordered.length - 1];
  const latestOk =
    last !== undefined &&
    last.adtErrors === 0 &&
    last.missingAssets === 0 &&
    last.maxZ - last.minZ >= 0.5;

  return {
    totalPasses: ordered.length,
    latestOk,
    snapshots: ordered,
    deltas,
  };
}

function escapeXml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function heightColor(z: number, minZ: number, maxZ: number, waterLevel?: number): string {
  if (waterLevel !== undefined && z < waterLevel - 0.1) {
    return "#1f6f8b";
  }
  const t = maxZ > minZ ? Math.max(0, Math.min(1, (z - minZ) / (maxZ - minZ))) : 0.5;
  const r = Math.round(90 + t * 145);
  const g = Math.round(75 + t * 120);
  const b = Math.round(48 + t * 75);
  return `rgb(${r},${g},${b})`;
}

/**
 * Renders a self-contained top-down SVG elevation heatmap of a `HeightfieldSpec`
 * with optional liquid tinting, NPC markers, and walk path overlay.
 */
export function renderHeightfieldSvg(
  spec: HeightfieldSpec,
  bounds: { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number },
  options?: {
    readonly title?: string;
    readonly gridStep?: number;
    readonly cellPx?: number;
    readonly markers?: readonly PreviewMarker[];
    readonly walkPath?: readonly (readonly [number, number])[];
  },
): string {
  const step = options?.gridStep ?? 6;
  const cell = options?.cellPx ?? 10;
  const cols = Math.max(1, Math.ceil((bounds.maxX - bounds.minX) / step));
  const rows = Math.max(1, Math.ceil((bounds.maxY - bounds.minY) / step));
  const width = cols * cell;
  const height = rows * cell;
  const title = options?.title ?? `Elevation Heatmap — ${spec.id}`;

  const heights: number[] = [];
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let iy = 0; iy < rows; iy++) {
    const wy = bounds.maxY - (iy + 0.5) * step;
    for (let ix = 0; ix < cols; ix++) {
      const wx = bounds.minX + (ix + 0.5) * step;
      const z = evaluateHeightfield(spec, wx, wy);
      heights.push(z);
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }

  const sx = (wx: number) => ((wx - bounds.minX) / (bounds.maxX - bounds.minX)) * width;
  const sy = (wy: number) => ((bounds.maxY - wy) / (bounds.maxY - bounds.minY)) * height;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height + 48}" viewBox="0 0 ${width} ${height + 48}" style="background:#1a1510;font-family:Segoe UI,Arial,sans-serif">`,
    `<text x="14" y="22" fill="#f3dfb7" font-size="15" font-weight="bold">${escapeXml(title)}</text>`,
    `<text x="14" y="38" fill="#bca47e" font-size="11">Elevation range: ${minZ.toFixed(1)} to ${maxZ.toFixed(1)} yd (span ${(maxZ - minZ).toFixed(1)} yd)${spec.waterLevel !== undefined ? ` | Water: ${spec.waterLevel.toFixed(1)} yd` : ""}</text>`,
    `<g transform="translate(0,48)">`,
  ];

  for (let iy = 0; iy < rows; iy++) {
    for (let ix = 0; ix < cols; ix++) {
      const z = heights[iy * cols + ix] ?? spec.baseZ;
      const fill = heightColor(z, minZ, maxZ, spec.waterLevel);
      parts.push(`<rect x="${ix * cell}" y="${iy * cell}" width="${cell + 0.4}" height="${cell + 0.4}" fill="${fill}"/>`);
    }
  }

  if (options?.walkPath && options.walkPath.length >= 2) {
    const pts = options.walkPath.map(([x, y]) => `${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(" ");
    parts.push(`<polyline points="${pts}" fill="none" stroke="#38d6d6" stroke-width="2.5" stroke-dasharray="6 4"/>`);
  }

  for (const m of options?.markers ?? []) {
    const cx = sx(m.wx).toFixed(1);
    const cy = sy(m.wy).toFixed(1);
    const r = m.radius ?? 4.5;
    parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${escapeXml(m.color)}" stroke="#ffffff" stroke-width="1"/>`);
    parts.push(`<text x="${(Number(cx) + r + 3).toFixed(1)}" y="${(Number(cy) + 3.5).toFixed(1)}" fill="#fff" font-size="9">${escapeXml(m.label)}</text>`);
  }

  parts.push(`</g></svg>`);
  return parts.join("");
}
