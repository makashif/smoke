/**
 * Admin panel for @makashif/smoke — the same glass / amber theme as the
 * @makashif/particles GUI. Lazy-loaded: visitors never download it unless the
 * panel is opened (`admin: true`, `admin: "query"` + ?smoke-admin, or openAdmin()).
 */
import {
  DEFAULT_ENCODE,
  DEFAULT_PREP,
  canvasToRaw,
  downloadBlob,
  encodePNG,
} from "./encoder.js";
import { DEFAULT_FADE } from "./engine.js";

const CSS = `
.msk,.msk *{box-sizing:border-box;font-family:ui-sans-serif,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
.msk{position:fixed;top:14px;right:14px;z-index:2147482000;width:322px;max-width:calc(100vw - 20px);color:#e8ecf4;font-size:11.5px;line-height:1.35;
  background:rgba(14,16,22,.82);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);
  border:1px solid rgba(255,255,255,.11);border-radius:14px;box-shadow:0 24px 70px -12px rgba(0,0,0,.8),0 0 0 1px rgba(0,0,0,.4);overflow:hidden;user-select:none}
.msk[hidden]{display:none}
.msk-head{display:flex;align-items:center;gap:8px;padding:9px 10px 9px 12px;cursor:grab;background:linear-gradient(180deg,rgba(255,255,255,.07),rgba(255,255,255,.015));border-bottom:1px solid rgba(255,255,255,.07)}
.msk-head:active{cursor:grabbing}
.msk-dot{width:8px;height:8px;border-radius:50%;background:linear-gradient(140deg,#ff7a18,#ffd166);box-shadow:0 0 10px rgba(255,140,40,.9);flex:0 0 auto}
.msk-title{font-weight:650;letter-spacing:.02em;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.msk-stat{font-variant-numeric:tabular-nums;font-size:10px;color:#8f9ab0;white-space:nowrap}
.msk-ico{width:22px;height:22px;flex:0 0 auto;display:grid;place-items:center;border:0;border-radius:7px;cursor:pointer;background:rgba(255,255,255,.07);color:#cfd6e4;font-size:12px;line-height:1;padding:0;transition:background .15s}
.msk-ico:hover{background:rgba(255,255,255,.16);color:#fff}
.msk-scroll{max-height:min(70vh,640px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.2) transparent}
.msk-fold{border-bottom:1px solid rgba(255,255,255,.055)}
.msk-fhead{display:flex;align-items:center;gap:7px;width:100%;padding:8px 11px;cursor:pointer;font-weight:600;font-size:10.5px;letter-spacing:.09em;text-transform:uppercase;color:#9aa5bb;background:none;border:0;text-align:left;transition:color .15s,background .15s}
.msk-fhead:hover{color:#fff;background:rgba(255,255,255,.035)}
.msk-caret{transition:transform .18s ease;font-size:9px;color:#6f7a90}
.msk-fold[data-open="1"] .msk-caret{transform:rotate(90deg)}
.msk-fbody{display:none;padding:2px 11px 10px}
.msk-fold[data-open="1"] .msk-fbody{display:block}
.msk-row{display:grid;grid-template-columns:104px 1fr;align-items:center;gap:8px;padding:4px 0;min-height:26px}
.msk-row.wide{grid-template-columns:1fr}
.msk-lab{color:#a8b1c4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11px}
.msk-ctrl{display:flex;align-items:center;gap:7px;min-width:0}
.msk-range{-webkit-appearance:none;appearance:none;flex:1;height:3px;min-width:0;border-radius:3px;background:rgba(255,255,255,.14);outline:0;cursor:pointer}
.msk-range::-webkit-slider-thumb{-webkit-appearance:none;width:12px;height:12px;border-radius:50%;background:#fff;cursor:grab;box-shadow:0 0 0 1px rgba(0,0,0,.35),0 2px 6px rgba(0,0,0,.5);transition:transform .12s}
.msk-range::-webkit-slider-thumb:active{transform:scale(1.25);background:#ffd166}
.msk-range::-moz-range-thumb{width:12px;height:12px;border:0;border-radius:50%;background:#fff;cursor:grab}
.msk-num{width:56px;flex:0 0 auto;padding:3px 5px;text-align:right;font-variant-numeric:tabular-nums;font-size:10.5px;color:#e8ecf4;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.09);border-radius:6px;outline:0}
.msk-num:focus,.msk-txt:focus,.msk-sel:focus,.msk-area:focus{border-color:rgba(255,209,102,.6);background:rgba(255,255,255,.1)}
.msk-sel,.msk-txt,.msk-area,.msk-file{width:100%;min-width:0;padding:4px 7px;font-size:11px;color:#e8ecf4;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.09);border-radius:7px;outline:0}
.msk-txt,.msk-area{user-select:text;-webkit-user-select:text}
.msk-area{resize:vertical;min-height:46px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;line-height:1.5}
.msk-sel option{background:#14161c;color:#e8ecf4}
.msk-file{cursor:pointer;color:#a8b1c4;font-size:10.5px}
.msk-file::file-selector-button{margin-right:8px;padding:3px 8px;font-size:10px;font-weight:600;color:#e8ecf4;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.12);border-radius:6px;cursor:pointer}
.msk-sw{position:relative;display:inline-flex;align-items:center;flex:0 0 auto;width:34px;height:18px;padding:0;border:0;border-radius:99px;background:rgba(255,255,255,.12);cursor:pointer;transition:background .18s}
.msk-sw::after{content:"";position:absolute;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:transform .18s}
.msk-sw[data-on="1"]{background:linear-gradient(90deg,#ff7a18,#ffd166)}
.msk-sw[data-on="1"]::after{transform:translateX(16px)}
.msk-btns{display:flex;flex-wrap:wrap;gap:6px;padding-top:6px}
.msk-btn{flex:1;padding:6px 8px;font-size:10.5px;font-weight:600;letter-spacing:.02em;color:#e8ecf4;cursor:pointer;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);border-radius:8px;transition:background .15s,transform .1s;white-space:nowrap}
.msk-btn:hover{background:rgba(255,255,255,.15)}
.msk-btn:active{transform:translateY(1px)}
.msk-btn:disabled{opacity:.4;cursor:not-allowed}
.msk-btn.hot{background:linear-gradient(135deg,rgba(255,122,24,.9),rgba(255,209,102,.85));color:#1a1206;border-color:transparent}
.msk-sub{color:#6f7a90;font-size:9.5px;padding:0 0 4px;line-height:1.45}
.msk-pad{width:100%;height:96px;border-radius:7px;border:1px solid rgba(255,255,255,.09);background:#0d0f14;display:block;cursor:crosshair;touch-action:none;margin:4px 0}
.msk-preview{width:100%;border-radius:7px;border:1px solid rgba(255,255,255,.09);display:block;margin-top:6px;
  background:linear-gradient(45deg,rgba(255,255,255,.04) 25%,transparent 25%) 0 0/12px 12px,linear-gradient(-45deg,rgba(255,255,255,.04) 25%,transparent 25%) 0 0/12px 12px,#0d0f14}
.msk-foot{display:flex;flex-wrap:wrap;gap:6px;padding:9px 10px;border-top:1px solid rgba(255,255,255,.07);background:rgba(0,0,0,.22)}
.msk-hint{width:100%;color:#6f7a90;font-size:9.5px;letter-spacing:.03em;text-align:center;padding-top:2px}
.msk-hint kbd{font-family:inherit;color:#a8b1c4;background:rgba(255,255,255,.08);border-radius:3px;padding:0 3px}
.msk-pill{position:fixed;top:14px;right:14px;z-index:2147482000;display:flex;align-items:center;gap:6px;padding:8px 12px;cursor:pointer;font:600 11px/1 ui-sans-serif,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.04em;color:#e8ecf4;
  background:rgba(14,16,22,.72);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1px solid rgba(255,255,255,.13);border-radius:99px;box-shadow:0 12px 34px -10px rgba(0,0,0,.8)}
.msk-pill[hidden]{display:none}
.msk-toast{position:fixed;z-index:2147482100;left:50%;bottom:26px;transform:translate(-50%,14px);padding:9px 15px;font:600 11.5px/1 ui-sans-serif,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0d0f14;background:#ffd166;border-radius:99px;box-shadow:0 14px 40px -10px rgba(0,0,0,.7);opacity:0;pointer-events:none;transition:opacity .2s,transform .2s}
.msk-toast[data-on="1"]{opacity:1;transform:translate(-50%,0)}
.msk-err{color:#ff9b7a;font-size:10px;padding:2px 0 4px}
@media (max-width:560px){.msk{width:calc(100vw - 16px);right:8px;top:8px}.msk-scroll{max-height:52vh}.msk-row{grid-template-columns:92px 1fr}}
`;

