/**
 * Logo → smoke data texture, encoded the way Grok's (x.ai's) own textures are.
 *
 * The shader does not read the logo as a picture. It reads four packed fields:
 *   R = 0.6 + L * dir.x         flow direction, +x = right
 *   G = 0.6 - L * dir.y         flow direction, +y = down (hence minus)
 *   B = clamp(gain * blur(A))   glow / twirl mask
 *   A = the logo mask           drawn white by the shader
 *
 * Measured off x.ai's logo.png: B is a sigma-20 blur of the alpha at 1.5 gain.
 * The flow is not a constant-length gradient: it follows the letter shape and
 * is strongest at the glow's outer edge (L ≈ 0.33) and weakest in its core
 * (L ≈ 0.13). See FLOW_SHAPE.
 */

export const TEXTURE_WIDTH = 1200;
export const TEXTURE_HEIGHT = 576;

export const DEFAULT_ENCODE = Object.freeze({ blur: 20, flow: 0.16, gain: 1.5 });
/**
 * The flow profile of Grok's own textures, fitted against x.ai's logo.png:
 * direction from the un-faded shape blurred at 1.1 × the glow blur, strength
 * base + edge · e^(−glow/falloff), and 0.5 outside the glow (the shader scales
 * every use of the flow by the glow, so that value never shows).
 */
const FLOW_SHAPE = Object.freeze({ blur: 1.1, base: 0.13, edge: 0.2, falloff: 0.12, outside: 0.5 });
export const DEFAULT_PREP = Object.freeze({ mode: "auto", padding: 0.19 });
export const DEFAULT_FONT = Object.freeze({
  family: '"Helvetica Neue", Helvetica, Arial, system-ui, sans-serif',
  weight: 700,
  letterSpacing: 0,
  lineHeight: 1.05,
});

export const VARIANTS = Object.freeze([
  { name: "logo.png", divisor: 1 },
  { name: "logoHalf.png", divisor: 2 },
  { name: "logoQuat.png", divisor: 4 },
]);

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function sizeOf(source) {
  const width = source.naturalWidth || source.videoWidth || source.width || 0;
  const height =
    source.naturalHeight || source.videoHeight || source.height || 0;
  return { width, height };
}

/** Accepts a URL, Blob/File, <img>, <canvas> or ImageBitmap. */
export async function loadImage(source) {
  if (!source) throw new Error("@makashif/smoke: no image given");
  if (
    (typeof HTMLCanvasElement !== "undefined" &&
      source instanceof HTMLCanvasElement) ||
    (typeof ImageBitmap !== "undefined" && source instanceof ImageBitmap)
  ) {
    return source;
  }
  if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement) {
    if (!source.complete || !source.naturalWidth) await source.decode();
    return source;
  }

  const isBlob = typeof Blob !== "undefined" && source instanceof Blob;
  const url = isBlob ? URL.createObjectURL(source) : String(source);
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.decoding = "async";
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error(`@makashif/smoke: could not load image ${isBlob ? "(file)" : url}`);
  } finally {
    if (isBlob) setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  return image;
}

const luminance = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/**
 * Turn *any* logo image into the white-on-transparent source the encoder wants:
 * work out which pixels are the logo, trim to them, and centre the result in a
 * 1200×576 frame with the same breathing room x.ai's asset has (~19% a side).
 *
 * mode:
 *   "auto"   transparent PNG → alpha; otherwise judge the background from the border
 *   "alpha"  use the image's own alpha (keeps any fade you painted in)
 *   "dark"   dark logo on a light background
 *   "light"  light logo on a dark background
 */
