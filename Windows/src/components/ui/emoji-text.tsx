import React, { useEffect, useState } from "react";

const FLAG_REGEX = /([\u{1F1E6}-\u{1F1FF}]{2})/gu;
const flagModules = import.meta.glob(
  "/node_modules/country-flag-icons/3x2/*.svg",
  { query: "?raw", import: "default" }
) as Record<string, () => Promise<string>>;

const svgCache = new Map<string, string>();

function regionalToIso(flag: string): string {
  const cps = Array.from(flag).map((ch) => ch.codePointAt(0) || 0);
  if (cps.length !== 2) return "";
  return String.fromCharCode(cps[0] - 0x1f1e6 + 65, cps[1] - 0x1f1e6 + 65);
}

const LazyFlag: React.FC<{ code: string }> = ({ code }) => {
  const [svg, setSvg] = useState<string | null>(() => svgCache.get(code) ?? null);

  useEffect(() => {
    if (svgCache.has(code)) {
      setSvg(svgCache.get(code)!);
      return;
    }
    const key = `/node_modules/country-flag-icons/3x2/${code}.svg`;
    const loader = flagModules[key];
    if (!loader) return;
    let active = true;
    loader().then((raw) => {
      svgCache.set(code, raw);
      if (active) setSvg(raw);
    });
    return () => {
      active = false;
    };
  }, [code]);

  if (!svg) {
    return (
      <span className="inline-block text-[10px] font-mono opacity-70 mr-1">
        {code}
      </span>
    );
  }

  return (
    <span
      className="inline-block h-[0.95em] w-[1.35em] rounded-[2px] overflow-hidden align-[-0.12em] mr-1 shrink-0 [&>svg]:h-full [&>svg]:w-full [&>svg]:block"
      aria-label={code}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
};

export function extractFirstFlagCode(text: string): { code: string | null; cleanText: string } {
  if (!text) return { code: null, cleanText: "" };
  const match = text.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
  if (!match) return { code: null, cleanText: text.trim() };
  const code = regionalToIso(match[0]);
  const cleanText = text.replace(match[0], "").replace(/\s{2,}/g, " ").trim();
  return { code: code || null, cleanText };
}

export const CircularFlag: React.FC<{
  code: string | null;
  size?: number;
  className?: string;
  fallback?: React.ReactNode;
}> = ({ code, size = 28, className = "", fallback }) => {
  const [svg, setSvg] = useState<string | null>(() => (code ? svgCache.get(code) ?? null : null));

  useEffect(() => {
    if (!code) {
      setSvg(null);
      return;
    }
    if (svgCache.has(code)) {
      setSvg(svgCache.get(code)!);
      return;
    }
    const key = `/node_modules/country-flag-icons/3x2/${code}.svg`;
    const loader = flagModules[key];
    if (!loader) return;
    let active = true;
    loader().then((raw) => {
      svgCache.set(code, raw);
      if (active) setSvg(raw);
    });
    return () => {
      active = false;
    };
  }, [code]);

  if (!code || !svg) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--md-on-surface)_10%,transparent)] text-[11px] font-medium text-[var(--md-on-surface-variant)] ${className}`}
      >
        {fallback ?? (code || "?")}
      </span>
    );
  }

  return (
    <span
      style={{ width: size, height: size }}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`}
      aria-label={code}
    >
      <span
        style={{ width: Math.round(size * 1.5), height: size }}
        className="block shrink-0 [&>svg]:h-full [&>svg]:w-full [&>svg]:block"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </span>
  );
};

export const EmojiText: React.FC<{ text: string; className?: string }> = ({
  text,
  className,
}) => {
  if (!text) return null;
  const parts = text.split(FLAG_REGEX);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (part.length >= 2 && /^[\u{1F1E6}-\u{1F1FF}]{2}$/u.test(part)) {
          const code = regionalToIso(part);
          if (code) {
            return <LazyFlag key={`${idx}-${code}`} code={code} />;
          }
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
};
