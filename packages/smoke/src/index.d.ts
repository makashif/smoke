export interface SmokeFade {
  enabled: boolean;
  /** Degrees relative to the smoke direction. 0 = fade runs along the light axis, ±45 = corner to corner */
  offset: number;
  /** Where the logo is fully transparent, along the axis (signed screen units, -1 … 1) */
  start: number;
  /** Where the logo is fully opaque */
  end: number;
  /**
   * Units of `start`/`end`: "screen" (default) spans the canvas, −1 … 1;
   * "logo" spans the logo frame, so the fade holds on every screen size.
   */
  space: "screen" | "logo";
}

export interface EncodeOptions {
  /** Gaussian blur sigma at full (1200 px) size. Default 20 */
  blur: number;
  /** Flow strength; scales the Grok-matched profile (strong at the glow's edge, weak in its core). Default 0.16 */
  flow: number;
  /** Glow gain before clipping. Default 1.5 */
  gain: number;
}

export interface PrepOptions {
  /** How to find the logo in an image. Default "auto" */
  mode: "auto" | "alpha" | "dark" | "light";
  /** Breathing room each side of the 1200×576 frame, 0–0.45. Default 0.19 */
  padding: number;
}

export interface FontOptions {
  family: string;
  weight: number;
  /** In em */
  letterSpacing: number;
  lineHeight: number;
  italic?: boolean;
}

export interface TextureSet {
  full: string;
  half?: string;
  quat?: string;
}

export type ImageSource = string | Blob | HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface SmokeOptions {
  /** Pre-encoded data textures (exported from the admin). Fastest to start. */
  texture?: string | TextureSet;
  /** Any logo image — encoded in the browser. Transparent PNG, SVG, or a flat logo on a solid background. */
  image?: ImageSource;
  /** A wordmark — rendered and encoded in the browser. "|" breaks lines. Default "SMOKE" when nothing else is given. */
  text?: string;
  font?: Partial<FontOptions>;
  prep?: Partial<PrepOptions>;
  encode?: Partial<EncodeOptions>;
  /** Direction the light comes from, degrees. 0 right, 90 top, 180 left, 270 bottom */
  angle?: number;
  /** Logo opacity 0–1 */
  opacity?: number;
  /**
   * Share of the turbulence layers to run, 0–1. Default 1 (full detail). Lower
   * gives calmer, smoother smoke and costs less; use it for quality tiers. Live via setDetail
   */
  detail?: number;
  /**
   * With a `color` tint: how far the light's hottest core blooms towards white,
   * 0–1. Default 0 (the hue holds right into the core). Live via setCore
   */
  core?: number;
  /** Render-time alpha dissolve that turns with the light. `true` for defaults */
  fade?: boolean | Partial<SmokeFade>;
  /** Pointer stirs the smoke. Default true */
  interactive?: boolean;
  /** Stop rendering while off screen. Default true */
  pauseOffscreen?: boolean;
  /** Canvas pixel ratio, 0.5–2. Default 1 (the effect is soft; 1 is plenty). Live via setDpr */
  dpr?: number;
  /**
   * Tint for the star, rim glow and pointer trail, replacing the default
   * blue/red. Any CSS colour, or a linear-RGB [r, g, b] triple (0–1, may exceed 1
   * for a hotter core). Tinted output tonemaps by the peak channel so the hue holds.
   */
  color?: SmokeColor | null;
  /**
   * Draw with alpha instead of opaque black (premultiplied, alpha = brightest
   * channel), so the page shows through without blend modes. Fixed at creation.
   */
  transparent?: boolean;
  /**
   * Pin the logo's 1200 × 576 texture frame to this element's box (an <img> or
   * <svg> of the same aspect) instead of centring it at half the container
   * height. Followed every frame, so scrolling, transitions and resizes stay aligned.
   * An element, a selector, or a React ref.
   */
  anchor?: SmokeAnchor | null;
  /** Called once the first frame is on screen (the canvas also gets `data-ready`) */
  onShow?: (smoke: SmokeController) => void;
  /** Mount the admin panel: true, or "query" to open only with ?smoke-admin in the URL */
  admin?: boolean | "query";
  onStats?: (stats: SmokeStats) => void;
  onError?: (error: Error) => void;
}

export type SmokeColor = string | [number, number, number];
export type SmokeAnchor = Element | string | { readonly current: Element | null };

export interface SmokeStats {
  fps: number;
  /** Adaptive resolution scale of the trail buffer, 0.5–1 */
  scale: number;
}

