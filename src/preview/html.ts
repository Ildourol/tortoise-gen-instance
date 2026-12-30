import type { EncounterFsm } from "../reconstruction/encounter-infer.ts";
import type { SourceEvidenceRecord } from "../reconstruction/modes.ts";
import type { PatrolGraph } from "../reconstruction/patrol-infer.ts";
import type {
  SpatialGraph,
  SpatialOrigin,
  SpatialRoom,
} from "../reconstruction/spatial-graph.ts";
import type { ThemeDefinition } from "../reconstruction/themes.ts";

export interface HtmlPreviewInput {
  readonly title: string;
  readonly graph: SpatialGraph;
  readonly theme?: ThemeDefinition;
  readonly patrols?: PatrolGraph;
  readonly encounters?: readonly EncounterFsm[];
  readonly evidence?: readonly SourceEvidenceRecord[];
  readonly previewPngBase64?: string;
}

const ORIGIN_COLORS: Readonly<Record<SpatialOrigin, { readonly fill: string; readonly stroke: string; readonly label: string }>> = {
  observed: { fill: "#1f5e3b", stroke: "#5eead4", label: "Observed" },
  inferred: { fill: "#1e4068", stroke: "#60a5fa", label: "Inferred" },
  invented: { fill: "#6b4423", stroke: "#fbbf24", label: "Invented" },
  unknown: { fill: "#4a324d", stroke: "#c084fc", label: "Unknown" },
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

export function sanitizeCssColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (HEX_COLOR_RE.test(trimmed)) {
    return trimmed;
  }
  return HEX_COLOR_RE.test(fallback) ? fallback : "#000000";
}

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function sanitizeBase64Png(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  const stripped = trimmed.startsWith("data:image/png;base64,")
    ? trimmed.slice("data:image/png;base64,".length)
    : trimmed;
  if (!/^[A-Za-z0-9+/=]+$/.test(stripped) || stripped.length === 0) {
    return null;
  }
  return `data:image/png;base64,${stripped}`;
}

