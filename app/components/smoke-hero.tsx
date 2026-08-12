"use client";

import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import {
  DISPLAY_FRAGMENT_SHADER,
  FALLBACK_FRAGMENT_SHADER,
  FALLBACK_VERTEX_SHADER,
  TRAIL_FRAGMENT_SHADER,
  VERTEX_SHADER,
} from "./smoke-shaders";

type GL = WebGL2RenderingContext | WebGLRenderingContext;

type SmokeStats = { fps: number; scale: number };

/**
 * Alpha dissolve applied at render time rather than baked into the texture.
 * `offset` is measured *relative to the smoke direction*, which is what makes
 * the fade follow the light when the angle changes.
 */
export type SmokeFade = {
  enabled: boolean;
  /** Degrees relative to the smoke angle. 0 = fade runs along the light axis */
  offset: number;
  /** Pointers along that axis, in signed screen uv (-1 .. 1) */
  start: number;
  end: number;
};

export const DEFAULT_FADE: SmokeFade = {
  enabled: true,
  offset: 40,
  start: -0.8,
  end: 0.6,
};

function useSmokeShader(
  angle: number,
  logoOverride?: string,
  logoOpacity: number = 1.0,
  fade: SmokeFade = DEFAULT_FADE,
  onStats?: (stats: SmokeStats) => void,
) {
  preload("/noise.png", { as: "image" });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logoRef = useRef<SVGSVGElement>(null);
  const [initialized, setInitialized] = useState(false);

  // Read by the render loop, written by the prop and by the admin panel
  const angleRef = useRef(angle);
  useEffect(() => {
    angleRef.current = angle;
  }, [angle]);

  // An explicit texture (from the admin encoder) replaces the responsive set
  const logoOverrideRef = useRef(logoOverride);
  const logoOpacityRef = useRef(logoOpacity);
  const logoDirtyRef = useRef(false);
  useEffect(() => {
    logoOverrideRef.current = logoOverride;
    logoOpacityRef.current = logoOpacity;
    logoDirtyRef.current = true;
  }, [logoOverride, logoOpacity]);

  const fadeRef = useRef(fade);
  useEffect(() => {
    fadeRef.current = fade;
  }, [fade]);

  const statsRef = useRef(onStats);
  useEffect(() => {
    statsRef.current = onStats;
  }, [onStats]);

  useEffect(() => {
    let logoSrc: string;
    let logoTexture: WebGLTexture | null = null;
    let disposed = false;

    if (initialized) return;

    const canvas = canvasRef.current;
    const logoSvg = logoRef.current;
    if (!canvas || !logoSvg || !canvas.parentElement) return;

    // Fall back to the viewport if the parent has not been laid out yet;
    // the resize handler corrects it on the next layout.
    canvas.width = canvas.parentElement.clientWidth || window.innerWidth;
    canvas.height = canvas.parentElement.clientHeight || window.innerHeight;

    // Perf counters
    let fps = 0;
    let frames = 0;
    let lastTime = 0;
    let deltaTime = 0;
    let fpsTime = 0;
    let scaleTime = 0;
    // Dynamic resolution scale
    let resolutionScale = 1;

    const gl = (canvas.getContext("webgl2") ||
      canvas.getContext("webgl")) as GL | null;

    if (!gl) {
      const message = document.createElement("div");
      Object.assign(message.style, {
        position: "absolute",
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        color: "white",
        fontFamily: "Arial, sans-serif",
        fontSize: "18px",
        textAlign: "center",
      });
      message.innerHTML =
        "WebGL is not supported by your browser.<br>Please try a different browser or device.";
      document.body.appendChild(message);
      document.body.style.backgroundColor = "#121212";
      return;
    }

    const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const buffers: WebGLBuffer[] = [];
    const textures: WebGLTexture[] = [];
    const framebuffers: WebGLFramebuffer[] = [];
    const programs: WebGLProgram[] = [];

    function compileShader(type: number, source: string) {
      const shader = gl!.createShader(type)!;
      gl!.shaderSource(shader, source);
      gl!.compileShader(shader);
      if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
        console.error("Shader compile error:", gl!.getShaderInfoLog(shader));
        gl!.deleteShader(shader);
        return null;
      }
      return shader;
    }

    function createProgram(vertexSource: string, fragmentSource: string) {
      const vertexShader = compileShader(gl!.VERTEX_SHADER, vertexSource);
      const fragmentShader = compileShader(gl!.FRAGMENT_SHADER, fragmentSource);
      if (!vertexShader || !fragmentShader) return null;

      const program = gl!.createProgram()!;
      gl!.attachShader(program, vertexShader);
      gl!.attachShader(program, fragmentShader);
      gl!.linkProgram(program);
      if (!gl!.getProgramParameter(program, gl!.LINK_STATUS)) {
        console.error("Program link error:", gl!.getProgramInfoLog(program));
        return null;
      }
      programs.push(program);
      return program;
    }

    function createFramebuffer(texture: WebGLTexture) {
      const framebuffer = gl!.createFramebuffer()!;
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, framebuffer);
      gl!.framebufferTexture2D(
        gl!.FRAMEBUFFER,
        gl!.COLOR_ATTACHMENT0,
        gl!.TEXTURE_2D,
        texture,
        0,
      );
      const status = gl!.checkFramebufferStatus(gl!.FRAMEBUFFER);
      if (status !== gl!.FRAMEBUFFER_COMPLETE) {
        console.error("Framebuffer not complete. Status:", status);
      }
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
      framebuffers.push(framebuffer);
      return framebuffer;
    }

    function createTargetTexture() {
      if (!canvas) return;
      const texture = gl!.createTexture()!;
      gl!.bindTexture(gl!.TEXTURE_2D, texture);
      gl!.texImage2D(
        gl!.TEXTURE_2D,
        0,
        gl!.RGBA,
        // Never zero: a zero-sized attachment makes the framebuffer incomplete.
        // The real size lands on the first updateUniforms / resize.
        Math.max(1, Math.floor(canvas.width * resolutionScale)),
        Math.max(1, Math.floor(canvas.height * resolutionScale)),
        0,
        gl!.RGBA,
        gl!.UNSIGNED_BYTE,
        null,
      );
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
      textures.push(texture);
      return texture;
    }

    function bindQuad(program: WebGLProgram, buffer: WebGLBuffer) {
      gl!.useProgram(program);
      const location = gl!.getAttribLocation(program, "aPosition");
      gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
      gl!.enableVertexAttribArray(location);
      gl!.vertexAttribPointer(location, 2, gl!.FLOAT, false, 0, 0);
    }

    let displayProgram = createProgram(VERTEX_SHADER, DISPLAY_FRAGMENT_SHADER);
    let trailProgram = createProgram(VERTEX_SHADER, TRAIL_FRAGMENT_SHADER);

    if (!displayProgram || !trailProgram) {
      console.warn("Using fallback shaders due to compilation errors");
      displayProgram =
        displayProgram ||
        createProgram(FALLBACK_VERTEX_SHADER, FALLBACK_FRAGMENT_SHADER);
      trailProgram =
        trailProgram ||
        createProgram(FALLBACK_VERTEX_SHADER, FALLBACK_FRAGMENT_SHADER);
    }

    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    const quadBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    buffers.push(quadBuffer);

    bindQuad(displayProgram!, quadBuffer);
    bindQuad(trailProgram!, quadBuffer);

    const displayUniforms = {
      time: gl.getUniformLocation(displayProgram!, "uTime"),
      resolution: gl.getUniformLocation(displayProgram!, "uResolution"),
      logoScale: gl.getUniformLocation(displayProgram!, "uLogoScale"),
      offset: gl.getUniformLocation(displayProgram!, "uOffset"),
      angle: gl.getUniformLocation(displayProgram!, "uAngle"),
      fadeDir: gl.getUniformLocation(displayProgram!, "uFadeDir"),
      fadeRange: gl.getUniformLocation(displayProgram!, "uFadeRange"),
      fadeMix: gl.getUniformLocation(displayProgram!, "uFadeMix"),
      noiseTexture: gl.getUniformLocation(displayProgram!, "uNoiseTexture"),
      logoTexture: gl.getUniformLocation(displayProgram!, "uLogoTexture"),
      trailTexture: gl.getUniformLocation(displayProgram!, "uTrailTexture"),
      logoRatio: gl.getUniformLocation(displayProgram!, "uLogoRatio"),
      logoOpacity: gl.getUniformLocation(displayProgram!, "uLogoOpacity"),
    };

    const trailUniforms = {
      time: gl.getUniformLocation(trailProgram!, "uTime"),
      deltaTime: gl.getUniformLocation(trailProgram!, "uDeltaTime"),
      resolution: gl.getUniformLocation(trailProgram!, "uResolution"),
      logoScale: gl.getUniformLocation(trailProgram!, "uLogoScale"),
      angle: gl.getUniformLocation(trailProgram!, "uAngle"),
      mouse: gl.getUniformLocation(trailProgram!, "uMouse"),
      mouseVelocity: gl.getUniformLocation(trailProgram!, "uMouseVelocity"),
      noiseTexture: gl.getUniformLocation(trailProgram!, "uNoiseTexture"),
      logoTexture: gl.getUniformLocation(trailProgram!, "uLogoTexture"),
      previousFrame: gl.getUniformLocation(trailProgram!, "uPreviousFrame"),
      logoRatio: gl.getUniformLocation(trailProgram!, "uLogoRatio"),
      logoOpacity: gl.getUniformLocation(trailProgram!, "uLogoOpacity"),
    };

    // Ping-pong targets
    const trailTextures = [createTargetTexture()!, createTargetTexture()!];
    const trailFramebuffers = [
      createFramebuffer(trailTextures[0]),
      createFramebuffer(trailTextures[1]),
    ];
    let currentTarget = 0;
    // Size the trail targets are currently allocated at
    let targetWidth = Math.max(1, Math.floor(canvas.width * resolutionScale));
    let targetHeight = Math.max(1, Math.floor(canvas.height * resolutionScale));

    // The trail buffer's neutral state is (0.5, 0.5, 0, 0), not black: rg carry a
    // signed direction. Zeroed targets read as full negative deflection and the
    // shader has to decay back out of it, so clear them explicitly.
    function clearTrailTargets() {
      for (let i = 0; i < 2; i++) {
        gl!.bindFramebuffer(gl!.FRAMEBUFFER, trailFramebuffers[i]);
        gl!.clearColor(0.5, 0.5, 0, 0);
        gl!.clear(gl!.COLOR_BUFFER_BIT);
      }
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    }

    clearTrailTargets();

    function loadTexture(url: string, repeat = false) {
      return new Promise<{ texture: WebGLTexture, ratio: number }>((resolve, reject) => {
        const image = new Image();
        const texture = gl!.createTexture()!;
        textures.push(texture);

        // Placeholder while loading
        gl!.bindTexture(gl!.TEXTURE_2D, texture);
        gl!.texImage2D(
          gl!.TEXTURE_2D,
          0,
          gl!.RGBA,
          1,
          1,
          0,
          gl!.RGBA,
          gl!.UNSIGNED_BYTE,
          new Uint8Array([128, 128, 128, 255]),
        );

        image.onload = () => {
          if (disposed) return;
          let width = image.width;
          let height = image.height;
          const ratio = width / height;

          if (width > maxTextureSize || height > maxTextureSize) {
            const factor = Math.min(
              maxTextureSize / width,
              maxTextureSize / height,
            );
            width = Math.floor(width * factor);
            height = Math.floor(height * factor);

            const scratch = document.createElement("canvas");
            scratch.width = width;
            scratch.height = height;
            scratch.getContext("2d")!.drawImage(image, 0, 0, width, height);

            gl!.bindTexture(gl!.TEXTURE_2D, texture);
            gl!.texImage2D(
              gl!.TEXTURE_2D,
              0,
              gl!.RGBA,
              gl!.RGBA,
              gl!.UNSIGNED_BYTE,
              scratch,
            );
          } else {
            gl!.bindTexture(gl!.TEXTURE_2D, texture);
            gl!.texImage2D(
              gl!.TEXTURE_2D,
              0,
              gl!.RGBA,
              gl!.RGBA,
              gl!.UNSIGNED_BYTE,
              image,
            );
          }

          gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
          gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
          gl!.texParameteri(
            gl!.TEXTURE_2D,
            gl!.TEXTURE_WRAP_S,
            repeat ? gl!.REPEAT : gl!.CLAMP_TO_EDGE,
          );
          gl!.texParameteri(
            gl!.TEXTURE_2D,
            gl!.TEXTURE_WRAP_T,
            repeat ? gl!.REPEAT : gl!.CLAMP_TO_EDGE,
          );
          resolve({ texture, ratio });
        };

        image.onerror = () => reject(url);
        image.src = url;
      });
    }

    // Pick the logo resolution that matches the canvas size
    const getLogoSrc = () => {
      if (logoOverrideRef.current) return logoOverrideRef.current;
      const target = canvasRef.current;
      if (!target) return "";
      if (target.width >= 900) return "/logo.png";
      if (target.width >= 450) return "/logoHalf.png";
      return "/logoQuat.png";
    };

    let currentLogoImageRatio = 1200 / 576;

    function updateUniforms() {
      if (!canvas || !logoSvg || disposed) return;

      // Logo scale derived from the measured logo box vs its viewBox
      const logoScale =
        0.5 *
        (logoSvg.clientWidth /
          logoSvg.viewBox.baseVal.width /
          (logoSvg.clientHeight / logoSvg.viewBox.baseVal.height));

      // The logo's aspect is a property of the image, never of the viewport.
      // Measuring the placeholder SVG here returned 2x the viewport aspect,
      // which squashed the logo on any screen that was not ~2:1.
      const logoRatio = currentLogoImageRatio;

      // Horizontal offset when the logo sits close to the right edge
      const offsetX =
        -0.3 *
        (1 -
          Math.min(
            (canvas.getBoundingClientRect().right -
              logoSvg.getBoundingClientRect().right) /
            263,
            1,
          ));

      gl!.useProgram(displayProgram!);
      gl!.uniform2f(displayUniforms.resolution, canvas.width, canvas.height);
      gl!.uniform1f(displayUniforms.logoScale, logoScale);
      gl!.uniform1f(displayUniforms.logoRatio, logoRatio);
      gl!.uniform1f(displayUniforms.logoOpacity, logoOpacityRef.current);
      gl!.uniform2f(displayUniforms.offset, offsetX, 0);

      gl!.useProgram(trailProgram!);
      gl!.uniform2f(trailUniforms.resolution, canvas.width, canvas.height);
      gl!.uniform1f(trailUniforms.logoScale, logoScale);
      gl!.uniform1f(trailUniforms.logoRatio, logoRatio);
      gl!.uniform1f(trailUniforms.logoOpacity, logoOpacityRef.current);

      gl!.viewport(0, 0, canvas.width, canvas.height);

      // Resize the ping-pong targets, but only when the size actually changed —
      // re-allocating discards the accumulated trail.
      const width = Math.max(1, Math.floor(canvas.width * resolutionScale));
      const height = Math.max(1, Math.floor(canvas.height * resolutionScale));
      if (width !== targetWidth || height !== targetHeight) {
        targetWidth = width;
        targetHeight = height;
        for (let i = 0; i < 2; i++) {
          gl!.bindTexture(gl!.TEXTURE_2D, trailTextures[i]);
          gl!.texImage2D(
            gl!.TEXTURE_2D,
            0,
            gl!.RGBA,
            width,
            height,
            0,
            gl!.RGBA,
            gl!.UNSIGNED_BYTE,
            null,
          );
        }
        clearTrailTargets();
      }

      // Swap in a different logo resolution if needed
      const nextSrc = getLogoSrc();
      if (logoSrc !== nextSrc) {
        logoSrc = nextSrc;
        loadTexture(logoSrc).then((res) => {
          logoTexture = res.texture;
          currentLogoImageRatio = res.ratio;
          if (!disposed && gl) {
            gl.useProgram(displayProgram!);
            gl.uniform1f(displayUniforms.logoRatio, res.ratio);
            gl.uniform1f(displayUniforms.logoOpacity, logoOpacityRef.current);
            gl.useProgram(trailProgram!);
            gl.uniform1f(trailUniforms.logoRatio, res.ratio);
            gl.uniform1f(trailUniforms.logoOpacity, logoOpacityRef.current);
          }
        });
      }
    }

    let mouse = [0.5, 0.5];
    const smoothedMouse = [0.5, 0.5];

    const toCanvasUv = (clientX: number, clientY: number) => {
      if (!canvas) return [0, 0];
      const rect = canvas.getBoundingClientRect();
      return [
        (clientX - rect.left) / canvas.clientWidth,
        1 - (clientY - rect.top) / canvas.clientHeight,
      ];
    };

    const handleMouseMove = (event: MouseEvent) => {
      mouse = toCanvasUv(event.clientX, event.clientY);
    };

    let frameId = 0;

    logoSrc = getLogoSrc();
    Promise.all([loadTexture("/noise.png", true), loadTexture(logoSrc)]).then(
      ([noiseRes, initialLogoRes]) => {
        if (disposed) return;
        const noiseTexture = noiseRes.texture;
        logoTexture = initialLogoRes.texture;
        currentLogoImageRatio = initialLogoRes.ratio;
        updateUniforms();

        const render = (time: number) => {
          if (disposed) return;

          // A backgrounded tab, a throttled frame or the very first frame leaves a
          // gap that is not a real frame time. Counting it would measure the pause
          // as ~0 fps and needlessly drop the resolution, so restart the sample.
          // The threshold sits well below any real frame rate so that a genuinely
          // slow device is still measured and still gets scaled down.
          const resumed = lastTime === 0 || time - lastTime > 500;
          deltaTime =
            lastTime > 0 ? Math.min((time - lastTime) * 0.001, 0.05) : 0.0167;
          lastTime = time;

          if (resumed) {
            frames = 0;
            fpsTime = time;
            scaleTime = time;
          }
          frames++;

          // Adaptive resolution scaling
          if (time - fpsTime >= 1000) {
            fps = Math.round((1000 * frames) / (time - fpsTime));
            fpsTime = time;
            frames = 0;
            statsRef.current?.({ fps, scale: resolutionScale });

            if (time - scaleTime >= 2000) {
              if (fps < 30 && resolutionScale > 0.5) {
                resolutionScale = Math.max(0.5, resolutionScale - 0.1);
                updateUniforms();
              } else if (fps > 55 && resolutionScale < 1) {
                resolutionScale = Math.min(1, resolutionScale + 0.1);
                updateUniforms();
              }
              scaleTime = time;
            }
          }

          const deltaX = mouse[0] - smoothedMouse[0];
          const deltaY = mouse[1] - smoothedMouse[1];
          // A pointer re-entering the window after a tab or app switch jumps
          // across the canvas in a single frame. That is not a swipe, so follow it
          // without painting the streak such a velocity would imply.
          const teleported = Math.abs(deltaX) > 0.35 || Math.abs(deltaY) > 0.35;
          const velocity = teleported ? [0, 0] : [deltaX, deltaY];
          smoothedMouse[0] += deltaX;
          smoothedMouse[1] += deltaY;

          if (logoDirtyRef.current) {
            logoDirtyRef.current = false;
            updateUniforms();
          }

          const nextTarget = (currentTarget + 1) % 2;
          const angleRad = (angleRef.current * Math.PI) / 180;

          // Trail pass (into the off-screen target, which is `resolutionScale` of
          // the canvas size — the viewport has to match or the trail renders
          // clipped and misaligned with the cursor)
          gl!.bindFramebuffer(gl!.FRAMEBUFFER, trailFramebuffers[nextTarget]);
          gl!.viewport(0, 0, targetWidth, targetHeight);
          gl!.useProgram(trailProgram!);
          gl!.uniform1f(trailUniforms.time, 0.001 * time);
          gl!.uniform1f(trailUniforms.deltaTime, deltaTime);
          gl!.uniform1f(trailUniforms.angle, angleRad);
          gl!.uniform2f(trailUniforms.mouse, mouse[0], mouse[1]);
          gl!.uniform2f(
            trailUniforms.mouseVelocity,
            velocity[0],
            velocity[1],
          );
          gl!.activeTexture(gl!.TEXTURE0);
          gl!.bindTexture(gl!.TEXTURE_2D, noiseTexture);
          gl!.uniform1i(trailUniforms.noiseTexture, 0);
          gl!.activeTexture(gl!.TEXTURE1);
          gl!.bindTexture(gl!.TEXTURE_2D, trailTextures[currentTarget]);
          gl!.uniform1i(trailUniforms.previousFrame, 1);
          gl!.activeTexture(gl!.TEXTURE2);
          gl!.bindTexture(gl!.TEXTURE_2D, logoTexture);
          gl!.uniform1i(trailUniforms.logoTexture, 2);
          gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);

          // Display pass (always full canvas resolution)
          gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
          gl!.viewport(0, 0, canvas.width, canvas.height);
          gl!.useProgram(displayProgram!);
          gl!.uniform1f(displayUniforms.time, 0.001 * time);
          gl!.uniform1f(displayUniforms.angle, angleRad);

          // The fade axis is stored relative to the light, so rotating the smoke
          // carries the dissolve around with it.
          const fadeNow = fadeRef.current;
          const fadeRad = angleRad + (fadeNow.offset * Math.PI) / 180;
          gl!.uniform2f(
            displayUniforms.fadeDir,
            Math.cos(fadeRad),
            Math.sin(fadeRad),
          );
          gl!.uniform2f(
            displayUniforms.fadeRange,
            fadeNow.start,
            fadeNow.end,
          );
          gl!.uniform1f(displayUniforms.fadeMix, fadeNow.enabled ? 1 : 0);
          gl!.activeTexture(gl!.TEXTURE0);
          gl!.bindTexture(gl!.TEXTURE_2D, noiseTexture);
          gl!.uniform1i(displayUniforms.noiseTexture, 0);
          gl!.activeTexture(gl!.TEXTURE1);
          gl!.bindTexture(gl!.TEXTURE_2D, logoTexture);
          gl!.uniform1i(displayUniforms.logoTexture, 1);
          gl!.activeTexture(gl!.TEXTURE2);
          gl!.bindTexture(gl!.TEXTURE_2D, trailTextures[nextTarget]);
          gl!.uniform1i(displayUniforms.trailTexture, 2);
          gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);

          currentTarget = nextTarget;
          frameId = requestAnimationFrame(render);
        };

        render(0);
      },
    );

    const handleResize = () => {
      if (disposed) return;
      if (canvas.parentElement) {
        canvas.width = canvas.parentElement.clientWidth;
        canvas.height = canvas.parentElement.clientHeight;
      }
      updateUniforms();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        frames = 0;
        fpsTime = 0;
      } else {
        lastTime = 0;
        fpsTime = performance.now();
        scaleTime = performance.now();
      }
    };

    const dispose = () => {
      buffers.forEach((buffer) => gl.deleteBuffer(buffer));
      textures.forEach((texture) => gl.deleteTexture(texture));
      framebuffers.forEach((framebuffer) => gl.deleteFramebuffer(framebuffer));
      programs.forEach((program) => gl.deleteProgram(program));
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("beforeunload", dispose);

    setInitialized(true);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("beforeunload", dispose);
      dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasRef]);

  return [canvasRef, logoRef] as const;
}

