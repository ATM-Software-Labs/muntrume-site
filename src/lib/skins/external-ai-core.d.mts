export interface AiZone {
  id: string;
  role: string;
  label: string;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  mirroredInUv: boolean;
  reading: string;
  excluded: boolean;
}

export interface AiZoneDefinition {
  schema: string;
  carSlug: string;
  carName: string;
  nativeResolution: string;
  width: number;
  height: number;
  source: string;
  orientation: Record<string, string>;
  zones: AiZone[];
}

export interface PixelBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export function buildZoneDefinitionFromUvMap(uv: unknown, extras?: Record<string, unknown>): AiZoneDefinition;
export function buildZoneDefinitionFromRects(
  carSlug: string,
  carName: string,
  rects: Record<string, { x: number; y: number; w: number; h: number; label?: string; restricted?: boolean }>,
  size?: number,
): AiZoneDefinition;
export function buildExternalAiPrompt(opts?: {
  style?: string;
  carName?: string;
  carSlug?: string;
  width?: number;
  height?: number;
  zones?: AiZone[];
}): string;
export function planSizeNormalization(
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
): {
  srcWidth: number;
  srcHeight: number;
  width: number;
  height: number;
  resized: boolean;
  aspectDiffers: boolean;
  aspectDelta: number;
  mode: string;
};
export function resizePixelBuffer(src: PixelBuffer, targetW: number, targetH: number): { buffer: PixelBuffer; plan: ReturnType<typeof planSizeNormalization> };
export function alignToTemplateOutline(
  src: PixelBuffer,
  template: PixelBuffer,
  opts?: { maxShift?: number },
): { buffer: PixelBuffer; aligned: boolean; dx: number; dy: number; reason: string };
export function maskExcludedZones(
  ai: PixelBuffer,
  template: PixelBuffer,
  def: AiZoneDefinition,
): { buffer: PixelBuffer; restored: number };
export function detectEmptyZones(
  painted: PixelBuffer,
  template: PixelBuffer | null,
  def: AiZoneDefinition,
  opts?: { varianceMax?: number; deltaMax?: number },
): Array<{ id: string; label: string; reason: string }>;
export function reapplyDecalOrientation(
  decals: Array<Record<string, unknown>>,
  zoneRects: Record<string, { x: number; y: number; w: number; h: number }>,
): Array<Record<string, unknown>>;
export function zoneRectsFromDefinition(def: AiZoneDefinition): Record<string, { key: string; label: string; x: number; y: number; w: number; h: number; restricted?: boolean }>;
export function generateSampleAiPaint(def: AiZoneDefinition, size?: number, opts?: { skip?: string[] }): PixelBuffer;
export function rasterizePaintTemplate(def: AiZoneDefinition, size?: number): PixelBuffer;
export function rasterizeZoneMap(def: AiZoneDefinition, size?: number): PixelBuffer;
export function layoutZoneMap(def: AiZoneDefinition, size?: number): {
  size: number;
  zones: Array<{ id: string; x: number; y: number; w: number; h: number }>;
  markers: Array<{ id: string; n: number; text: string; fontSize: number; x: number; y: number; w: number; h: number; zone: { x: number; y: number; w: number; h: number } }>;
  legend: { x: number; y: number; w: number; h: number; fontSize: number; cols?: number; lines: string[] } | null;
  orientation: Array<{ id: string; text: string; fontSize: number; x: number; y: number; w: number; h: number }>;
};
export function zoneMapLabelIssues(layout: ReturnType<typeof layoutZoneMap>): string[];
