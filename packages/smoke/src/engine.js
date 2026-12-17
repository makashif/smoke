import {
  DISPLAY_FRAGMENT_SHADER,
  FALLBACK_FRAGMENT_SHADER,
  FALLBACK_VERTEX_SHADER,
  TRAIL_FRAGMENT_SHADER,
  VERTEX_SHADER,
} from "./shaders.js";
import { NOISE_DATA_URI } from "./noise.js";
import {
  DEFAULT_ENCODE,
  DEFAULT_FONT,
  DEFAULT_PREP,
  createFromText,
  encodeAll,
  encodeTexture,
  loadImage,
  prepareSource,
} from "./encoder.js";

export const DEFAULT_FADE = Object.freeze({
  enabled: false,
  offset: 0,
  start: -0.9,
  end: 0.35,
  space: "screen",
});

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function normalizeFade(fade, base = DEFAULT_FADE) {
  if (fade === true) return { ...base, enabled: true };
  if (fade === false) return { ...base, enabled: false };
  return { ...base, ...(fade || {}) };
}

/**
 * Smoke tint → linear RGB, or null for the default blue/red look.
 * Any CSS colour (sRGB, read back through a 1px canvas so oklch(), hsl() and
 * named colours all work) or an already-linear [r, g, b] triple.
 */
export function parseColor(value) {
  if (value == null || value === false || value === "") return null;
  if (Array.isArray(value)) return [0, 1, 2].map((i) => clamp(num(value[i], 0), 0, 8));
  if (typeof document === "undefined") return null;
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = "#000";
  ctx.fillStyle = String(value);
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
}

/** Element, selector or React-style ref → element (resolved late: refs fill in after mount). */
function resolveAnchor(anchor) {
  if (!anchor) return null;
  if (typeof anchor === "string") return document.querySelector(anchor);
  if ("current" in anchor && !(anchor instanceof Element)) return anchor.current || null;
  return anchor instanceof Element ? anchor : null;
}

function normalize(options) {
  const hasSource = options.texture || options.image;
  return {
    angle: num(options.angle, 0),
    opacity: clamp(num(options.opacity, 1), 0, 1),
    detail: clamp(num(options.detail, 1), 0, 1),
    core: clamp(num(options.core, 0), 0, 1),
    fade: normalizeFade(options.fade),
    encode: { ...DEFAULT_ENCODE, ...(options.encode || {}) },
    prep: { ...DEFAULT_PREP, ...(options.prep || {}) },
    font: { ...DEFAULT_FONT, ...(options.font || {}) },
    texture: options.texture || null,
    image: options.image || null,
    text: options.text ?? (hasSource ? null : "SMOKE"),
    interactive: options.interactive !== false,
    pauseOffscreen: options.pauseOffscreen !== false,
    dpr: clamp(num(options.dpr, 1), 0.5, 2),
    admin: options.admin ?? false,
    color: options.color ?? null,
    transparent: options.transparent === true,
    anchor: options.anchor ?? null,
  };
}

/** Texture bucket by drawing-buffer width — same breakpoints as x.ai. */
const bucketFor = (width) => (width >= 900 ? 1 : width >= 450 ? 2 : 4);

function textureUrlFor(texture, bucket) {
  if (typeof texture === "string") return texture;
  const { full, half, quat } = texture;
  if (bucket === 1) return full || half || quat;
  if (bucket === 2) return half || full || quat;
  return quat || half || full;
}

/**
 * Mount the smoke effect into an element.
 *
 * @param {string | HTMLElement} target  element or selector; it is filled edge to edge
 * @param {import('./index').SmokeOptions} [options]
 * @returns {import('./index').SmokeController}
 */
