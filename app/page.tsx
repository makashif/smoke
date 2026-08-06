import SmokeHero from "./components/smoke-hero";

export default function Home() {
  return (
    <div className="relative h-svh w-full overflow-hidden border-b border-white/10 bg-black pb-px md:overflow-x-hidden">
      <div className="relative h-full w-full">
        <SmokeHero />
      </div>
    </div>
  );
}
