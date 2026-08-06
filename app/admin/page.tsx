"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import SmokeHero from "../components/smoke-hero";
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

export default function AdminPage() {
  const [open, setOpen] = useState(true);
  const [folders, setFolders] = useState({ direction: true, logo: true });
  const [angle, setAngle] = useState(0);
  const [stats, setStats] = useState({ fps: 0, scale: 1 });

  const [encode, setEncode] = useState<EncodeOptions>(DEFAULT_ENCODE);
  const [sourceName, setSourceName] = useState<string | null>(null);
  const [logoSrc, setLogoSrc] = useState<string | undefined>(undefined);
  const sourceRef = useRef<HTMLImageElement | null>(null);
  const previewRef = useRef<HTMLCanvasElement | null>(null);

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
        <SmokeHero angle={angle} logoSrc={logoSrc} onStats={setStats} />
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
                Bake it in: {`<SmokeHero angle={${angle}} />`}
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