export function prepareSource(image, options = {}) {
  const { mode = "auto", padding = DEFAULT_PREP.padding } = options;
  const { width: sw, height: sh } = sizeOf(image);
  // SVGs without intrinsic size report 0 — rasterize them at a sane size
  const baseW = sw || 1200;
  const baseH = sh || 600;

  // Rasterize big: crisp for SVG, enough resolution to trim tightly
  const k = 2048 / Math.max(baseW, baseH);
  const work = makeCanvas(baseW * k, baseH * k);
  const workCtx = work.getContext("2d", { willReadFrequently: true });
  workCtx.drawImage(image, 0, 0, work.width, work.height);
  const { data } = workCtx.getImageData(0, 0, work.width, work.height);
  const W = work.width;
  const H = work.height;
  const count = W * H;

  // Decide the mode
  let resolved = mode;
  if (mode === "auto") {
    let translucent = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] < 250) translucent++;
    if (translucent / count > 0.02) {
      resolved = "alpha";
    } else {
      let edge = 0;
      let n = 0;
      for (let x = 0; x < W; x++) {
        for (const y of [0, H - 1]) {
          const i = (y * W + x) * 4;
          edge += luminance(data[i], data[i + 1], data[i + 2]);
          n++;
        }
      }
      for (let y = 0; y < H; y++) {
        for (const x of [0, W - 1]) {
          const i = (y * W + x) * 4;
          edge += luminance(data[i], data[i + 1], data[i + 2]);
          n++;
        }
      }
      resolved = edge / n > 0.5 ? "dark" : "light";
    }
  }

  // Build the mask
  const mask = new Float32Array(count);
  if (resolved === "alpha") {
    for (let p = 0; p < count; p++) mask[p] = data[p * 4 + 3] / 255;
  } else {
    // Stretch between the background level and the far end of the histogram so
    // anti-aliased logos on off-white or off-black still come out solid.
    const lum = new Float32Array(count);
    const histogram = new Uint32Array(256);
    for (let p = 0; p < count; p++) {
      const i = p * 4;
      const l = luminance(data[i], data[i + 1], data[i + 2]);
      lum[p] = l;
      histogram[Math.min(255, Math.round(l * 255))]++;
    }
    const percentile = (q) => {
      let acc = 0;
      const target = q * count;
      for (let b = 0; b < 256; b++) {
        acc += histogram[b];
        if (acc >= target) return b / 255;
      }
      return 1;
    };
    const lo = percentile(0.01);
    const hi = percentile(0.99);
    const span = Math.max(0.05, hi - lo);
    for (let p = 0; p < count; p++) {
      const t =
        resolved === "dark" ? (hi - lum[p]) / span : (lum[p] - lo) / span;
      mask[p] = Math.min(1, Math.max(0, t)) * (data[p * 4 + 3] / 255);
    }
  }

  // Trim
  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (mask[y * W + x] > 0.04) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) {
    throw new Error(
      "@makashif/smoke: no logo found in the image — try another prep mode",
    );
  }
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;

  // White shape, mask as alpha
  const crop = makeCanvas(bw, bh);
  const cropCtx = crop.getContext("2d");
  const cropData = cropCtx.createImageData(bw, bh);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const o = (y * bw + x) * 4;
      cropData.data[o] = 255;
      cropData.data[o + 1] = 255;
      cropData.data[o + 2] = 255;
      cropData.data[o + 3] = Math.round(mask[(y + y0) * W + (x + x0)] * 255);
    }
  }
  cropCtx.putImageData(cropData, 0, 0);

  // Fit into the frame
  const pad = Math.min(0.45, Math.max(0, padding));
  const innerW = TEXTURE_WIDTH * (1 - 2 * pad);
  const innerH = TEXTURE_HEIGHT * (1 - 2 * pad);
  const s = Math.min(innerW / bw, innerH / bh);
  const dw = bw * s;
  const dh = bh * s;
  const out = makeCanvas(TEXTURE_WIDTH, TEXTURE_HEIGHT);
  const outCtx = out.getContext("2d");
  outCtx.imageSmoothingQuality = "high";
  outCtx.drawImage(
    crop,
    (TEXTURE_WIDTH - dw) / 2,
    (TEXTURE_HEIGHT - dh) / 2,
    dw,
    dh,
  );
  out.dataset.prepMode = resolved;
  return out;
}

/**
 * Create a source from text — for when there is no logo file yet.
 * `|` or a newline breaks lines. Shaping (Arabic, Devanagari…) is the browser's.
 */
