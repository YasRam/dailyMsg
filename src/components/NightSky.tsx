import { useMemo } from "react";

/** Fixed night-plum sky with a few slowly twinkling gold stars. */
export function NightSky() {
  const stars = useMemo(() => {
    // deterministic pseudo-random so stars don't jump between renders
    let seed = 7;
    const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    return Array.from({ length: 42 }, () => ({
      top: rand() * 100,
      left: rand() * 100,
      size: rand() * 2 + 1,
      delay: rand() * 4,
    }));
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(120%_70%_at_50%_0%,#55264a_0%,#2a1424_55%,#1a0b16_100%)]" />
      {stars.map((s, i) => (
        <span
          key={i}
          className="absolute rounded-full bg-gold-300 animate-twinkle"
          style={{ top: `${s.top}%`, left: `${s.left}%`, width: s.size, height: s.size, animationDelay: `${s.delay}s` }}
        />
      ))}
    </div>
  );
}