function formatTimestamp(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return "—";
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function computeFloorBounds(rooms: readonly SpatialRoom[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (rooms.length === 0) {
    return { minX: -50, minY: -50, maxX: 50, maxY: 50 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rooms) {
    const hw = r.bounds.widthYards.max / 2;
    const hl = r.bounds.lengthYards.max / 2;
    minX = Math.min(minX, r.transform.origin.x - hw);
    maxX = Math.max(maxX, r.transform.origin.x + hw);
    minY = Math.min(minY, r.transform.origin.y - hl);
    maxY = Math.max(maxY, r.transform.origin.y + hl);
  }
  const pad = 16;
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

function renderFloorSvg(
  floorId: string,
  graph: SpatialGraph,
  patrols: PatrolGraph | undefined,
): string {
  const floorRooms = graph.rooms.filter((r) => r.floorId === floorId);
  const roomMap = new Map(floorRooms.map((r) => [r.id, r]));
  const bounds = computeFloorBounds(floorRooms);
  const vw = 760;
  const vh = 420;
  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanY = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min((vw - 40) / spanX, (vh - 40) / spanY);
  const ox = 20 + ((vw - 40) - spanX * scale) / 2;
  const oy = 20 + ((vh - 40) - spanY * scale) / 2;

  const toSx = (x: number): number => Math.round((ox + (x - bounds.minX) * scale) * 100) / 100;
  const toSy = (y: number): number => Math.round((oy + (bounds.maxY - y) * scale) * 100) / 100;

  const parts: string[] = [];
  parts.push(
    `<svg class="floor-svg" viewBox="0 0 ${vw} ${vh}" role="img" aria-label="Floor ${escapeHtml(floorId)} map">`,
  );

  // Portals
  for (const portal of graph.portals) {
    const a = roomMap.get(portal.fromRoomId);
    const b = roomMap.get(portal.toRoomId);
    if (a === undefined || b === undefined) continue;
    const stroke = portal.origin === "observed" ? "#94a3b8" : "#fbbf24";
    const dash = portal.origin === "observed" ? "" : ` stroke-dasharray="6,4"`;
    parts.push(
      `<line x1="${toSx(a.transform.origin.x)}" y1="${toSy(a.transform.origin.y)}" x2="${toSx(b.transform.origin.x)}" y2="${toSy(b.transform.origin.y)}" stroke="${stroke}" stroke-width="2.5"${dash} />`,
    );
  }

  // Rooms
  for (const room of floorRooms) {
    const colors = ORIGIN_COLORS[room.origin];
    const rw = Math.max(18, Math.round(room.bounds.widthYards.max * scale * 100) / 100);
    const rh = Math.max(14, Math.round(room.bounds.lengthYards.max * scale * 100) / 100);
    const cx = toSx(room.transform.origin.x);
    const cy = toSy(room.transform.origin.y);
    const rx = Math.round((cx - rw / 2) * 100) / 100;
    const ry = Math.round((cy - rh / 2) * 100) / 100;
    const isBoss = room.kind === "boss-arena";
    const strokeW = isBoss ? 3.5 : room.locked ? 2.5 : 1.5;
    const strokeColor = isBoss ? "#ef4444" : colors.stroke;
    parts.push(
      `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="4" fill="${colors.fill}" stroke="${strokeColor}" stroke-width="${strokeW}">` +
        `<title>${escapeHtml(room.label)} (${escapeHtml(room.kind)}, ${escapeHtml(room.origin)}, conf ${Math.round(room.confidence * 100)}%${room.locked ? ", LOCKED" : ""})</title></rect>`,
    );
    parts.push(
      `<text x="${cx}" y="${cy + 3}" text-anchor="middle" fill="#f8fafc" font-size="10" font-family="sans-serif">${escapeHtml(room.label)}</text>`,
    );
  }

  // Patrol waypoints & segments
  if (patrols !== undefined) {
    for (const group of patrols.groups) {
      const wpMap = new Map(group.waypoints.map((w) => [w.point, w]));
      for (const seg of group.segments) {
        const from = wpMap.get(seg.fromPoint);
        const to = wpMap.get(seg.toPoint);
        if (from === undefined || to === undefined) continue;
        if (from.floorId !== null && from.floorId !== floorId) continue;
        const dash = seg.origin === "observed" ? "" : ` stroke-dasharray="4,4"`;
        const col = seg.origin === "observed" ? "#38bdf8" : "#f97316";
        parts.push(
          `<line x1="${toSx(from.position.x)}" y1="${toSy(from.position.y)}" x2="${toSx(to.position.x)}" y2="${toSy(to.position.y)}" stroke="${col}" stroke-width="2"${dash} />`,
        );
      }
      for (const wp of group.waypoints) {
        if (wp.floorId !== null && wp.floorId !== floorId) continue;
        parts.push(
          `<circle cx="${toSx(wp.position.x)}" cy="${toSy(wp.position.y)}" r="3.5" fill="#38bdf8" stroke="#0f172a" stroke-width="1">` +
            `<title>${escapeHtml(group.groupId)} wp#${wp.point} (${escapeHtml(wp.origin)})</title></circle>`,
        );
      }
    }
  }

  parts.push(`</svg>`);
  return parts.join("\n");
}

export function renderInspectionHtml(input: HtmlPreviewInput): string {
  const safeTitle = escapeHtml(input.title);
  const floors = [...input.graph.floors].sort((a, b) => a.index - b.index);
  const safePng = sanitizeBase64Png(input.previewPngBase64);

  const tabRadios = floors
    .map(
      (f, idx) =>
        `<input type="radio" name="floor-tab" id="tab-${idx}" class="tab-radio"${idx === 0 ? " checked" : ""}>` +
        `<label for="tab-${idx}" class="tab-label">${escapeHtml(f.label)} (${f.elevationYards}y)</label>`,
    )
    .join("\n");

  const tabPanels = floors
    .map(
      (f, idx) =>
        `<section class="tab-panel" id="panel-${idx}">` +
        renderFloorSvg(f.id, input.graph, input.patrols) +
        `</section>`,
    )
    .join("\n");

  const tabCss = floors
    .map(
      (_, idx) =>
        `#tab-${idx}:checked ~ .tab-panels #panel-${idx} { display: block; }` +
        `#tab-${idx}:checked + .tab-label { background: #334155; color: #f8fafc; border-color: #60a5fa; }`,
    )
    .join("\n");

  const themeCard =
    input.theme === undefined
      ? `<p class="muted">No theme metadata provided.</p>`
      : (() => {
          const ambientHex = sanitizeCssColor(input.theme.atmosphere.ambientHex, "#1e293b");
          const fogHex = sanitizeCssColor(input.theme.atmosphere.fogHex, "#0f172a");
          const sunHex = sanitizeCssColor(input.theme.atmosphere.sunHex, "#fbbf24");
          return (
            `<div class="meta-grid">` +
            `<div><strong>Theme:</strong> ${escapeHtml(input.theme.displayName)} (${escapeHtml(input.theme.id)})</div>` +
            `<div><strong>Mood:</strong> ${escapeHtml(input.theme.atmosphere.mood)}</div>` +
            `<div><strong>Ambient:</strong> <span class="swatch" style="background:${ambientHex}"></span> ${escapeHtml(ambientHex)}</div>` +
            `<div><strong>Fog:</strong> <span class="swatch" style="background:${fogHex}"></span> ${escapeHtml(fogHex)} (${input.theme.atmosphere.fogStartYards}–${input.theme.atmosphere.fogEndYards}y)</div>` +
            `<div><strong>Sun:</strong> <span class="swatch" style="background:${sunHex}"></span> ${escapeHtml(sunHex)}</div>` +
            `<div><strong>Intensity:</strong> ${input.theme.atmosphere.lightIntensity}</div>` +
            `</div>`
          );
        })();

  const encounterSection =
    input.encounters === undefined || input.encounters.length === 0
      ? `<p class="muted">No encounter FSMs attached.</p>`
      : input.encounters
          .map(
            (enc) =>
              `<div class="card"><h3>${escapeHtml(enc.encounterName)} <span class="badge">${escapeHtml(enc.overallUncertainty)} uncertainty</span></h3>` +
              `<p class="muted">${escapeHtml(enc.timerDisclaimer)}</p>` +
              `<table><thead><tr><th>From</th><th>To</th><th>Trigger</th></tr></thead><tbody>` +
              enc.transitions
                .map(
                  (t) =>
                    `<tr><td>${escapeHtml(t.fromPhaseId)}</td><td>${escapeHtml(t.toPhaseId)}</td><td>${escapeHtml(t.trigger)}</td></tr>`,
                )
                .join("") +
              `</tbody></table></div>`,
          )
          .join("\n");

  const evidenceRows = (input.evidence ?? [])
    .map(
      (ev) =>
        `<tr><td>${escapeHtml(ev.id)}</td><td>${escapeHtml(ev.kind)}</td><td>${formatTimestamp(ev.timestampMs)}</td>` +
        `<td>${Math.round(ev.confidence * 100)}%</td><td>${escapeHtml(ev.summary)}</td>` +
        `<td>${escapeHtml(ev.roomIds.join(", "))}</td></tr>`,
    )
    .join("\n");

  const evidenceSection =
    input.evidence === undefined || input.evidence.length === 0
      ? `<p class="muted">No source evidence records attached.</p>`
      : `<table><thead><tr><th>ID</th><th>Kind</th><th>Time</th><th>Confidence</th><th>Summary</th><th>Rooms</th></tr></thead><tbody>${evidenceRows}</tbody></table>`;

  const legendItems = Object.entries(ORIGIN_COLORS)
    .map(
      ([origin, style]) =>
        `<span class="legend-item"><span class="legend-dot" style="background:${style.fill};border:2px solid ${style.stroke}"></span>${escapeHtml(style.label)} (${escapeHtml(origin)})</span>`,
    )
    .join("");

  const pngSection =
    safePng === null
      ? ""
      : `<section class="section"><h2>Embedded Preview PNG</h2><img class="png-preview" alt="Map preview" src="${escapeHtml(safePng)}"></section>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${safeTitle}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 20px; line-height: 1.45; }
  h1, h2, h3 { color: #f8fafc; margin: 0 0 10px 0; }
  .section { background: #1e293b; border: 1px solid #334155; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
  .card { background: #0f172a; border: 1px solid #334155; border-radius: 6px; padding: 12px; margin-top: 10px; }
  .muted { color: #94a3b8; font-size: 0.9em; }
  .badge { background: #334155; color: #fbbf24; border-radius: 4px; padding: 2px 6px; font-size: 0.78em; margin-left: 6px; }
  .tab-radio { display: none; }
  .tab-label { display: inline-block; padding: 6px 12px; margin: 0 6px 10px 0; border: 1px solid #475569; border-radius: 6px; cursor: pointer; background: #0f172a; color: #cbd5e1; font-size: 0.9em; }
  .tab-panel { display: none; }
  .floor-svg { width: 100%; height: auto; background: #020617; border: 1px solid #334155; border-radius: 6px; }
  .legend { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 10px; font-size: 0.85em; }
  .legend-item { display: inline-flex; align-items: center; gap: 6px; }
  .legend-dot { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }
  .swatch { display: inline-block; width: 12px; height: 12px; border-radius: 2px; border: 1px solid #64748b; vertical-align: middle; margin-right: 4px; }
  .meta-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 0.88em; }
  th, td { border: 1px solid #334155; padding: 6px 8px; text-align: left; }
  th { background: #0f172a; color: #cbd5e1; }
  .png-preview { max-width: 100%; border: 1px solid #334155; border-radius: 6px; }
  ${tabCss}
</style>
</head>
<body>
  <header class="section">
    <h1>${safeTitle}</h1>
    <p class="muted">Map: ${escapeHtml(input.graph.mapName)} · Graph ID: ${escapeHtml(input.graph.graphId)} · Self-contained offline HTML report (zero external requests).</p>
  </header>

  <section class="section">
    <h2>Floor Topology &amp; Patrol Overlay</h2>
    <div class="tabs">
      ${tabRadios}
      <div class="tab-panels">
        ${tabPanels}
      </div>
    </div>
    <div class="legend">
      ${legendItems}
      <span class="legend-item"><span class="legend-dot" style="background:transparent;border:2px solid #ef4444"></span>Boss Arena</span>
      <span class="legend-item"><span class="legend-dot" style="background:#38bdf8;border:1px solid #0f172a"></span>Observed Patrol</span>
      <span class="legend-item"><span class="legend-dot" style="background:#f97316;border:1px solid #0f172a"></span>Candidate Segment</span>
    </div>
  </section>

  ${pngSection}

  <section class="section">
    <h2>Theme &amp; Lighting Metadata</h2>
    ${themeCard}
  </section>

  <section class="section">
    <h2>Encounter State Transitions</h2>
    ${encounterSection}
  </section>

  <section class="section">
    <h2>Source Evidence</h2>
    ${evidenceSection}
  </section>
</body>
</html>
`;
}
