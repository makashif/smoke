/**
 * Shared by <makashif-smoke> (attributes) and auto-init (data-* attributes):
 * read a flat string map into createSmoke options.
 */
export function optionsFromAttributes(get) {
  const has = (name) => get(name) != null;
  const number = (name) => {
    const v = get(name);
    if (v == null || v === "") return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };
  const flag = (name) => {
    const v = get(name);
    return v == null ? undefined : v !== "false" && v !== "0";
  };

  const options = {};
  const texture = get("texture");
  if (texture) {
    const half = get("texture-half");
    const quat = get("texture-quat");
    options.texture = half || quat ? { full: texture, half, quat } : texture;
  }
  if (get("image")) options.image = get("image");
  if (has("text")) options.text = get("text");

  const font = {};
  if (get("font-family")) font.family = get("font-family");
  if (number("font-weight") != null) font.weight = number("font-weight");
  if (number("letter-spacing") != null) font.letterSpacing = number("letter-spacing");
  if (Object.keys(font).length) options.font = font;

  const prep = {};
  if (get("mode")) prep.mode = get("mode");
  if (number("padding") != null) prep.padding = number("padding");
  if (Object.keys(prep).length) options.prep = prep;

  if (number("angle") != null) options.angle = number("angle");
  if (number("opacity") != null) options.opacity = number("opacity");
  if (number("detail") != null) options.detail = number("detail");
  if (number("core") != null) options.core = number("core");

  const fade = {};
  if (has("fade")) fade.enabled = flag("fade");
  if (number("fade-offset") != null) fade.offset = number("fade-offset");
  if (number("fade-start") != null) fade.start = number("fade-start");
  if (number("fade-end") != null) fade.end = number("fade-end");
  if (get("fade-space")) fade.space = get("fade-space");
  if (Object.keys(fade).length) options.fade = fade;

  if (has("interactive")) options.interactive = flag("interactive");
  if (get("color")) options.color = get("color");
  if (has("transparent")) options.transparent = flag("transparent");
  if (get("anchor")) options.anchor = get("anchor");
  if (number("dpr") != null) options.dpr = number("dpr");
  if (has("admin")) {
    const v = get("admin");
    options.admin = v === "query" ? "query" : flag("admin");
  }
  return options;
}
