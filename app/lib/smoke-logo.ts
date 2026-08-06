/**
 * Encoder for the smoke effect's logo data texture.
 *
 * The shader does not read the logo as a picture — it reads four packed fields:
 *   R = 0.6 + FLOW * flowDirection.x     (unit vector, +x = right)
 *   G = 0.6 - FLOW * flowDirection.y     (unit vector, +y = down, hence the minus)
 *   B = clamp(GAIN * blur(alpha))        glow / twirl mask
 *   A = the original alpha               logo mask, drawn white by the shader
 *
 * Those constants were measured off x.ai's own logo.png rather than guessed:
 * B correlates 0.987 with a sigma-20 blur of the alpha at ~1.49 gain, and the
 * RG pair correlates ~0.82 with the *normalized* gradient of that blur — the
 * direction is unit length everywhere, not the raw gradient.
 */

export type EncodeOptions = {
  /** Gaussian blur sigma at full (1200px-wide) size, in pixels */
  blur: number;
  /** How far the flow vectors deviate from the 0.6 neutral */
  flow: number;
  /** Gain applied to the blurred alpha before clipping */
  gain: number;
};

/** Measured off x.ai's logo.png: best-fit flow 0.163, glow gain ~1.49, sigma 20 */
export const DEFAULT_ENCODE: EncodeOptions = { blur: 20, flow: 0.16, gain: 1.5 };

export const VARIANTS = [
  { name: "logo.png", divisor: 1 },
  { name: "logoHalf.png", divisor: 2 },
  { name: "logoQuat.png", divisor: 4 },
] as const;

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Encode one size. `divisor` shrinks the output; blur scales with it so every
 * variant keeps the same look — which is why the real assets are encoded per
 * size rather than downscaled from the full-size texture.
 */
export type EncodeResult = {
  canvas: HTMLCanvasElement;
  imageData: ImageData;
};

export function encodeLogo(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  divisor: number,
  options: EncodeOptions,
): EncodeResult {
  const width = Math.max(1, Math.floor(sourceWidth / divisor));
  const height = Math.max(1, Math.floor(sourceHeight / divisor));
  const sigma = options.blur / divisor;

  // Sharp copy — the alpha mask
  const sharp = canvasOf(width, height);
  const sharpCtx = sharp.getContext("2d", { willReadFrequently: true })!;
  sharpCtx.drawImage(source, 0, 0, width, height);
  const sharpData = sharpCtx.getImageData(0, 0, width, height).data;

  // Blurred copy — the glow mask. Canvas `blur(Npx)` is a Gaussian of sigma N.
  const soft = canvasOf(width, height);
  const softCtx = soft.getContext("2d", { willReadFrequently: true })!;
  softCtx.filter = `blur(${sigma}px)`;
  softCtx.drawImage(source, 0, 0, width, height);
  softCtx.filter = "none";
  const softData = softCtx.getImageData(0, 0, width, height).data;

  // B first, so the flow can be taken from it
  const blue = new Float32Array(width * height);
  for (let i = 0; i < blue.length; i++) {
    blue[i] = Math.min(1, (softData[i * 4 + 3] / 255) * options.gain);
  }

  const out = new ImageData(width, height);
  const at = (x: number, y: number) =>
    blue[Math.min(height - 1, Math.max(0, y)) * width +
      Math.min(width - 1, Math.max(0, x))];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;

      // Central differences on the glow field
      const gx = (at(x + 1, y) - at(x - 1, y)) * 0.5;
      const gy = (at(x, y + 1) - at(x, y - 1)) * 0.5;

      // Unit direction — magnitude carries no information in this encoding
      const length = Math.hypot(gx, gy);
      const ux = length > 1e-6 ? gx / length : 0;
      const uy = length > 1e-6 ? gy / length : 0;

      out.data[i * 4] = Math.round(
        Math.min(255, Math.max(0, (0.6 + options.flow * ux) * 255)),
      );
      out.data[i * 4 + 1] = Math.round(
        Math.min(255, Math.max(0, (0.6 - options.flow * uy) * 255)),
      );
      out.data[i * 4 + 2] = Math.round(blue[i] * 255);
      out.data[i * 4 + 3] = sharpData[i * 4 + 3];
    }
  }

  const result = canvasOf(width, height);
  result.getContext("2d")!.putImageData(out, 0, 0);
  return { canvas: result, imageData: out };
}