export function createSmoke(target, options = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("@makashif/smoke: createSmoke() must run in the browser");
  }
  const el = typeof target === "string" ? document.querySelector(target) : target;
  if (!el) throw new Error(`@makashif/smoke: no element matches ${String(target)}`);

  const cfg = normalize(options);
  let tint = parseColor(cfg.color);
  let canvas = null;
  const listeners = { stats: new Set(), logo: new Set(), error: new Set(), ready: new Set() };
  const emit = (type, value) =>
    listeners[type].forEach((fn) => {
      try {
        fn(value);
      } catch (error) {
        console.error(error);
      }
    });
  if (options.onStats) listeners.stats.add(options.onStats);
  if (options.onError) listeners.error.add(options.onError);
  if (options.onShow) listeners.ready.add(options.onShow);
  const fail = (error) => {
    if (!listeners.error.size) console.error(error);
    canvas?.removeAttribute("data-ready");
    emit("error", error);
  };

  // --- Host --------------------------------------------------------------
  const host = getComputedStyle(el);
  if (host.position === "static") el.style.position = "relative";
  // Lets the canvas sit at z-index -1: above the host's background, below its content
  if (host.isolation !== "isolate") el.style.isolation = "isolate";

  canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    display: "block",
    zIndex: "-1",
    pointerEvents: "none",
    opacity: "0",
    transition: "opacity 1s ease-out",
  });
  el.prepend(canvas);

  let disposed = false;
  let admin = null;

  // Transparent output is premultiplied: black reads as clear over the page
  const contextOptions = { antialias: false, alpha: cfg.transparent, premultipliedAlpha: true };
  const gl = canvas.getContext("webgl2", contextOptions) || canvas.getContext("webgl", contextOptions);

  // Controller is built up-front so the no-WebGL path can still return one
  const controller = {
    element: el,
    canvas,
    getConfig: () => ({
      angle: cfg.angle,
      opacity: cfg.opacity,
      detail: cfg.detail,
      core: cfg.core,
      fade: { ...cfg.fade },
      encode: { ...cfg.encode },
      prep: { ...cfg.prep },
      font: { ...cfg.font },
      texture: cfg.texture,
      image: cfg.image,
      text: cfg.text,
      interactive: cfg.interactive,
      color: cfg.color,
      transparent: cfg.transparent,
      dpr: cfg.dpr,
    }),
    on(type, fn) {
      listeners[type]?.add(fn);
      return () => listeners[type]?.delete(fn);
    },
    stats: { fps: 0, scale: 1 },
    ready: false,
  };

  if (!gl) {
    fail(new Error("@makashif/smoke: WebGL is not available — showing a static fallback"));
    canvas.remove();
    return Object.assign(controller, {
      setAngle() {},
      setOpacity() {},
      setDetail() {},
      setCore() {},
      setFade() {},
      setInteractive() {},
      setColor() {},
      setDpr() {},
      setAnchor() {},
      setEncode() {},
      setPrep: async () => {},
      setFont: async () => {},
      setText: async () => {},
      setImage: async () => {},
      setTexture: async () => {},
      getSource: () => null,
      encodeVariants: () => [],
      openAdmin: async () => null,
      destroy() {},
    });
  }

  // Data textures must arrive byte-exact
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const resources = { buffers: [], textures: [], framebuffers: [], programs: [] };

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error("@makashif/smoke shader:", gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function program(vertex, fragment) {
    const vs = compile(gl.VERTEX_SHADER, vertex);
    const fs = compile(gl.FRAGMENT_SHADER, fragment);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error("@makashif/smoke link:", gl.getProgramInfoLog(p));
      return null;
    }
    resources.programs.push(p);
    return p;
  }

  let displayProgram = program(VERTEX_SHADER, DISPLAY_FRAGMENT_SHADER);
  let trailProgram = program(VERTEX_SHADER, TRAIL_FRAGMENT_SHADER);
  if (!displayProgram || !trailProgram) {
    console.warn("@makashif/smoke: using fallback shaders");
    displayProgram ||= program(FALLBACK_VERTEX_SHADER, FALLBACK_FRAGMENT_SHADER);
    trailProgram ||= program(FALLBACK_VERTEX_SHADER, FALLBACK_FRAGMENT_SHADER);
  }

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  resources.buffers.push(quad);

  for (const p of [displayProgram, trailProgram]) {
    gl.useProgram(p);
    const loc = gl.getAttribLocation(p, "aPosition");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  const uniforms = (p, names) =>
    Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, `u${n[0].toUpperCase()}${n.slice(1)}`)]));
  const U = uniforms(displayProgram, [
    "time", "resolution", "logoCenter", "logoSize", "logoRatio", "logoOpacity", "offset",
    "angle", "fadeDir", "fadeRange", "fadeMix", "fadeSpace", "noiseTexture", "logoTexture", "trailTexture",
    "tint", "tintMix", "transparent", "detail", "core",
  ]);
  const T = uniforms(trailProgram, [
    "time", "deltaTime", "resolution", "logoCenter", "logoSize", "logoRatio", "logoOpacity",
    "angle", "mouse", "mouseVelocity", "noiseTexture", "logoTexture", "previousFrame", "detail",
  ]);

  function texture(wrap = gl.CLAMP_TO_EDGE) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    resources.textures.push(t);
    return t;
  }

  const uploadRaw = (t, width, height, data) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  };

  // Neutral placeholder: flat flow, no glow, no mask — invisible until loaded
  const noiseTexture = texture(gl.REPEAT);
  uploadRaw(noiseTexture, 1, 1, new Uint8Array([128, 128, 128, 255]));
  const logoTexture = texture();
  uploadRaw(logoTexture, 1, 1, new Uint8Array([153, 153, 0, 0]));

  // Ping-pong trail targets
  let resolutionScale = 1;
  let targetWidth = 1;
  let targetHeight = 1;
  const trailTextures = [texture(), texture()];
  const trailFramebuffers = trailTextures.map((t) => {
    uploadRaw(t, 1, 1, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    resources.framebuffers.push(fb);
    return fb;
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  let currentTarget = 0;

  // Starts black, like the original (whose trail targets are allocated empty): the
  // trail decays towards its (0.5, 0.5, 0, 0) neutral over the first seconds.
  function clearTrail() {
    gl.clearColor(0, 0, 0, 0);
    for (const fb of trailFramebuffers) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // --- Layout ------------------------------------------------------------
  let cssWidth = 1;
  let cssHeight = 1;
  /**
   * The original shaders hard-code LOGO_RATIO 2.08 for its 1200 × 576 frame (true
   * ratio 2.0833). Kept for that frame so the twist and sizing match it exactly.
   */
  const frameRatio = (width, height) => (Math.abs(width / height - 1200 / 576) < 0.01 ? 2.08 : width / height);
  let logoRatio = 2.08;
  let warnedEmpty = false;

  // Last anchor rect relative to the canvas, to skip uniform updates when it holds still
  let anchorKey = "";

  /**
   * The logo frame in canvas uv: [centerX, centerY, sizeX, sizeY] (size y is
   * negative, textures are top-down) plus the free space beside it in CSS px.
   */
  function logoFrame() {
    const anchor = resolveAnchor(cfg.anchor);
    if (anchor) {
      const a = anchor.getBoundingClientRect();
      const c = canvas.getBoundingClientRect();
      if (a.width > 0 && a.height > 0 && c.width > 0 && c.height > 0) {
        return {
          frame: [
            (a.left + a.width / 2 - c.left) / c.width,
            1 - (a.top + a.height / 2 - c.top) / c.height,
            a.width / c.width,
            -a.height / c.height,
          ],
          gap: lightSideGap(a, c),
        };
      }
    }
    // The original's sizing: a placeholder <svg viewBox="0 0 1200 576"> half the
    // container high and as wide as that makes it, but never wider than the
    // container (it shrinks to fit), read in whole CSS pixels the way its
    // clientWidth/clientHeight report it.
    const svgH = cssHeight / 2;
    const svgW = Math.min(cssWidth, (svgH * 1200) / 576);
    const logoScale = (0.5 * (Math.round(svgW) / 1200)) / (Math.round(svgH) / 576);
    const scale = Math.max(logoScale, 1 - logoRatio / 4);
    const rx = Math.min(canvas.height / canvas.width, 1);
    const ry = Math.min(canvas.width / canvas.height, 1);
    const left = (cssWidth - svgW) / 2;
    const top = (cssHeight - svgH) / 2;
    const box = { left, right: left + svgW, top, bottom: top + svgH };
    const frameBox = { left: 0, right: cssWidth, top: 0, bottom: cssHeight };
    return { frame: [0.5, 0.5, scale * rx * logoRatio, -scale * ry], gap: lightSideGap(box, frameBox) };
  }

  /**
   * Room between the logo and the canvas edge on the side the light comes from,
   * as the original measured it (the right edge, for its light from the right).
   * Negative when the logo overhangs, which pushes the source further out.
   */
  function lightSideGap(logo, frame) {
    const a = (cfg.angle * Math.PI) / 180;
    if (Math.abs(Math.cos(a)) >= Math.abs(Math.sin(a))) {
      return Math.cos(a) > 0 ? frame.right - logo.right : logo.left - frame.left;
    }
    return Math.sin(a) > 0 ? logo.top - frame.top : frame.bottom - logo.bottom;
  }

  function applyFrame({ frame, gap }) {
    // Pushes the source off the frame edge when the logo crowds it
    const offsetX = -0.3 * (1 - Math.min(gap / 263, 1));
    gl.useProgram(displayProgram);
    gl.uniform2f(U.logoCenter, frame[0], frame[1]);
    gl.uniform2f(U.logoSize, frame[2], frame[3]);
    gl.uniform2f(U.offset, offsetX, 0);
    gl.useProgram(trailProgram);
    gl.uniform2f(T.logoCenter, frame[0], frame[1]);
    gl.uniform2f(T.logoSize, frame[2], frame[3]);
  }

  /** Anchored logos follow their element (scroll containers, transitions, late refs). */
  function trackAnchor() {
    if (!cfg.anchor) return;
    const next = logoFrame();
    const key = next.frame.map((v) => v.toFixed(5)).join();
    if (key !== anchorKey) {
      anchorKey = key;
      applyFrame(next);
    }
  }

  function updateLayout() {
    anchorKey = "";
    applyFrame(logoFrame());
    gl.useProgram(displayProgram);
    gl.uniform2f(U.resolution, canvas.width, canvas.height);
    gl.uniform1f(U.logoRatio, logoRatio);
    gl.useProgram(trailProgram);
    gl.uniform2f(T.resolution, canvas.width, canvas.height);
    gl.uniform1f(T.logoRatio, logoRatio);

    // Re-allocating discards the trail, so only do it when the size changed
    const width = Math.max(1, Math.floor(canvas.width * resolutionScale));
    const height = Math.max(1, Math.floor(canvas.height * resolutionScale));
    if (width !== targetWidth || height !== targetHeight) {
      targetWidth = width;
      targetHeight = height;
      for (const t of trailTextures) uploadRaw(t, width, height, null);
      clearTrail();
    }
  }

  function resize() {
    if (disposed) return;
    cssWidth = Math.max(1, el.clientWidth);
    cssHeight = Math.max(1, el.clientHeight);
    if (el.clientHeight === 0 && !warnedEmpty) {
      warnedEmpty = true;
      console.warn("@makashif/smoke: the container has no height — give it one (e.g. height: 100vh)");
    }
    const width = Math.max(1, Math.round(cssWidth * cfg.dpr));
    const height = Math.max(1, Math.round(cssHeight * cfg.dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    updateLayout();
    // Swap texture resolution when the size crosses a breakpoint (after first load)
    if (logoReady) refreshLogo();
  }

  // --- Logo sources --------------------------------------------------------
  let source = null; // prepared 1200×576 mask, for image/text sources
  let loadedImage = null;
  let loadedImageKey = null;
  let sourceToken = 0;
  let loadedBucket = 0;
  let logoToken = 0;
  let logoReady = false;
  const encoded = new Map();

  async function prepare() {
    const token = ++sourceToken;
    encoded.clear();
    if (cfg.texture) {
      source = null;
      return;
    }
    let next;
    if (cfg.image) {
      if (loadedImageKey !== cfg.image) {
        loadedImage = await loadImage(cfg.image);
        loadedImageKey = cfg.image;
      }
      next = prepareSource(loadedImage, cfg.prep);
    } else {
      next = await createFromText(cfg.text ?? "SMOKE", cfg.font, cfg.prep);
    }
    if (token === sourceToken) source = next;
  }

  async function uploadUrl(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`@makashif/smoke: ${url} → ${response.status}`);
    const blob = await response.blob();
    // Upload from an <img>, not createImageBitmap: Safari (macOS and iOS) ignores
    // premultiplyAlpha: "none" there and zeroes RGB wherever alpha is 0, which
    // wipes the glow and flow fields around the logo.
    const image = await loadImage(blob);
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (width > maxTextureSize || height > maxTextureSize) {
      console.warn(`@makashif/smoke: ${url} exceeds MAX_TEXTURE_SIZE (${maxTextureSize})`);
    }
    gl.bindTexture(gl.TEXTURE_2D, logoTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    return { width, height };
  }

  async function refreshLogo(force = false) {
    const bucket = bucketFor(canvas.width);
    if (!force && bucket === loadedBucket) return;
    const token = ++logoToken;
    try {
      if (cfg.texture) {
        const url = textureUrlFor(cfg.texture, bucket);
        const size = await uploadUrl(url);
        if (token !== logoToken || disposed) return;
        logoRatio = frameRatio(size.width, size.height);
        emit("logo", { kind: "texture", url, ...size });
      } else {
        // The source is prepared by prepare(); until then there is nothing to encode
        if (!source) return;
        let enc = encoded.get(bucket);
        if (!enc) {
          enc = encodeTexture(source, { ...cfg.encode, divisor: bucket });
          encoded.set(bucket, enc);
        }
        uploadRaw(logoTexture, enc.width, enc.height, new Uint8Array(enc.data.buffer));
        logoRatio = frameRatio(enc.width, enc.height);
        emit("logo", { kind: cfg.image ? "image" : "text", ...enc });
      }
      loadedBucket = bucket;
      logoReady = true;
      updateLayout();
      kick();
    } catch (error) {
      if (token === logoToken) fail(error);
    }
  }

  // --- Input ---------------------------------------------------------------
  let mouse = [0.5, 0.5];
  const smoothed = [0.5, 0.5];
  const onPointerMove = (event) => {
    if (!cfg.interactive) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    mouse = [
      (event.clientX - rect.left) / rect.width,
      1 - (event.clientY - rect.top) / rect.height,
    ];
  };

  // --- Loop ----------------------------------------------------------------
  let noiseReady = false;
  let running = false;
  let frameId = 0;
  let onscreen = true;
  let fps = 0;
  let frames = 0;
  let lastTime = 0;
  let fpsTime = 0;
  let scaleTime = 0;
  let shown = false;

  const shouldRun = () =>
    !disposed && noiseReady && logoReady && onscreen && !document.hidden;

  function kick() {
    if (!running && shouldRun()) {
      running = true;
      lastTime = 0;
      // Like the original, the very first frame is drawn the moment everything
      // has loaded, at time 0; after that the display's refresh drives it.
      if (!shown) frame(0);
      else frameId = requestAnimationFrame(frame);
    }
  }

  function frame(time) {
    if (!shouldRun()) {
      running = false;
      return;
    }

    // A paused tab, a throttled frame or the first frame is not a frame time —
    // counting it reads as ~0 fps and needlessly drops the resolution
    const resumed = lastTime === 0 || time - lastTime > 500;
    const deltaTime = lastTime > 0 ? Math.min((time - lastTime) * 0.001, 0.05) : 0.0167;
    lastTime = time;
    if (resumed) {
      frames = 0;
      fpsTime = time;
      scaleTime = time;
    }
    frames++;

    if (time - fpsTime >= 1000) {
      fps = Math.round((1000 * frames) / (time - fpsTime));
      fpsTime = time;
      frames = 0;
      controller.stats = { fps, scale: resolutionScale };
      emit("stats", controller.stats);
      if (time - scaleTime >= 2000) {
        if (fps < 30 && resolutionScale > 0.5) {
          resolutionScale = Math.max(0.5, resolutionScale - 0.1);
          updateLayout();
        } else if (fps > 55 && resolutionScale < 1) {
          resolutionScale = Math.min(1, resolutionScale + 0.1);
          updateLayout();
        }
        scaleTime = time;
      }
    }

    const dx = mouse[0] - smoothed[0];
    const dy = mouse[1] - smoothed[1];
    const vx = dx;
    const vy = dy;
    smoothed[0] += dx;
    smoothed[1] += dy;

    const angle = (cfg.angle * Math.PI) / 180;
    const next = (currentTarget + 1) % 2;
    trackAnchor();

    // Trail pass — viewport must match the scaled target or it renders clipped
    gl.bindFramebuffer(gl.FRAMEBUFFER, trailFramebuffers[next]);
    gl.viewport(0, 0, targetWidth, targetHeight);
    gl.useProgram(trailProgram);
    gl.uniform1f(T.time, time * 0.001);
    gl.uniform1f(T.deltaTime, deltaTime);
    gl.uniform1f(T.angle, angle);
    gl.uniform1f(T.logoOpacity, cfg.opacity);
    gl.uniform1f(T.detail, cfg.detail);
    gl.uniform2f(T.mouse, mouse[0], mouse[1]);
    gl.uniform2f(T.mouseVelocity, vx, vy);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noiseTexture);
    gl.uniform1i(T.noiseTexture, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, trailTextures[currentTarget]);
    gl.uniform1i(T.previousFrame, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, logoTexture);
    gl.uniform1i(T.logoTexture, 2);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Display pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(displayProgram);
    gl.uniform1f(U.time, time * 0.001);
    gl.uniform1f(U.angle, angle);
    gl.uniform1f(U.logoOpacity, cfg.opacity);
    gl.uniform1f(U.detail, cfg.detail);
    gl.uniform1f(U.core, cfg.core);
    gl.uniform3f(U.tint, ...(tint || [0, 0, 0]));
    gl.uniform1f(U.tintMix, tint ? 1 : 0);
    gl.uniform1f(U.transparent, cfg.transparent ? 1 : 0);
    // The fade axis is stored relative to the light, so it turns with the smoke
    const fadeAngle = angle + (cfg.fade.offset * Math.PI) / 180;
    gl.uniform2f(U.fadeDir, Math.cos(fadeAngle), Math.sin(fadeAngle));
    gl.uniform2f(U.fadeRange, cfg.fade.start, cfg.fade.end);
    gl.uniform1f(U.fadeMix, cfg.fade.enabled ? 1 : 0);
    gl.uniform1f(U.fadeSpace, cfg.fade.space === "logo" ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noiseTexture);
    gl.uniform1i(U.noiseTexture, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, logoTexture);
    gl.uniform1i(U.logoTexture, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, trailTextures[next]);
    gl.uniform1i(U.trailTexture, 2);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    currentTarget = next;
    if (!shown) {
      shown = true;
      canvas.style.opacity = "1";
      canvas.setAttribute("data-ready", "");
      controller.ready = true;
      emit("ready", controller);
    }
    frameId = requestAnimationFrame(frame);
  }

  // --- Wiring --------------------------------------------------------------
  const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(el);
  if (!resizeObserver) window.addEventListener("resize", resize);

  const intersectionObserver =
    cfg.pauseOffscreen && typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(([entry]) => {
          onscreen = entry.isIntersecting;
          kick();
        })
      : null;
  intersectionObserver?.observe(el);

  const onVisibility = () => kick();
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pointermove", onPointerMove, { passive: true });

  const onContextLost = (event) => {
    event.preventDefault();
    running = false;
    controller.ready = false;
    fail(new Error("@makashif/smoke: WebGL context lost"));
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  const noise = new Image();
  noise.onload = () => {
    if (disposed) return;
    gl.bindTexture(gl.TEXTURE_2D, noiseTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, noise);
    noiseReady = true;
    kick();
  };
  noise.src = NOISE_DATA_URI;

  resize();
  clearTrail();
  prepare()
    .then(() => refreshLogo(true))
    .catch(fail);

  // --- Public API ----------------------------------------------------------
  async function reload(mutate) {
    mutate();
    source = null;
    await prepare();
    await refreshLogo(true);
  }

  Object.assign(controller, {
    setAngle(value) {
      cfg.angle = num(value, cfg.angle);
      // The source is pushed out on the light's side, which turns with the angle
      anchorKey = "";
      applyFrame(logoFrame());
    },
    setOpacity(value) {
      cfg.opacity = clamp(num(value, cfg.opacity), 0, 1);
    },
    setDetail(value) {
      cfg.detail = clamp(num(value, cfg.detail), 0, 1);
    },
    setCore(value) {
      cfg.core = clamp(num(value, cfg.core), 0, 1);
    },
    setFade(fade) {
      cfg.fade = normalizeFade(fade, cfg.fade);
    },
    setInteractive(value) {
      cfg.interactive = value !== false;
    },
    setColor(color) {
      cfg.color = color ?? null;
      tint = parseColor(cfg.color);
    },
    setDpr(value) {
      const dpr = clamp(num(value, cfg.dpr), 0.5, 2);
      if (dpr === cfg.dpr) return;
      cfg.dpr = dpr;
      resize();
    },
    setAnchor(anchor) {
      cfg.anchor = anchor ?? null;
      updateLayout();
    },
    setEncode(encode) {
      cfg.encode = { ...cfg.encode, ...encode };
      if (!cfg.texture) {
        encoded.clear();
        refreshLogo(true);
      }
    },
    setPrep(prep) {
      return reload(() => {
        cfg.prep = { ...cfg.prep, ...prep };
      });
    },
    setFont(font) {
      return reload(() => {
        cfg.font = { ...cfg.font, ...font };
      });
    },
    setText(text, font) {
      return reload(() => {
        cfg.texture = null;
        cfg.image = null;
        cfg.text = String(text ?? "");
        if (font) cfg.font = { ...cfg.font, ...font };
      });
    },
    setImage(image, prep) {
      return reload(() => {
        cfg.texture = null;
        cfg.text = null;
        cfg.image = image;
        if (prep) cfg.prep = { ...cfg.prep, ...prep };
      });
    },
    setTexture(textureSet) {
      return reload(() => {
        cfg.texture = textureSet;
        cfg.image = null;
        cfg.text = null;
      });
    },
    /** The prepared white-on-transparent mask (image/text sources only). */
    getSource: () => source,
    /** logo.png / logoHalf.png / logoQuat.png as raw RGBA, ready for encodePNG. */
    encodeVariants: () => (source ? encodeAll(source, cfg.encode) : []),
    async openAdmin(adminOptions) {
      if (admin) {
        admin.show();
        return admin;
      }
      const { mountAdmin } = await import("./gui.js");
      if (disposed) return null;
      admin = mountAdmin(controller, adminOptions);
      return admin;
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      admin?.destroy();
      admin = null;
      resources.buffers.forEach((b) => gl.deleteBuffer(b));
      resources.textures.forEach((t) => gl.deleteTexture(t));
      resources.framebuffers.forEach((f) => gl.deleteFramebuffer(f));
      resources.programs.forEach((p) => gl.deleteProgram(p));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
      Object.values(listeners).forEach((set) => set.clear());
    },
  });

  const wantsAdmin =
    cfg.admin === true ||
    (cfg.admin === "query" && new URLSearchParams(location.search).has("smoke-admin"));
  if (wantsAdmin) controller.openAdmin().catch(fail);

  return controller;
}
