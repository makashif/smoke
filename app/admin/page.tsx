"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import SmokeHero, {
  DEFAULT_FADE,
  type SmokeFade,
} from "../components/smoke-hero";
import {
  DEFAULT_ENCODE,
  downloadCanvas,
  encodeAllVariants,
  encodeLogo,
  imageDataToPngBlob,
  type EncodeOptions,
} from "../lib/smoke-logo";
import styles from "./panel.module.css";

type FolderProps = {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
};

function Folder({ title, open, onToggle, children }: FolderProps) {
  return (
    <div className={styles.fold}>
      <button className={styles.fhead} onClick={onToggle} type="button">
        <span className={`${styles.caret} ${open ? styles.caretOpen : ""}`}>
          ▶
        </span>
        {title}
      </button>
      {open && <div className={styles.fbody}>{children}</div>}
    </div>
  );
}

type SliderProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
};

function Slider({ label, value, min, max, step, onChange }: SliderProps) {
  return (
    <div className={styles.row}>
      <span className={styles.lab}>{label}</span>
      <span className={styles.ctrl}>
        <input
          className={styles.range}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <input
          className={styles.num}
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </span>
    </div>
  );
}

const PRESETS = [
  { label: "Right", angle: 0 },
  { label: "Top", angle: 90 },
  { label: "Left", angle: 180 },
  { label: "Bottom", angle: 270 },
];

function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className={styles.row}>
      <span className={styles.lab}>{label}</span>
      <span className={styles.ctrl}>
        <button
          type="button"
          className={`${styles.sw} ${value ? styles.swOn : ""}`}
          onClick={() => onChange(!value)}
          aria-pressed={value}
          aria-label={label}
        />
      </span>
    </div>
  );
}

/**
 * The two fade pointers, dragged in the frame they actually act in. The axis is
 * drawn at `angle + offset` so it visibly swings when the smoke direction does.
 */
function FadePad({
  fade,
  angle,
  logo,
  onChange,
}: {
  fade: SmokeFade;
  angle: number;
  logo: HTMLCanvasElement | null;
  onChange: (next: SmokeFade) => void;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const dragging = useRef<"start" | "end" | null>(null);

  const radians = ((angle + fade.offset) * Math.PI) / 180;
  const dirX = Math.cos(radians);
  const dirY = Math.sin(radians);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const width = (canvas.width = canvas.clientWidth * 2);
    const height = (canvas.height = Math.round(width * 0.5));
    const ctx = canvas.getContext("2d")!;

    // uv (-1..1, y up) -> canvas pixels
    const px = (x: number, y: number): [number, number] => [
      ((x + 1) / 2) * width,
      ((1 - y) / 2) * height,
    ];

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#0d0f14";
    ctx.fillRect(0, 0, width, height);

    if (logo) {
      ctx.globalAlpha = 0.5;
      const h = (width / logo.width) * logo.height;
      ctx.drawImage(logo, 0, (height - h) / 2, width, h);
      ctx.globalAlpha = 1;
    }

    // Axis
    ctx.strokeStyle = "rgba(255,255,255,.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(...px(-dirX * 1.6, -dirY * 1.6));
    ctx.lineTo(...px(dirX * 1.6, dirY * 1.6));
    ctx.stroke();

    // Segment between the pointers, drawn as the dissolve it represents
    const a = px(dirX * fade.start, dirY * fade.start);
    const b = px(dirX * fade.end, dirY * fade.end);
    const grad = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
    grad.addColorStop(0, "rgba(255,122,24,0)");
    grad.addColorStop(1, "rgba(255,209,102,1)");
    ctx.strokeStyle = grad;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();

    for (const [point, fill] of [
      [a, "#1a1206"],
      [b, "#ffd166"],
    ] as const) {
      ctx.beginPath();
      ctx.arc(point[0], point[1], 9, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }, [fade, dirX, dirY, logo]);

  const project = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = 1 - ((event.clientY - rect.top) / rect.height) * 2;
    return x * dirX + y * dirY;
  };

  return (
    <canvas
      ref={ref}
      className={styles.fadePad}
      style={{ height: 96 }}
      onPointerDown={(event) => {
        const t = project(event);
        dragging.current =
          Math.abs(t - fade.start) <= Math.abs(t - fade.end) ? "start" : "end";
        event.currentTarget.setPointerCapture(event.pointerId);
        onChange({ ...fade, [dragging.current]: Number(t.toFixed(2)) });
      }}
      onPointerMove={(event) => {
        if (!dragging.current) return;
        onChange({
          ...fade,
          [dragging.current]: Number(project(event).toFixed(2)),
        });
      }}
      onPointerUp={() => {
        dragging.current = null;
      }}
    />
  );
}