export function encodeAllVariants(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  options: EncodeOptions,
) {
  return VARIANTS.map((variant) => ({
    name: variant.name,
    ...encodeLogo(
      source,
      sourceWidth,
      sourceHeight,
      variant.divisor,
      options,
    ),
  }));
}

/**
 * Encode raw RGBA ImageData into a PNG blob, bypassing canvas premultiplication.
 *
 * The smoke shader reads R,G flow vectors (centered at 0.6) even where alpha = 0.
 * canvas.toBlob() premultiplies RGB by alpha, zeroing them out in transparent
 * pixels and destroying the flow field. This function writes raw pixel values
 * directly into an uncompressed PNG so every byte survives the round-trip.
 */
export function imageDataToPngBlob(imageData: ImageData): Blob {
  const { width, height, data } = imageData;

  // PNG uses big-endian 4-byte integers
  const be32 = (v: number) => [
    (v >>> 24) & 0xff,
    (v >>> 16) & 0xff,
    (v >>> 8) & 0xff,
    v & 0xff,
  ];

  // CRC-32 (ISO 3309 / PNG spec)
  const crcTable: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c;
  }
  const crc32 = (buf: number[]) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++)
      c = crcTable[(c ^ buf[i]) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };

  // Adler-32 (zlib checksum)
  const adler32 = (buf: Uint8Array) => {
    let a = 1,
      b = 0;
    for (let i = 0; i < buf.length; i++) {
      a = (a + buf[i]!) % 65521;
      b = (b + a) % 65521;
    }
    return ((b << 16) | a) >>> 0;
  };

  // Build raw (uncompressed) IDAT payload: filter-byte + RGBA per row
  const rawRow = 1 + width * 4; // filter byte + pixel data
  const rawLen = rawRow * height;
  const raw = new Uint8Array(rawLen);
  for (let y = 0; y < height; y++) {
    const rowOff = y * rawRow;
    raw[rowOff] = 0; // filter: None
    for (let x = 0; x < width; x++) {
      const si = (y * width + x) * 4;
      const di = rowOff + 1 + x * 4;
      raw[di] = data[si]!;
      raw[di + 1] = data[si + 1]!;
      raw[di + 2] = data[si + 2]!;
      raw[di + 3] = data[si + 3]!;
    }
  }

  // Wrap in a zlib stored block (uncompressed deflate)
  // zlib header (CM=8, CINFO=7, no dict, FLEVEL=0 → 0x78 0x01)
  const zlibHead = [0x78, 0x01];
  // deflate stored blocks: split raw into ≤65535-byte blocks
  const maxBlock = 65535;
  const blocks: number[] = [];
  for (let off = 0; off < rawLen; off += maxBlock) {
    const end = Math.min(off + maxBlock, rawLen);
    const len = end - off;
    const last = end >= rawLen ? 1 : 0;
    blocks.push(last, len & 0xff, (len >> 8) & 0xff, ~len & 0xff, (~len >> 8) & 0xff);
    for (let i = off; i < end; i++) blocks.push(raw[i]!);
  }
  const adler = adler32(raw);
  const zlibData = [
    ...zlibHead,
    ...blocks,
    ...be32(adler),
  ];

  // PNG chunk helper
  const chunk = (type: string, body: number[]) => {
    const typeBytes = [...type].map((c) => c.charCodeAt(0));
    const payload = [...typeBytes, ...body];
    return [...be32(body.length), ...payload, ...be32(crc32(payload))];
  };

  // IHDR: width, height, bitDepth=8, colorType=6 (RGBA), compression=0, filter=0, interlace=0
  const ihdr = chunk("IHDR", [
    ...be32(width),
    ...be32(height),
    8, 6, 0, 0, 0,
  ]);
  const idat = chunk("IDAT", zlibData);
  const iend = chunk("IEND", []);

  const signature = [137, 80, 78, 71, 13, 10, 26, 10]; // PNG magic
  const png = new Uint8Array([...signature, ...ihdr, ...idat, ...iend]);
  return new Blob([png], { type: "image/png" });
}

export function downloadCanvas(
  _canvas: HTMLCanvasElement,
  name: string,
  imageData?: ImageData,
) {
  if (imageData) {
    // Use the raw ImageData path to preserve RGB at alpha=0
    const blob = imageDataToPngBlob(imageData);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  } else {
    // Legacy fallback — premultiplied, but still works for opaque textures
    _canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  }
}