export async function createFromText(text, font = {}, prep = {}) {
  const f = { ...DEFAULT_FONT, ...font };
  const size = 220;
  const fontString = `${f.italic ? "italic " : ""}${f.weight} ${size}px ${f.family}`;
  try {
    await document.fonts?.load(fontString, text);
  } catch {
    /* fall back to whatever is available */
  }

  const lines = String(text || " ").split(/\n|\|/);
  const measure = makeCanvas(8, 8).getContext("2d");
  measure.font = fontString;
  if ("letterSpacing" in measure) {
    measure.letterSpacing = `${f.letterSpacing * size}px`;
  }
  const widths = lines.map((line) => measure.measureText(line).width);
  const lineHeight = size * f.lineHeight;
  const canvas = makeCanvas(
    Math.max(...widths, 1) + size,
    lineHeight * lines.length + size,
  );
  const ctx = canvas.getContext("2d");
  ctx.font = fontString;
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${f.letterSpacing * size}px`;
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    ctx.fillText(
      line,
      canvas.width / 2,
      size / 2 + lineHeight * (i + 0.5),
    );
  });
  return prepareSource(canvas, { ...prep, mode: "alpha" });
}

// --- Gaussian blur: three box passes, O(n) whatever the sigma ----------------

function boxSizes(sigma, n) {
  const ideal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(ideal);
  if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const m = Math.round(
    (12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4),
  );
  return Array.from({ length: n }, (_, i) => (i < m ? wl : wu));
}

function boxPass(src, dst, w, h, r, horizontal) {
  const inv = 1 / (r + r + 1);
  const outer = horizontal ? h : w;
  const inner = horizontal ? w : h;
  for (let o = 0; o < outer; o++) {
    const at = (i) => (horizontal ? o * w + i : i * w + o);
    let acc = 0;
    for (let i = -r; i <= r; i++) if (i >= 0 && i < inner) acc += src[at(i)];
    for (let i = 0; i < inner; i++) {
      dst[at(i)] = acc * inv;
      const add = i + r + 1;
      const sub = i - r;
      if (add < inner) acc += src[at(add)];
      if (sub >= 0) acc -= src[at(sub)];
    }
  }
}

function gaussianBlur(field, w, h, sigma) {
  if (sigma < 0.5) return field.slice();
  let a = field.slice();
  let b = new Float32Array(field.length);
  for (const size of boxSizes(sigma, 3)) {
    const r = (size - 1) / 2;
    boxPass(a, b, w, h, r, true);
    boxPass(b, a, w, h, r, false);
  }
  return a;
}

/**
 * Encode one size. `divisor` shrinks the output and the blur with it, so every
 * variant keeps the same look — the real assets are encoded per size, never
 * downscaled from the full-size texture.
 *
 * Returns raw RGBA. Keep it raw: a canvas round-trip premultiplies and wipes the
 * flow field wherever alpha is 0.
 */
export function encodeTexture(source, options = {}) {
  const { divisor = 1, blur, flow, gain } = { ...DEFAULT_ENCODE, ...options };
  const { width: sw, height: sh } = sizeOf(source);
  const width = Math.max(1, Math.floor(sw / divisor));
  const height = Math.max(1, Math.floor(sh / divisor));

  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;

  const count = width * height;
  const alpha = new Float32Array(count);
  const shape = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    alpha[p] = pixels[p * 4 + 3] / 255;
    // The flow follows the letter SHAPE, so a faded stroke still swirls the same way
    shape[p] = alpha[p] > 0.02 ? 1 : 0;
  }

  const soft = gaussianBlur(alpha, width, height, blur / divisor);
  const glow = new Float32Array(count);
  for (let p = 0; p < count; p++) glow[p] = Math.min(1, soft[p] * gain);
  const field = gaussianBlur(shape, width, height, (blur * FLOW_SHAPE.blur) / divisor);

  const data = new Uint8ClampedArray(count * 4);
  const at = (x, y) =>
    field[
      Math.min(height - 1, Math.max(0, y)) * width +
        Math.min(width - 1, Math.max(0, x))
    ];
  // `flow` scales the whole profile; at its 0.16 default the profile is Grok's
  const scale = flow / DEFAULT_ENCODE.flow;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const gx = (at(x + 1, y) - at(x - 1, y)) * 0.5;
      const gy = (at(x, y + 1) - at(x, y - 1)) * 0.5;
      const length = Math.hypot(gx, gy);
      let r = FLOW_SHAPE.outside;
      let g = FLOW_SHAPE.outside;
      if (Math.round(glow[p] * 255) > 0 && length > 1e-9) {
        // Strongest at the glow's outer edge, weakest in its core
        const strength = scale * (FLOW_SHAPE.base + FLOW_SHAPE.edge * Math.exp(-glow[p] / FLOW_SHAPE.falloff));
        r = 0.6 + (strength * gx) / length;
        g = 0.6 - (strength * gy) / length;
      }
      data[p * 4] = Math.round(Math.min(1, Math.max(0, r)) * 255);
      data[p * 4 + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255);
      data[p * 4 + 2] = Math.round(glow[p] * 255);
      data[p * 4 + 3] = Math.round(alpha[p] * 255);
    }
  }

  return { width, height, data };
}

export function encodeAll(source, options = {}) {
  return VARIANTS.map((variant) => ({
    name: variant.name,
    ...encodeTexture(source, { ...options, divisor: variant.divisor }),
  }));
}

// --- PNG writer: raw RGBA in, every byte preserved ---------------------------

let crcTable = null;
function crc32(bytes, crc = 0xffffffff) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  for (let i = 0; i < bytes.length; i++) {
    crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return crc;
}

function adler32(bytes) {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

async function zlib(raw) {
  if (typeof CompressionStream !== "undefined") {
    const stream = new Blob([raw])
      .stream()
      .pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  // Fallback: stored (uncompressed) deflate blocks
  const blocks = Math.ceil(raw.length / 65535) || 1;
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let o = 2;
  for (let off = 0; off < raw.length || off === 0; off += 65535) {
    const len = Math.min(65535, raw.length - off);
    out[o++] = off + len >= raw.length ? 1 : 0;
    out[o++] = len & 0xff;
    out[o++] = len >>> 8;
    out[o++] = ~len & 0xff;
    out[o++] = (~len >>> 8) & 0xff;
    out.set(raw.subarray(off, off + len), o);
    o += len;
    if (raw.length === 0) break;
  }
  const adler = adler32(raw);
  out[o++] = adler >>> 24;
  out[o++] = (adler >>> 16) & 0xff;
  out[o++] = (adler >>> 8) & 0xff;
  out[o++] = adler & 0xff;
  return out.subarray(0, o);
}

/** Encode raw RGBA (from encodeTexture) as a PNG Blob without premultiplying. */
export async function encodePNG({ width, height, data }) {
  // Sub filter per row: smaller files, still lossless
  const stride = width * 4 + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    const src = y * width * 4;
    raw[row] = 1;
    for (let i = 0; i < width * 4; i++) {
      const left = i >= 4 ? data[src + i - 4] : 0;
      raw[row + 1 + i] = (data[src + i] - left) & 0xff;
    }
  }
  const idat = await zlib(raw);

  const chunk = (type, body) => {
    const out = new Uint8Array(12 + body.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, body.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(body, 8);
    view.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)) ^ 0xffffffff);
    return out;
  };

  const header = new Uint8Array(13);
  const hv = new DataView(header.buffer);
  hv.setUint32(0, width);
  hv.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);

  return new Blob(
    [
      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("IDAT", idat),
      chunk("IEND", new Uint8Array(0)),
    ],
    { type: "image/png" },
  );
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Canvas → raw RGBA, for saving the prepared source mask. */
export function canvasToRaw(canvas) {
  const { width, height } = canvas;
  const data = canvas.getContext("2d").getImageData(0, 0, width, height).data;
  return { width, height, data };
}
