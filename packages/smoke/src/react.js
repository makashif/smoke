"use client";
import { createElement, useEffect, useRef } from "react";
import { createSmoke } from "./engine.js";

/**
 * <Smoke /> — fills its box. Give it (or its parent) a height.
 * Every option is live: change `angle`, `fade`, `text`… and the effect follows
 * without remounting.
 */
export function Smoke({
  texture,
  image,
  text,
  font,
  prep,
  encode,
  angle = 0,
  opacity = 1,
  detail = 1,
  core = 0,
  fade,
  interactive = true,
  dpr,
  color,
  transparent,
  anchor,
  admin,
  onStats,
  onError,
  onReady,
  onShow,
  className,
  style,
  children,
  ...rest
}) {
  const host = useRef(null);
  const smoke = useRef(null);
  // Latest callbacks without re-creating the effect
  const latest = useRef({ onStats, onError, onShow });
  useEffect(() => {
    latest.current = { onStats, onError, onShow };
  });

  useEffect(() => {
    const instance = createSmoke(host.current, {
      texture,
      image,
      text,
      font,
      prep,
      encode,
      angle,
      opacity,
      detail,
      core,
      fade,
      interactive,
      dpr,
      color,
      // Canvas alpha is fixed when the WebGL context is created: change `key` to switch it
      transparent,
      anchor,
      admin,
      onStats: (s) => latest.current.onStats?.(s),
      onError: (e) => latest.current.onError?.(e),
      onShow: (s) => latest.current.onShow?.(s),
    });
    smoke.current = instance;
    onReady?.(instance);
    return () => {
      instance.destroy();
      smoke.current = null;
    };
    // Mount once; everything below updates in place
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => smoke.current?.setAngle(angle), [angle]);
  useEffect(() => smoke.current?.setOpacity(opacity), [opacity]);
  useEffect(() => smoke.current?.setDetail(detail), [detail]);
  useEffect(() => smoke.current?.setCore(core), [core]);
  const fadeKey = JSON.stringify(fade ?? null);
  useEffect(() => {
    if (fade !== undefined) smoke.current?.setFade(fade);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fadeKey]);
  const encodeKey = JSON.stringify(encode ?? null);
  useEffect(() => {
    if (encode) smoke.current?.setEncode(encode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encodeKey]);

  // Source changes: skip the mount run, createSmoke already has them
  const sourceKey = JSON.stringify([texture, typeof image === "string" ? image : null, text, font, prep]);
  const mountedSource = useRef(sourceKey);
  useEffect(() => {
    const s = smoke.current;
    if (!s || mountedSource.current === sourceKey) return;
    mountedSource.current = sourceKey;
    if (texture) s.setTexture(texture);
    else if (image) s.setImage(image, prep);
    else s.setText(text ?? "SMOKE", font);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey]);

  useEffect(() => smoke.current?.setInteractive?.(interactive), [interactive]);
  useEffect(() => {
    if (dpr !== undefined) smoke.current?.setDpr(dpr);
  }, [dpr]);
  const colorKey = JSON.stringify(color ?? null);
  useEffect(() => {
    smoke.current?.setColor(color ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorKey]);
  useEffect(() => {
    smoke.current?.setAnchor(anchor ?? null);
  }, [anchor]);

  return createElement(
    "div",
    {
      ref: host,
      className,
      style: { position: "relative", width: "100%", height: "100%", ...style },
      ...rest,
    },
    children,
  );
}

export default Smoke;
