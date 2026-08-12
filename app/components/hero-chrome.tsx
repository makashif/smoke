/**
 * The chrome around the smoke mark: frame, rules, micro-type and one CTA.
 *
 * Deliberately restrained — the wordmark burning out of the smoke is the hero,
 * so nothing here sits in the centre band or competes for attention. Every
 * layer is pointer-events-none except the links, so the mouse keeps stirring
 * the smoke across the whole viewport.
 */

const NAV = [
  { label: "Work", href: "#work" },
  { label: "Studio", href: "#studio" },
  { label: "Contact", href: "#contact" },
];

function CornerTicks() {
  const corner = "absolute h-px w-3 bg-white/25";
  const cornerV = "absolute h-3 w-px bg-white/25";
  return (
    <>
      <span className={`${corner} left-0 top-0`} />
      <span className={`${cornerV} left-0 top-0`} />
      <span className={`${corner} right-0 top-0`} />
      <span className={`${cornerV} right-0 top-0`} />
      <span className={`${corner} bottom-0 left-0`} />
      <span className={`${cornerV} bottom-0 left-0`} />
      <span className={`${corner} bottom-0 right-0`} />
      <span className={`${cornerV} bottom-0 right-0`} />
    </>
  );
}

export default function HeroChrome() {
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {/* Depth: keeps the type legible over whatever the smoke is doing */}
      <div className="hero-vignette hero-fade absolute inset-0" />

      {/* Film grain — static, low amplitude, just enough to kill banding */}
      <svg
        aria-hidden
        className="hero-fade absolute inset-0 h-full w-full opacity-[0.045]"
      >
        <filter id="hero-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.85"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter="url(#hero-grain)" />
      </svg>

      {/* Hairline frame */}
      <div className="absolute inset-4 md:inset-6">
        <span className="hero-draw-x hero-d2 absolute left-0 right-0 top-0 h-px origin-left bg-[var(--hero-line)]" />
        <span className="hero-draw-x hero-d2 absolute bottom-0 left-0 right-0 h-px origin-right bg-[var(--hero-line)]" />
        <span className="hero-draw-y hero-d3 absolute bottom-0 left-0 top-0 w-px origin-top bg-[var(--hero-line)]" />
        <span className="hero-draw-y hero-d3 absolute bottom-0 right-0 top-0 w-px origin-bottom bg-[var(--hero-line)]" />
        <div className="hero-fade hero-d4">
          <CornerTicks />
        </div>
      </div>

      {/* Masthead */}
      <header className="absolute inset-x-4 top-4 md:inset-x-6 md:top-6">
        <div className="flex items-center justify-between px-4 py-4 md:px-7 md:py-5">
          <div className="hero-rise hero-d2 flex items-center gap-2.5">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full rounded-full bg-[var(--hero-accent)] opacity-70" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--hero-accent)] shadow-[0_0_10px_rgba(255,209,102,0.9)]" />
            </span>
            <span className="hero-label hero-brand">Makashif</span>
          </div>

          <nav className="pointer-events-auto hidden items-center gap-8 sm:flex">
            {NAV.map((item, index) => (
              <a
                key={item.label}
                href={item.href}
                className={`hero-link hero-rise hero-d${index + 3} hero-label`}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <span className="hero-rise hero-d3 hero-label sm:hidden">
            Motion · WebGL
          </span>
        </div>
      </header>

      {/* Foot: positioning statement left, availability + CTA right */}
      <footer className="absolute inset-x-4 bottom-4 md:inset-x-6 md:bottom-6">
        <div className="flex flex-col gap-7 px-4 py-5 md:flex-row md:items-end md:justify-between md:px-7 md:py-7">
          <div className="max-w-md">
            <p className="hero-rise hero-d4 hero-label mb-3.5 flex items-center gap-2.5">
              <span className="inline-block h-px w-6 bg-white/25" />
              Motion · Brand · Realtime
            </p>
            <p className="hero-rise hero-d5 bg-gradient-to-r from-white via-white to-white/55 bg-clip-text text-[15px] font-light leading-relaxed tracking-[-0.01em] text-transparent md:text-[17px]">
              Identity work that moves — built in the browser, rendered in real
              time, tuned frame by frame.
            </p>
          </div>

          <div className="hero-rise hero-d6 flex items-center gap-5">
            <div className="hidden flex-col items-end gap-1.5 lg:flex">
              <span className="hero-label">Available · 2026</span>
              <span className="hero-label hero-label-dim">
                Selected commissions
              </span>
            </div>
            <a
              href="#contact"
              className="hero-cta hero-label hero-label-ink pointer-events-auto rounded-full px-6 py-3 backdrop-blur-md"
            >
              Start a project
            </a>
          </div>
        </div>
      </footer>

    </div>
  );
}