/**
 * `angle` swings the light source around the logo, in degrees:
 * 0 = right (the original), 90 = top, 180 = left, 270 = bottom.
 * Tune it on /admin, then set it here.
 *
 * `logoSrc` overrides the responsive /logo.png set with a single texture —
 * used by /admin to preview a freshly encoded logo before you save it.
 */
export default function SmokeHero({
  angle = 0,
  logoSrc,
  logoOpacity = 1.0,
  fade = DEFAULT_FADE,
  onStats,
}: {
  angle?: number;
  logoSrc?: string;
  logoOpacity?: number;
  fade?: SmokeFade;
  onStats?: (stats: SmokeStats) => void;
}) {
  const [canvasRef, logoRef] = useSmokeShader(
    angle,
    logoSrc,
    logoOpacity,
    fade,
    onStats,
  );

  return (
    <>
      {/* Measuring element: matches the logo's 1200x576 viewBox so the shader
          can derive uLogoScale, and doubles as the pre-load placeholder. */}
      <div className="absolute bottom-0 left-0 right-0 top-0 flex items-center justify-center">
        <svg
          ref={logoRef}
          viewBox="0 0 1200 576"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="smoke-hero-logo h-1/2"
        />
      </div>
      <canvas
        ref={canvasRef}
        className="smoke-hero-canvas absolute bottom-0 left-0 right-0 top-0"
      />
    </>
  );
}
