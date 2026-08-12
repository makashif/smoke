import HeroChrome from "./components/hero-chrome";
import SmokeHero from "./components/smoke-hero";

export default function Home() {
  return (
    <main className="relative h-svh w-full overflow-hidden bg-black">
      <div className="absolute inset-0">
        <SmokeHero angle={0} />
      </div>
      <HeroChrome />
    </main>
  );
}