export interface RawTexture {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface SmokeConfig {
  angle: number;
  opacity: number;
  detail: number;
  core: number;
  fade: SmokeFade;
  encode: EncodeOptions;
  prep: PrepOptions;
  font: FontOptions;
  texture: string | TextureSet | null;
  image: ImageSource | null;
  text: string | null;
  interactive: boolean;
  color: SmokeColor | null;
  transparent: boolean;
  dpr: number;
}

export interface AdminOptions {
  title?: string;
  open?: boolean;
  /** Path used in the copied snippet. Default "/smoke" */
  texturePath?: string;
}

export interface SmokeAdmin {
  show(): void;
  hide(): void;
  toggle(): void;
  destroy(): void;
  element: HTMLElement;
}

export interface SmokeController {
  readonly element: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  stats: SmokeStats;
  /** True once the first frame is on screen (false again after a lost context) */
  ready: boolean;
  getConfig(): SmokeConfig;
  setAngle(degrees: number): void;
  setOpacity(value: number): void;
  setDetail(value: number): void;
  setCore(value: number): void;
  setFade(fade: boolean | Partial<SmokeFade>): void;
  setInteractive(value: boolean): void;
  setColor(color: SmokeColor | null): void;
  setDpr(value: number): void;
  setAnchor(anchor: SmokeAnchor | null): void;
  setEncode(encode: Partial<EncodeOptions>): void;
  setPrep(prep: Partial<PrepOptions>): Promise<void>;
  setFont(font: Partial<FontOptions>): Promise<void>;
  setText(text: string, font?: Partial<FontOptions>): Promise<void>;
  setImage(image: ImageSource, prep?: Partial<PrepOptions>): Promise<void>;
  setTexture(texture: string | TextureSet): Promise<void>;
  /** The prepared white-on-transparent mask (image/text sources) */
  getSource(): HTMLCanvasElement | null;
  /** logo.png / logoHalf.png / logoQuat.png as raw RGBA — pass each to encodePNG() */
  encodeVariants(): Array<RawTexture & { name: string }>;
  openAdmin(options?: AdminOptions): Promise<SmokeAdmin | null>;
  on(type: "stats", fn: (stats: SmokeStats) => void): () => void;
  on(type: "logo", fn: (logo: { kind: "texture" | "image" | "text"; width: number; height: number; data?: Uint8ClampedArray; url?: string }) => void): () => void;
  on(type: "error", fn: (error: Error) => void): () => void;
  on(type: "ready", fn: (smoke: SmokeController) => void): () => void;
  destroy(): void;
}

export function createSmoke(target: string | HTMLElement, options?: SmokeOptions): SmokeController;
/** CSS colour or linear triple → linear RGB (null = default look) */
export function parseColor(value: SmokeColor | null | undefined): [number, number, number] | null;

export const DEFAULT_FADE: Readonly<SmokeFade>;
export const DEFAULT_ENCODE: Readonly<EncodeOptions>;
export const DEFAULT_PREP: Readonly<PrepOptions>;
export const DEFAULT_FONT: Readonly<FontOptions>;
export const TEXTURE_WIDTH: 1200;
export const TEXTURE_HEIGHT: 576;
export const VARIANTS: ReadonlyArray<{ name: string; divisor: number }>;

export function loadImage(source: ImageSource): Promise<HTMLImageElement | HTMLCanvasElement | ImageBitmap>;
export function prepareSource(image: CanvasImageSource, options?: Partial<PrepOptions>): HTMLCanvasElement;
export function createFromText(text: string, font?: Partial<FontOptions>, prep?: Partial<PrepOptions>): Promise<HTMLCanvasElement>;
export function encodeTexture(source: CanvasImageSource, options?: Partial<EncodeOptions> & { divisor?: number }): RawTexture;
export function encodeAll(source: CanvasImageSource, options?: Partial<EncodeOptions>): Array<RawTexture & { name: string }>;
export function encodePNG(texture: RawTexture): Promise<Blob>;
export function canvasToRaw(canvas: HTMLCanvasElement): RawTexture;
export function downloadBlob(blob: Blob, name: string): void;
export function optionsFromAttributes(get: (name: string) => string | null): SmokeOptions;
export function loadAdmin(): Promise<{ mountAdmin: typeof mountAdmin }>;
export function mountAdmin(smoke: SmokeController, options?: AdminOptions): SmokeAdmin;
