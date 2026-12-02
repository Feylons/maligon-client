import React, { useEffect, useRef, useState } from "react";

export type ExpressiveShape =
  | "very-sunny"
  | "sunny"
  | "cookie-4"
  | "clover"
  | "arch"
  | "pill-diag"
  | "diamond"
  | "pillow"
  | "squircle";

export const CONNECTED_SHAPES: ExpressiveShape[] = [
  "cookie-4",
  "clover",
  "arch",
  "pill-diag",
  "diamond",
  "pillow",
];

interface ShapeSetProps {
  shape: ExpressiveShape;
  fill: string;
  size?: number;
  className?: string;
}

const POINTS_COUNT = 144;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function smoothRadii(radii: number[], passes: number): number[] {
  let cur = [...radii];
  const n = cur.length;
  for (let p = 0; p < passes; p++) {
    const next = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const prev = cur[(i - 1 + n) % n];
      const curr = cur[i];
      const nxt = cur[(i + 1) % n];
      next[i] = 0.25 * prev + 0.5 * curr + 0.25 * nxt;
    }
    cur = next;
  }
  return cur;
}

function sampleShapeRadii(shape: ExpressiveShape): number[] {
  const radii: number[] = [];
  for (let i = 0; i < POINTS_COUNT; i++) {
    const theta = (i * Math.PI * 2) / POINTS_COUNT - Math.PI / 2;
    let r = 64;
    switch (shape) {
      case "very-sunny":
        r = 63.5 + 7.5 * Math.cos(12 * theta);
        break;
      case "sunny":
        r = 63 + 7.0 * Math.cos(8 * theta);
        break;
      case "cookie-4":
        r = 61 + 9.5 * Math.cos(4 * (theta - Math.PI / 4));
        break;
      case "clover":
        r = 57 + 14.0 * Math.cos(4 * theta);
        break;
      case "pillow":
        r = 60.5 + 11.0 * Math.cos(2 * (theta - Math.PI / 2));
        break;
      case "pill-diag": {
        const a = theta - Math.PI / 4;
        const c = Math.cos(a);
        const s = Math.sin(a);
        r = 1 / Math.sqrt((c * c) / (73 * 73) + (s * s) / (48 * 48));
        break;
      }
      case "diamond": {
        // Material 3 Expressive Gem / Slanted Squircle (smooth C2 diamond)
        const a = theta - Math.PI / 4;
        const c = Math.abs(Math.cos(a));
        const s = Math.abs(Math.sin(a));
        r = 67 / Math.pow(Math.pow(c, 3.2) + Math.pow(s, 3.2), 1 / 3.2);
        break;
      }
      case "arch": {
        // Smooth dome top + rounded squircle base with seamless blend
        const sinT = Math.sin(theta);
        const c = Math.abs(Math.cos(theta));
        const s = Math.abs(sinT);
        const baseR = 66 / Math.pow(Math.pow(c, 4.0) + Math.pow(s, 4.0), 1 / 4.0);
        const blend = smoothstep(-0.15, 0.35, sinT);
        r = 66 * (1 - blend) + baseR * blend;
        break;
      }
      case "squircle": {
        const c = Math.abs(Math.cos(theta));
        const s = Math.abs(Math.sin(theta));
        r = 67 / Math.pow(Math.pow(c, 3.8) + Math.pow(s, 3.8), 1 / 3.8);
        break;
      }
    }
    radii.push(r);
  }
  return smoothRadii(radii, 4);
}

const SHAPE_RADII: Record<ExpressiveShape, number[]> = {
  "very-sunny": sampleShapeRadii("very-sunny"),
  sunny: sampleShapeRadii("sunny"),
  "cookie-4": sampleShapeRadii("cookie-4"),
  clover: sampleShapeRadii("clover"),
  arch: sampleShapeRadii("arch"),
  "pill-diag": sampleShapeRadii("pill-diag"),
  diamond: sampleShapeRadii("diamond"),
  pillow: sampleShapeRadii("pillow"),
  squircle: sampleShapeRadii("squircle"),
};

function radiiToSvgPath(radii: number[]): string {
  const cx = 75;
  const cy = 75;
  const n = radii.length;
  const pts = radii.map((r, i) => {
    const a = (i * Math.PI * 2) / n - Math.PI / 2;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });

  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)} `;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += `C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} `;
  }
  return `${d}Z`;
}

// Official M3 Expressive Default Spatial: cubic-bezier(0.38, 1.21, 0.22, 1.00)
function cubicBezierSample(t: number, p1x: number, p1y: number, p2x: number, p2y: number): number {
  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;

  let u = t;
  for (let i = 0; i < 6; i++) {
    const x = ((ax * u + bx) * u + cx) * u - t;
    const dx = (3 * ax * u + 2 * bx) * u + cx;
    if (Math.abs(x) < 1e-5 || Math.abs(dx) < 1e-6) break;
    u -= x / dx;
  }
  u = Math.max(0, Math.min(1, u));
  return ((ay * u + by) * u + cy) * u;
}

function m3ExpressiveSpatial(t: number): number {
  return cubicBezierSample(t, 0.38, 1.21, 0.22, 1.0);
}

export const ShapeSet: React.FC<ShapeSetProps> = ({
  shape,
  fill,
  size = 150,
  className,
}) => {
  const currentRadiiRef = useRef<number[]>([...SHAPE_RADII[shape]]);
  const [pathD, setPathD] = useState<string>(() =>
    radiiToSvgPath(SHAPE_RADII[shape])
  );
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = [...currentRadiiRef.current];
    const to = SHAPE_RADII[shape];
    const duration = 500;
    const start = performance.now();

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }

    const tick = (now: number) => {
      const rawT = Math.min(1, (now - start) / duration);
      const eased = rawT >= 1 ? 1 : m3ExpressiveSpatial(rawT);
      const next = from.map((a, i) => a + (to[i] - a) * eased);
      currentRadiiRef.current = next;
      setPathD(radiiToSvgPath(next));

      if (rawT < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [shape]);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 150 150"
      fill="none"
      shapeRendering="geometricPrecision"
      className={className}
    >
      <path
        d={pathD}
        fill={fill}
        style={{
          transition: "fill 200ms cubic-bezier(0.34, 0.80, 0.34, 1.00)",
        }}
      />
    </svg>
  );
};
