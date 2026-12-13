"use client";

import { useState } from "react";

const LIMITS: Record<string, number> = {
  x: 280, bluesky: 300, threads: 500, instagram: 2200, linkedin: 3000, tiktok: 2200, facebook: 63206, youtube: 5000,
};

export function Composer({ defaultContent = "", defaultPlatforms = [] as string[], platforms }: {
  defaultContent?: string; defaultPlatforms?: string[]; platforms: readonly string[];
}) {
  const [text, setText] = useState(defaultContent);
  const [picked, setPicked] = useState<string[]>(defaultPlatforms);
  const over = picked.filter((p) => text.length > (LIMITS[p] ?? Infinity));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {platforms.map((p) => (
          <label key={p} className={`cursor-pointer rounded-full border px-3 py-1 text-sm font-normal ${picked.includes(p) ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>
            <input
              type="checkbox" name="platforms" value={p} className="hidden" checked={picked.includes(p)}
              onChange={(e) => setPicked(e.target.checked ? [...picked, p] : picked.filter((x) => x !== p))}
            />
            {p}
          </label>
        ))}
      </div>
      <textarea name="content" value={text} onChange={(e) => setText(e.target.value)} rows={7} className="input" placeholder="What do you want to say?" required />
      <div className="flex flex-wrap gap-3 text-xs text-muted">
        <span>{text.length} characters</span>
        {picked.map((p) => (
          <span key={p} className={text.length > (LIMITS[p] ?? Infinity) ? "font-semibold text-red-700" : ""}>
            {p}: {LIMITS[p] ? LIMITS[p] - text.length : "∞"}
          </span>
        ))}
      </div>
      {over.length > 0 && <p className="text-xs text-red-700">Too long for {over.join(", ")}.</p>}
    </div>
  );
}
