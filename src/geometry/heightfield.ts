/**
 * Shared terrain heightfield module — single source of truth for ADT vertex
 * generation, M2/WMO ground seating, and SQL spawn `position_z` export.
 */

export type HeightZoneKind = "plateau" | "basin" | "rect-plateau" | "channel";

export type HeightZone = {
  readonly id: string;
  readonly kind: HeightZoneKind;
  readonly centerX: number;
  readonly centerY: number;
  readonly innerRadiusX: number;
  readonly outerRadiusX: number;
  readonly innerRadiusY?: number;
  readonly outerRadiusY?: number;
  readonly deltaZ: number;
};

export type HeightfieldDuneConfig = {
  readonly amplitudeA: number;
  readonly freqXA: number;
  readonly freqYA: number;
  readonly amplitudeB: number;
  readonly freqXB: number;
  readonly freqYB: number;
  readonly maskBounds?: {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
  };
};

export type HeightfieldSpec = {
  readonly id: string;
  readonly baseZ: number;
  readonly waterLevel?: number;
  readonly zones: readonly HeightZone[];
  readonly dunes?: HeightfieldDuneConfig;
};

export type HeightfieldStats = {
  readonly minZ: number;
  readonly maxZ: number;
  readonly spanZ: number;
  readonly meanZ: number;
  readonly sampleCount: number;
  readonly isFlat: boolean;
};

export type GroundSeatInput = {
  readonly wx: number;
  readonly wy: number;
  readonly zOffset?: number;
};

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates exact world height `z` at `(wx, wy)` for a given `HeightfieldSpec`.
 */
export function evaluateHeightfield(spec: HeightfieldSpec, wx: number, wy: number): number {
  let z = spec.baseZ;
  let maxMask = 0;

  for (const zone of spec.zones) {
    const ryIn = zone.innerRadiusY ?? zone.innerRadiusX;
    const ryOut = zone.outerRadiusY ?? zone.outerRadiusX;
    let mask = 0;

    if (zone.kind === "plateau" || zone.kind === "basin") {
      const dx = (wx - zone.centerX) / zone.outerRadiusX;
      const dy = (wy - zone.centerY) / ryOut;
      const inRatio = Math.min(zone.innerRadiusX / zone.outerRadiusX, ryIn / ryOut);
      mask = 1 - smoothstep(inRatio, 1.0, Math.hypot(dx, dy));
    } else if (zone.kind === "rect-plateau") {
      const mx = 1 - smoothstep(zone.innerRadiusX, zone.outerRadiusX, Math.abs(wx - zone.centerX));
      const my = 1 - smoothstep(ryIn, ryOut, Math.abs(wy - zone.centerY));
      mask = mx * my;
    } else if (zone.kind === "channel") {
      const mx = 1 - smoothstep(zone.innerRadiusX, zone.outerRadiusX, Math.abs(wx - zone.centerX));
      const my =
        smoothstep(ryIn * 0.35, ryIn * 0.55, Math.abs(wy - zone.centerY)) *
        (1 - smoothstep(ryIn, ryOut, Math.abs(wy - zone.centerY)));
      mask = mx * my;
    }

    if (mask > maxMask) maxMask = mask;
    z += mask * zone.deltaZ;
  }

  if (spec.dunes) {
    const d = spec.dunes;
    let coreMask = 0;
    if (d.maskBounds) {
      const b = d.maskBounds;
      coreMask =
        smoothstep(b.minX - 10, b.minX + 2, wx) *
        (1 - smoothstep(b.maxX - 2, b.maxX + 10, wx)) *
        smoothstep(b.minY - 10, b.minY + 2, wy) *
        (1 - smoothstep(b.maxY - 2, b.maxY + 10, wy));
    }
    const dune =
      d.amplitudeA * Math.sin(wx * d.freqXA + wy * d.freqYA) +
      d.amplitudeB * Math.cos(wx * d.freqXB - wy * d.freqYB);
    z += (1 - coreMask) * (1 - maxMask) * dune;
  }

  return Math.round(z * 1000) / 1000;
}

/**
 * Seats any array of `(wx, wy)` placements onto the heightfield so ADT props,
 * WMOs, and SQL creature spawns share identical ground heights.
 */
export function seatPlacementsOnHeightfield<T extends GroundSeatInput>(
  spec: HeightfieldSpec,
  placements: readonly T[],
): Array<T & { readonly wz: number }> {
  return placements.map((p) => ({
    ...p,
    wz: evaluateHeightfield(spec, p.wx, p.wy) + (p.zOffset ?? 0),
  }));
}

/**
 * Computes elevation min/max/span stats across a rectangular world bounds box.
 */
