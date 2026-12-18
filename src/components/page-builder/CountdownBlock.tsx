"use client";

import { useEffect, useState } from "react";

export function CountdownBlock({
  targetIso,
  label,
}: {
  targetIso: string;
  label: string;
}) {
  const [remaining, setRemaining] = useState<{
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
  } | null>(null);

  useEffect(() => {
    const target = new Date(targetIso).getTime();
    const tick = () => {
      const diff = Math.max(0, target - Date.now());
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
      const minutes = Math.floor((diff / (1000 * 60)) % 60);
      const seconds = Math.floor((diff / 1000) % 60);
      setRemaining({ days, hours, minutes, seconds });
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [targetIso]);

  return (
    <section className="rounded-3xl border border-border-subtle bg-surface p-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
        {label}
      </p>
      <div className="mt-3 grid grid-cols-4 gap-3 sm:max-w-md">
        {[
          { k: "Hari", v: remaining?.days ?? 0 },
          { k: "Jam", v: remaining?.hours ?? 0 },
          { k: "Menit", v: remaining?.minutes ?? 0 },
          { k: "Detik", v: remaining?.seconds ?? 0 },
        ].map((item) => (
          <div
            key={item.k}
            className="rounded-2xl border border-border-subtle bg-surface-alt p-3 text-center"
          >
            <p className="font-mono text-2xl font-bold text-brand-maroon">
              {String(item.v).padStart(2, "0")}
            </p>
            <p className="text-xs text-text-secondary">{item.k}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
