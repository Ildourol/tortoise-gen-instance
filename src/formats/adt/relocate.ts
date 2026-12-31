/**
 * Clean-room ADT tile relocation helpers.
 *
 * Reference provenance (design-only, no code copied):
 * - `vale` `38550d5` (`crates/edit/src/adt/relocate.rs`)
 * - `MangosSuperUI` `c04f490` (`WorldPackRelocation.cs`)
 */

/** World-unit span of a single ADT tile (32000 / 60 * 1 = 533.3333... yd). */
export const ADT_TILE_SIZE = 533.3333333333334;

export interface TileCoord {
  readonly x: number;
  readonly y: number;
}

export interface TileShift {
  readonly dx: number;
  readonly dy: number;
}

export interface PlacementCoord3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

function assertFiniteTileIndex(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Expected finite tile index for ${label}, received ${value}`);
  }
}

function assertFiniteWorldCoord(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Expected finite world coordinate for ${label}, received ${value}`);
  }
}

/**
 * Computes the world-coordinate shift `{ dx, dy }` when relocating content
 * from tile `(fromTileX, fromTileY)` to tile `(toTileX, toTileY)`.
 *
 * Uses the standard WoW tile-to-world sign convention where tile indices
 * increase in the negative world axis direction:
 * `dx = (fromTileX - toTileX) * ADT_TILE_SIZE`
 * `dy = (fromTileY - toTileY) * ADT_TILE_SIZE`
 */
export function computeTileShift(
  fromTileX: number,
  fromTileY: number,
  toTileX: number,
  toTileY: number,
): TileShift {
  assertFiniteTileIndex(fromTileX, "fromTileX");
  assertFiniteTileIndex(fromTileY, "fromTileY");
  assertFiniteTileIndex(toTileX, "toTileX");
  assertFiniteTileIndex(toTileY, "toTileY");

  return {
    dx: (fromTileX - toTileX) * ADT_TILE_SIZE,
    dy: (fromTileY - toTileY) * ADT_TILE_SIZE,
  };
}

/**
 * Relocates `MDDF`, `MODF`, or spawn world coordinates from `fromTile` to `toTile`,
 * returning a new `{ x, y, z }` coordinate object without mutating the input.
 */
export function relocatePlacementCoords(
  pos: PlacementCoord3D,
  fromTile: TileCoord,
  toTile: TileCoord,
): PlacementCoord3D {
  assertFiniteWorldCoord(pos.x, "pos.x");
  assertFiniteWorldCoord(pos.y, "pos.y");
  assertFiniteWorldCoord(pos.z, "pos.z");

  const { dx, dy } = computeTileShift(fromTile.x, fromTile.y, toTile.x, toTile.y);
  return {
    x: pos.x + dx,
    y: pos.y + dy,
    z: pos.z,
  };
}