export default function AdminPage() {
  const [open, setOpen] = useState(true);
  const [folders, setFolders] = useState({
    direction: true,
    fade: true,
    logo: true,
  });
  const [angle, setAngle] = useState(0);
  const [logoOpacity, setLogoOpacity] = useState(1.0);
  const [fade, setFade] = useState<SmokeFade>({
    ...DEFAULT_FADE,
    enabled: true,
  });
  const [stats, setStats] = useState({ fps: 0, scale: 1 });

  const [encode, setEncode] = useState<EncodeOptions>(DEFAULT_ENCODE);
  const [sourceName, setSourceName] = useState<string | null>(null);
  const [logoSrc, setLogoSrc] = useState<string | undefined>(undefined);
  const sourceRef = useRef<HTMLImageElement | null>(null);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  // Kept in state (not just the ref) so the fade pad can draw the logo behind
  // its pointers without reading a ref during render.
  const [encodedLogo, setEncodedLogo] = useState<HTMLCanvasElement | null>(null);

  const toggleFolder = (key: keyof typeof folders) =>
    setFolders((prev) => ({ ...prev, [key]: !prev[key] }));

  // Re-encode whenever the source or any knob changes
  const regenerate = useCallback(() => {
    const source = sourceRef.current;
    if (!source) return;

    const { canvas: encoded, imageData } = encodeLogo(
      source,
      source.naturalWidth,
      source.naturalHeight,
      1,
      encode,
    );

    const preview = previewRef.current;
    if (preview) {
      preview.width = encoded.width;
      preview.height = encoded.height;
      preview.getContext("2d")!.drawImage(encoded, 0, 0);
    }
    setEncodedLogo(encoded);

    // Use raw ImageData → PNG to avoid canvas premultiplication zeroing
    // out the R,G flow field where alpha = 0.
    const blob = imageDataToPngBlob(imageData);
    setLogoSrc((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return URL.createObjectURL(blob);
    });
  }, [encode]);

  useEffect(() => {
    regenerate();
  }, [regenerate]);

  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const image = new Image();
    image.onload = () => {
      sourceRef.current = image;
      setSourceName(`${file.name} · ${image.naturalWidth}×${image.naturalHeight}`);
      regenerate();
    };
    image.src = URL.createObjectURL(file);
  };

  const downloadAll = () => {
    const source = sourceRef.current;
    if (!source) return;
    encodeAllVariants(
      source,
      source.naturalWidth,
      source.naturalHeight,
      encode,
    ).forEach(({ name, canvas, imageData }) => downloadCanvas(canvas, name, imageData));
  };

  // G toggles the panel, same as the particles GUI
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
      if (event.key.toLowerCase() === "g") setOpen((value) => !value);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="relative h-svh w-full overflow-hidden bg-black">
      <div className="relative h-full w-full">
        <SmokeHero
          angle={angle}
          logoSrc={logoSrc}
          logoOpacity={logoOpacity}
          fade={fade}
          onStats={setStats}
        />
      </div>

      {!open && (
        <button
          className={styles.pill}
          onClick={() => setOpen(true)}
          type="button"
        >
          <span className={styles.dot} /> Smoke
        </button>
      )}

      {open && (
        <div className={styles.panel}>
          <div className={styles.head}>
            <span className={styles.dot} />
            <span className={styles.title}>Smoke Hero</span>
            <span className={styles.stat}>
              {stats.fps} fps · {Math.round(stats.scale * 100)}%
            </span>
            <button
              className={styles.ico}
              onClick={() => setOpen(false)}
              type="button"
              aria-label="Close panel"
            >
              ✕
            </button>
          </div>

          <div className={styles.scroll}>
            <Folder
              title="Direction"
              open={folders.direction}
              onToggle={() => toggleFolder("direction")}
            >
              <Slider
                label="Angle"
                value={angle}
                min={0}
                max={360}
                step={1}
                onChange={setAngle}
              />
              <div className={styles.btnRow}>
                {PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className={`${styles.btn} ${angle === preset.angle ? styles.hot : ""}`}
                    onClick={() => setAngle(preset.angle)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className={styles.sub} style={{ paddingTop: 8 }}>
                Bake it in:{" "}
                {`<SmokeHero angle={${angle}} ${logoOpacity !== 1 ? `logoOpacity={${logoOpacity}} ` : ""}${
                  fade.enabled
                    ? `fade={{ enabled: true, offset: ${fade.offset}, start: ${fade.start}, end: ${fade.end} }} `
                    : ""
                }/>`}
              </div>
            </Folder>

            <Folder
              title="Alpha fade"
              open={folders.fade}
              onToggle={() => toggleFolder("fade")}
            >
              <div className={styles.sub}>
                Dissolves the logo along the light axis at render time, so it
                turns with the direction instead of being baked into the PNG.
                Drag the two pointers.
              </div>
              <Toggle
                label="Enabled"
                value={fade.enabled}
                onChange={(enabled) => setFade((prev) => ({ ...prev, enabled }))}
              />
              <FadePad
                fade={fade}
                angle={angle}
                logo={encodedLogo}
                onChange={setFade}
              />
              <Slider
                label="Transparent at"
                value={fade.start}
                min={-1.6}
                max={1.6}
                step={0.01}
                onChange={(start) => setFade((prev) => ({ ...prev, start }))}
              />
              <Slider
                label="Opaque at"
                value={fade.end}
                min={-1.6}
                max={1.6}
                step={0.01}
                onChange={(end) => setFade((prev) => ({ ...prev, end }))}
              />
              <Slider
                label="Axis offset"
                value={fade.offset}
                min={-180}
                max={180}
                step={1}
                onChange={(offset) => setFade((prev) => ({ ...prev, offset }))}
              />
              <div className={styles.sub} style={{ paddingTop: 8 }}>
                Offset is relative to the smoke — 0 keeps the fade square to the
                light, ±45 runs it corner to corner.
              </div>
            </Folder>

            <Folder
              title="Logo texture"
              open={folders.logo}
              onToggle={() => toggleFolder("logo")}
            >
              <div className={styles.sub}>
                White logo on transparent background. Alpha is the mask — fade it
                where the smoke should eat the logo.
              </div>
              <div className={`${styles.row} ${styles.rowWide}`}>
                <input
                  className={styles.file}
                  type="file"
                  accept="image/png,image/webp"
                  onChange={handleFile}
                />
              </div>
              {sourceName && <div className={styles.sub}>{sourceName}</div>}

              <Slider
                label="Opacity"
                value={logoOpacity}
                min={0}
                max={1}
                step={0.01}
                onChange={setLogoOpacity}
              />

              <Slider
                label="Blur σ"
                value={encode.blur}
                min={2}
                max={60}
                step={1}
                onChange={(blur) => setEncode((prev) => ({ ...prev, blur }))}
              />
              <Slider
                label="Flow"
                value={encode.flow}
                min={0}
                max={0.4}
                step={0.01}
                onChange={(flow) => setEncode((prev) => ({ ...prev, flow }))}
              />
              <Slider
                label="Glow gain"
                value={encode.gain}
                min={0.5}
                max={3}
                step={0.05}
                onChange={(gain) => setEncode((prev) => ({ ...prev, gain }))}
              />

              <canvas ref={previewRef} className={styles.preview} />

              <div className={styles.btnRow}>
                <button
                  type="button"
                  className={styles.btn}
                  onClick={() => setEncode(DEFAULT_ENCODE)}
                >
                  ↺ Reset
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.hot}`}
                  onClick={downloadAll}
                  disabled={!sourceName}
                >
                  ↓ 3 PNGs
                </button>
              </div>
              <div className={styles.sub} style={{ paddingTop: 8 }}>
                Downloads logo.png · logoHalf.png · logoQuat.png → drop into
                /public
              </div>
            </Folder>
          </div>

          <div className={styles.foot}>
            <div className={styles.hint}>
              <kbd>G</kbd> panel · live preview uses the encoded texture
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