let cssInjected = false;
function injectCss() {
  if (cssInjected) return;
  cssInjected = true;
  const style = document.createElement("style");
  style.setAttribute("data-makashif-smoke-admin", "");
  style.textContent = CSS;
  document.head.appendChild(style);
}

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "style") Object.assign(node.style, value);
    else if (key.startsWith("on")) node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : String(child));
  }
  return node;
}

const round = (v, step) => {
  const decimals = (String(step).split(".")[1] || "").length;
  return Number(Number(v).toFixed(decimals));
};

const PRESETS = [
  ["Right", 0],
  ["Top", 90],
  ["Left", 180],
  ["Bottom", 270],
];

/**
 * @param {import('./index').SmokeController} smoke
 * @param {{ title?: string, open?: boolean, texturePath?: string }} [options]
 */
export function mountAdmin(smoke, options = {}) {
  injectCss();
  const { title = "Smoke", texturePath = "/smoke" } = options;
  const syncs = [];
  const cleanups = [];
  const sync = () => syncs.forEach((fn) => fn());
  const cfg = () => smoke.getConfig();

  // --- Toast -----------------------------------------------------------------
  const toast = h("div", { class: "msk-toast" });
  let toastTimer = 0;
  const notify = (message) => {
    toast.textContent = message;
    toast.dataset.on = "1";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.dataset.on = "0"), 1800);
  };

  // --- Controls --------------------------------------------------------------
  function slider(label, min, max, step, get, set) {
    const range = h("input", { class: "msk-range", type: "range", min, max, step });
    const number = h("input", { class: "msk-num", type: "number", min, max, step });
    const apply = (raw) => {
      const v = round(raw, step);
      if (!Number.isFinite(v)) return;
      set(v);
      range.value = v;
      number.value = v;
    };
    range.addEventListener("input", () => apply(range.value));
    number.addEventListener("change", () => apply(number.value));
    syncs.push(() => {
      const v = round(get(), step);
      range.value = v;
      if (document.activeElement !== number) number.value = v;
    });
    return h("div", { class: "msk-row" }, h("span", { class: "msk-lab" }, label), h("span", { class: "msk-ctrl" }, range, number));
  }

  function toggle(label, get, set) {
    const sw = h("button", { class: "msk-sw", type: "button", "aria-label": label });
    sw.addEventListener("click", () => {
      set(!get());
      sync();
    });
    syncs.push(() => {
      sw.dataset.on = get() ? "1" : "0";
      sw.setAttribute("aria-pressed", get() ? "true" : "false");
    });
    return h("div", { class: "msk-row" }, h("span", { class: "msk-lab" }, label), h("span", { class: "msk-ctrl" }, sw));
  }

  function folder(name, open, ...children) {
    const node = h("div", { class: "msk-fold", "data-open": open ? "1" : "0" });
    const head = h("button", { class: "msk-fhead", type: "button" }, h("span", { class: "msk-caret" }, "▶"), name);
    head.addEventListener("click", () => {
      node.dataset.open = node.dataset.open === "1" ? "0" : "1";
    });
    node.append(head, h("div", { class: "msk-fbody" }, ...children));
    return node;
  }

  const sub = (text) => h("div", { class: "msk-sub" }, text);

  // --- Direction -------------------------------------------------------------
  const presetButtons = PRESETS.map(([label, angle]) => {
    const button = h("button", { class: "msk-btn", type: "button" }, label);
    button.addEventListener("click", () => {
      smoke.setAngle(angle);
      sync();
    });
    syncs.push(() => button.classList.toggle("hot", cfg().angle === angle));
    return button;
  });

  const direction = folder(
    "Direction",
    true,
    slider("Angle", 0, 360, 1, () => cfg().angle, (v) => {
      smoke.setAngle(v);
      sync();
    }),
    h("div", { class: "msk-btns" }, presetButtons),
  );

  // --- Alpha fade --------------------------------------------------------------
  const pad = h("canvas", { class: "msk-pad" });
  let dragging = null;

  function fadeAxis() {
    const c = cfg();
    const r = ((c.angle + c.fade.offset) * Math.PI) / 180;
    return [Math.cos(r), Math.sin(r)];
  }

  function drawPad() {
    const width = (pad.width = Math.max(1, pad.clientWidth * 2));
    const height = (pad.height = Math.max(1, Math.round(width * 0.36)));
    const ctx = pad.getContext("2d");
    const { fade } = cfg();
    const [dx, dy] = fadeAxis();
    const px = (x, y) => [((x + 1) / 2) * width, ((1 - y) / 2) * height];

    ctx.fillStyle = "#0d0f14";
    ctx.fillRect(0, 0, width, height);
    const source = smoke.getSource();
    if (source) {
      ctx.globalAlpha = 0.45;
      const sh = (width / source.width) * source.height;
      ctx.drawImage(source, 0, (height - sh) / 2, width, sh);
      ctx.globalAlpha = 1;
    }

    ctx.strokeStyle = "rgba(255,255,255,.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(...px(-dx * 1.6, -dy * 1.6));
    ctx.lineTo(...px(dx * 1.6, dy * 1.6));
    ctx.stroke();

    const a = px(dx * fade.start, dy * fade.start);
    const b = px(dx * fade.end, dy * fade.end);
    const gradient = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
    gradient.addColorStop(0, "rgba(255,122,24,0)");
    gradient.addColorStop(1, "rgba(255,209,102,1)");
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();

    for (const [point, fill] of [
      [a, "#1a1206"],
      [b, "#ffd166"],
    ]) {
      ctx.beginPath();
      ctx.arc(point[0], point[1], 9, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    pad.style.opacity = fade.enabled ? "1" : "0.45";
  }
  syncs.push(drawPad);

  const project = (event) => {
    const rect = pad.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = 1 - ((event.clientY - rect.top) / rect.height) * 2;
    const [dx, dy] = fadeAxis();
    return round(x * dx + y * dy, 0.01);
  };
  pad.addEventListener("pointerdown", (event) => {
    const { fade } = cfg();
    const t = project(event);
    dragging = Math.abs(t - fade.start) <= Math.abs(t - fade.end) ? "start" : "end";
    pad.setPointerCapture(event.pointerId);
    smoke.setFade({ enabled: true, [dragging]: t });
    sync();
  });
  pad.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    smoke.setFade({ [dragging]: project(event) });
    sync();
  });
  pad.addEventListener("pointerup", () => (dragging = null));

  const fadeFolder = folder(
    "Alpha fade",
    true,
    sub("Dissolves the logo along the light axis at render time, so it turns with the direction. Drag the pointers."),
    toggle("Enabled", () => cfg().fade.enabled, (v) => smoke.setFade({ enabled: v })),
    pad,
    slider("Transparent at", -1.6, 1.6, 0.01, () => cfg().fade.start, (v) => {
      smoke.setFade({ start: v });
      drawPad();
    }),
    slider("Opaque at", -1.6, 1.6, 0.01, () => cfg().fade.end, (v) => {
      smoke.setFade({ end: v });
      drawPad();
    }),
    slider("Axis offset", -180, 180, 1, () => cfg().fade.offset, (v) => {
      smoke.setFade({ offset: v });
      drawPad();
    }),
  );

  // --- Logo ------------------------------------------------------------------
  const error = h("div", { class: "msk-err", hidden: true });
  const showError = (e) => {
    error.textContent = e ? String(e.message || e).replace("@makashif/smoke: ", "") : "";
    error.hidden = !e;
  };
  const run = (promise) =>
    promise.then(() => {
      showError(null);
      sync();
    }, showError);

  let mode = cfg().image ? "image" : cfg().texture ? "texture" : "text";
  let lastFile = null;

  const imageTab = h("button", { class: "msk-btn", type: "button" }, "Image");
  const textTab = h("button", { class: "msk-btn", type: "button" }, "Text");
  const imageGroup = h("div");
  const textGroup = h("div");
  const textureNote = sub("Using pre-encoded textures. Pick Image or Text to edit the logo here.");

  const setMode = (next) => {
    mode = next;
    imageTab.classList.toggle("hot", mode === "image");
    textTab.classList.toggle("hot", mode === "text");
    imageGroup.hidden = mode !== "image";
    textGroup.hidden = mode !== "text";
    textureNote.hidden = mode !== "texture";
  };
  imageTab.addEventListener("click", () => {
    setMode("image");
    if (lastFile) run(smoke.setImage(lastFile));
  });
  textTab.addEventListener("click", () => {
    setMode("text");
    run(smoke.setText(textInput.value || "SMOKE"));
  });

  // Image
  const file = h("input", { class: "msk-file", type: "file", accept: "image/*,.svg" });
  file.addEventListener("change", () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    lastFile = chosen;
    run(smoke.setImage(chosen));
  });
  const prepMode = h(
    "select",
    { class: "msk-sel" },
    h("option", { value: "auto" }, "Auto detect"),
    h("option", { value: "alpha" }, "Transparent PNG (alpha)"),
    h("option", { value: "dark" }, "Dark logo on light"),
    h("option", { value: "light" }, "Light logo on dark"),
  );
  prepMode.addEventListener("change", () => run(smoke.setPrep({ mode: prepMode.value })));
  syncs.push(() => (prepMode.value = cfg().prep.mode));
  imageGroup.append(
    sub("Any logo — transparent PNG, SVG, or a flat logo on a solid background. It is trimmed and centred for you."),
    h("div", { class: "msk-row wide" }, file),
    h("div", { class: "msk-row" }, h("span", { class: "msk-lab" }, "Detect as"), h("span", { class: "msk-ctrl" }, prepMode)),
  );

  // Text
  const textInput = h("textarea", { class: "msk-area", rows: 2, spellcheck: "false" });
  textInput.value = cfg().text || "SMOKE";
  const familyInput = h("input", { class: "msk-txt", type: "text", spellcheck: "false" });
  familyInput.value = cfg().font.family;
  let textTimer = 0;
  const queueText = () => {
    clearTimeout(textTimer);
    textTimer = setTimeout(
      () => run(smoke.setText(textInput.value || " ", { family: familyInput.value })),
      160,
    );
  };
  textInput.addEventListener("input", queueText);
  familyInput.addEventListener("change", queueText);
  textGroup.append(
    sub("No logo file yet? Type it. | breaks a line. Any installed or loaded web font works."),
    h("div", { class: "msk-row wide" }, textInput),
    h("div", { class: "msk-row" }, h("span", { class: "msk-lab" }, "Font family"), h("span", { class: "msk-ctrl" }, familyInput)),
    slider("Weight", 100, 900, 100, () => cfg().font.weight, (v) => run(smoke.setFont({ weight: v }))),
    slider("Letter spacing", -0.1, 0.5, 0.01, () => cfg().font.letterSpacing, (v) => run(smoke.setFont({ letterSpacing: v }))),
  );

  // Preview of the encoded texture actually on the GPU
  const preview = h("canvas", { class: "msk-preview" });
  const drawPreview = (logo) => {
    if (!logo.data) return;
    preview.width = logo.width;
    preview.height = logo.height;
    preview.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(logo.data), logo.width, logo.height), 0, 0);
  };
  cleanups.push(
    smoke.on("logo", (logo) => {
      drawPreview(logo);
      drawPad();
    }),
  );

  const logoFolder = folder(
    "Logo",
    true,
    h("div", { class: "msk-btns", style: { paddingTop: "0", paddingBottom: "6px" } }, imageTab, textTab),
    textureNote,
    imageGroup,
    textGroup,
    error,
    slider("Padding", 0.02, 0.4, 0.01, () => cfg().prep.padding, (v) => run(smoke.setPrep({ padding: v }))),
    slider("Opacity", 0, 1, 0.01, () => cfg().opacity, (v) => smoke.setOpacity(v)),
    slider("Detail", 0, 1, 0.05, () => cfg().detail, (v) => smoke.setDetail(v)),
    slider("Core", 0, 1, 0.05, () => cfg().core, (v) => smoke.setCore(v)),
  );

  // --- Encoding --------------------------------------------------------------
  let encodeFrame = 0;
  const queueEncode = (patch) => {
    cancelAnimationFrame(encodeFrame);
    encodeFrame = requestAnimationFrame(() => smoke.setEncode(patch));
  };
  const encodeFolder = folder(
    "Texture encoding",
    false,
    sub("How the logo stirs the smoke. Defaults match x.ai's own texture."),
    slider("Blur σ", 2, 60, 1, () => cfg().encode.blur, (v) => queueEncode({ blur: v })),
    slider("Flow", 0, 0.4, 0.01, () => cfg().encode.flow, (v) => queueEncode({ flow: v })),
    slider("Glow gain", 0.5, 3, 0.05, () => cfg().encode.gain, (v) => queueEncode({ gain: v })),
    preview,
  );

  // --- Export ----------------------------------------------------------------
  function snippet() {
    const c = cfg();
    const lines = [
      `createSmoke("#hero", {`,
      `  texture: {`,
      `    full: "${texturePath}/logo.png",`,
      `    half: "${texturePath}/logoHalf.png",`,
      `    quat: "${texturePath}/logoQuat.png",`,
      `  },`,
    ];
    if (c.angle) lines.push(`  angle: ${c.angle},`);
    if (c.opacity !== 1) lines.push(`  opacity: ${c.opacity},`);
    if (c.fade.enabled) {
      lines.push(`  fade: { enabled: true, offset: ${c.fade.offset}, start: ${c.fade.start}, end: ${c.fade.end} },`);
    }
    lines.push(`});`);
    return lines.join("\n");
  }

  const copyButton = h("button", { class: "msk-btn", type: "button" }, "⧉ Copy config");
  copyButton.addEventListener("click", async () => {
    const text = snippet();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = h("textarea", { style: { position: "fixed", opacity: "0" } });
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    notify("Config copied");
  });

  const texturesButton = h("button", { class: "msk-btn hot", type: "button" }, "↓ 3 textures");
  texturesButton.addEventListener("click", async () => {
    const variants = smoke.encodeVariants();
    if (!variants.length) return;
    for (const variant of variants) downloadBlob(await encodePNG(variant), variant.name);
    notify(`Saved logo.png · logoHalf.png · logoQuat.png → ${texturePath}/`);
  });

  const sourceButton = h("button", { class: "msk-btn", type: "button" }, "↓ Source");
  sourceButton.addEventListener("click", async () => {
    const source = smoke.getSource();
    if (!source) return;
    downloadBlob(await encodePNG(canvasToRaw(source)), "logo-source.png");
    notify("Saved the white-on-transparent source");
  });

  syncs.push(() => {
    const hasSource = Boolean(smoke.getSource());
    texturesButton.disabled = !hasSource;
    sourceButton.disabled = !hasSource;
  });

  const resetButton = h("button", { class: "msk-btn", type: "button" }, "↺ Reset");
  resetButton.addEventListener("click", () => {
    smoke.setAngle(0);
    smoke.setOpacity(1);
    smoke.setFade(DEFAULT_FADE);
    smoke.setEncode(DEFAULT_ENCODE);
    run(smoke.setPrep(DEFAULT_PREP));
    notify("Reset");
  });

  // --- Shell -----------------------------------------------------------------
  const stat = h("span", { class: "msk-stat" }, "— fps");
  cleanups.push(
    smoke.on("stats", ({ fps, scale }) => {
      stat.textContent = `${fps} fps · ${Math.round(scale * 100)}%`;
    }),
  );

  const closeButton = h("button", { class: "msk-ico", type: "button", "aria-label": "Hide panel" }, "✕");
  const head = h("div", { class: "msk-head" }, h("span", { class: "msk-dot" }), h("span", { class: "msk-title" }, title), stat, closeButton);

  const panel = h(
    "div",
    { class: "msk", role: "dialog", "aria-label": `${title} admin` },
    head,
    h("div", { class: "msk-scroll" }, direction, fadeFolder, logoFolder, encodeFolder),
    h(
      "div",
      { class: "msk-foot" },
      copyButton,
      texturesButton,
      sourceButton,
      resetButton,
      h("div", { class: "msk-hint" }, h("kbd", {}, "G"), " panel · drag the header to move"),
    ),
  );
  const pill = h("button", { class: "msk-pill", type: "button", hidden: true }, h("span", { class: "msk-dot" }), title);

  const show = () => {
    panel.hidden = false;
    pill.hidden = true;
    sync();
  };
  const hide = () => {
    panel.hidden = true;
    pill.hidden = false;
  };
  closeButton.addEventListener("click", hide);
  pill.addEventListener("click", show);

  // Drag by the header
  head.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button")) return;
    const rect = panel.getBoundingClientRect();
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;
    head.setPointerCapture(event.pointerId);
    const move = (e) => {
      panel.style.left = `${Math.max(0, Math.min(innerWidth - rect.width, e.clientX - offsetX))}px`;
      panel.style.top = `${Math.max(0, Math.min(innerHeight - 40, e.clientY - offsetY))}px`;
      panel.style.right = "auto";
    };
    const up = () => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", up);
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", up);
  });

  const onKey = (event) => {
    const target = event.target;
    if (target && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
    if (event.key.toLowerCase() === "g" && !event.metaKey && !event.ctrlKey) {
      if (panel.hidden) show();
      else hide();
    }
  };
  window.addEventListener("keydown", onKey);

  document.body.append(panel, pill, toast);
  setMode(mode);
  if (options.open === false) hide();
  sync();
  requestAnimationFrame(sync); // pad needs layout before its first draw

  return {
    show,
    hide,
    toggle: () => (panel.hidden ? show() : hide()),
    element: panel,
    destroy() {
      window.removeEventListener("keydown", onKey);
      cleanups.forEach((fn) => fn());
      clearTimeout(toastTimer);
      panel.remove();
      pill.remove();
      toast.remove();
    },
  };
}