export function sampleHeightfieldStats(
  spec: HeightfieldSpec,
  bounds: { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number },
  steps = 32,
): HeightfieldStats {
  let minZ = Infinity;
  let maxZ = -Infinity;
  let sum = 0;
  let count = 0;

  for (let iy = 0; iy <= steps; iy++) {
    const wy = bounds.minY + ((bounds.maxY - bounds.minY) * iy) / steps;
    for (let ix = 0; ix <= steps; ix++) {
      const wx = bounds.minX + ((bounds.maxX - bounds.minX) * ix) / steps;
      const z = evaluateHeightfield(spec, wx, wy);
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      sum += z;
      count++;
    }
  }

  const spanZ = Math.round((maxZ - minZ) * 1000) / 1000;
  return {
    minZ: Math.round(minZ * 1000) / 1000,
    maxZ: Math.round(maxZ * 1000) / 1000,
    spanZ,
    meanZ: Math.round((sum / count) * 1000) / 1000,
    sampleCount: count,
    isFlat: spanZ < 0.5,
  };
}

/**
 * Default multi-tier Lost City of the Tol'vir V7 heightfield specification.
 */
export interface HeightfieldSyncPoint {
  readonly id?: string | undefined;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface HeightfieldSyncResult<T extends HeightfieldSyncPoint> {
  readonly synced: readonly (T & { readonly z: number })[];
  readonly maxDeltaZ: number;
  readonly spanZ: number;
  readonly isDungeonCompliant: boolean;
}

/**
 * Seats an array of blueprint/encounter/placement points onto a shared
 * HeightfieldSpec so every Z coordinate matches the terrain deterministically.
 */
export function syncBlueprintToHeightfield<T extends HeightfieldSyncPoint>(
  spec: HeightfieldSpec,
  points: readonly T[],
  offsetZ = 0,
): HeightfieldSyncResult<T> {
  let maxDeltaZ = 0;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const synced = points.map((pt) => {
    const z = evaluateHeightfield(spec, pt.x, pt.y) + offsetZ;
    const delta = Math.abs(z - pt.z);
    if (delta > maxDeltaZ) {
      maxDeltaZ = delta;
    }
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    return { ...pt, z };
  });
  const spanZ = points.length === 0 ? 0 : maxZ - minZ;
  return {
    synced,
    maxDeltaZ,
    spanZ,
    isDungeonCompliant: spanZ >= 6,
  };
}

export function tolvirV7Heightfield(): HeightfieldSpec {
  return {
    id: "lost-city-of-the-tolvir-v7",
    baseZ: 10.0,
    waterLevel: 8.4,
    zones: [
      { id: "entrance-vestibule", kind: "rect-plateau", centerX: -452, centerY: -266, innerRadiusX: 12, outerRadiusX: 22, innerRadiusY: 26, outerRadiusY: 36, deltaZ: 1.4 },
      { id: "room1-dry-channel", kind: "channel", centerX: -429, centerY: -266, innerRadiusX: 3, outerRadiusX: 6.5, innerRadiusY: 26, outerRadiusY: 31, deltaZ: -1.6 },
      { id: "husam-dais", kind: "plateau", centerX: -362, centerY: -266, innerRadiusX: 14, outerRadiusX: 23, deltaZ: 1.1 },
      { id: "trappers-enclave", kind: "basin", centerX: -320, centerY: -266, innerRadiusX: 16, outerRadiusX: 26, deltaZ: -0.5 },
      { id: "bazaar-terrace", kind: "rect-plateau", centerX: -242, centerY: -244, innerRadiusX: 26, outerRadiusX: 40, innerRadiusY: 28, outerRadiusY: 42, deltaZ: 0.8 },
      { id: "barim-dais", kind: "plateau", centerX: -215, centerY: -236, innerRadiusX: 12, outerRadiusX: 22, deltaZ: 1.4 },
      { id: "oasis-lagoon", kind: "basin", centerX: -268, centerY: -358, innerRadiusX: 30, outerRadiusX: 52, innerRadiusY: 20, outerRadiusY: 34, deltaZ: -3.5 },
      { id: "east-canal", kind: "rect-plateau", centerX: -168, centerY: -266, innerRadiusX: 10, outerRadiusX: 22, innerRadiusY: 95, outerRadiusY: 118, deltaZ: -3.6 },
      { id: "sanctum-plateau", kind: "rect-plateau", centerX: -108, centerY: -266, innerRadiusX: 32, outerRadiusX: 46, innerRadiusY: 34, outerRadiusY: 48, deltaZ: 6.0 },
    ],
    dunes: {
      amplitudeA: 0.55,
      freqXA: 0.045,
      freqYA: 0.038,
      amplitudeB: 0.35,
      freqXB: 0.08,
      freqYB: 0.06,
      maskBounds: { minX: -468, maxX: -176, minY: -310, maxY: -222 },
    },
  };
}
