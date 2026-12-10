import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

interface ScratchCardProps {
  children: ReactNode;
  /** Fired once on the first stroke — use it to fetch / mark the card opened. */
  onScratchStart?: () => void;
  /** Fired once when enough of the surface is cleared. */
  onComplete?: () => void;
  /** Fraction of the surface to clear before auto-reveal (0–1). */
  threshold?: number;
  brushSize?: number;
  label?: string;
}

type Point = { x: number; y: number };

export function ScratchCard({
  children,
  onScratchStart,
  onComplete,
  threshold = 0.3,
  brushSize = 34,
  label = "اخربشي هنا ✨",
}: ScratchCardProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const lastPoint = useRef<Point | null>(null);
  const started = useRef(false);
  const finished = useRef(false);
  const [revealed, setRevealed] = useState(false);
  const [gone, setGone] = useState(false);

  const ctx = () => canvasRef.current?.getContext("2d", { willReadFrequently: true }) ?? null;

  // paint the foil: a sealed envelope with a wax seal
  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const c = ctx();
    if (!canvas || !wrap || !c) return;

    const { width, height } = wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalCompositeOperation = "source-over";

    // envelope paper: deep rose to rose-gold
    const g = c.createLinearGradient(0, 0, width, height);
    g.addColorStop(0, "#fb7185");
    g.addColorStop(0.5, "#e11d48");
    g.addColorStop(1, "#9f1239");
    c.fillStyle = g;
    c.fillRect(0, 0, width, height);

    // fine engraved diagonal lines
    c.strokeStyle = "rgba(255, 255, 255, 0.06)";
    c.lineWidth = 1;
    c.beginPath();
    for (let x = -height; x < width; x += 9) {
      c.moveTo(x, 0);
      c.lineTo(x + height, height);
    }
    c.stroke();

    // envelope flap
    c.strokeStyle = "rgba(255, 255, 255, 0.3)";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(14, 14);
    c.lineTo(width / 2, height * 0.5);
    c.lineTo(width - 14, 14);
    c.stroke();

    // gold frame
    c.strokeStyle = "rgba(255, 255, 255, 0.45)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.roundRect(10, 10, width - 20, height - 20, 22);
    c.stroke();

    // a few gold sparkles
    c.fillStyle = "rgba(255, 255, 255, 0.4)";
    for (let i = 0; i < 26; i++) {
      c.beginPath();
      c.arc(Math.random() * width, Math.random() * height, Math.random() * 1.6 + 0.4, 0, Math.PI * 2);
      c.fill();
    }

    // wax seal
    const cx = width / 2;
    const cy = height * 0.5;
    const r = Math.min(46, height * 0.17);
    const wax = c.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.15, cx, cy, r * 1.1);
    wax.addColorStop(0, "#fb7185");
    wax.addColorStop(0.6, "#be123c");
    wax.addColorStop(1, "#881337");
    c.fillStyle = wax;
    c.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += Math.PI / 18) {
      const wobble = r + Math.sin(a * 5) * 2.2 + Math.cos(a * 3) * 1.6; // drippy edge
      const x = cx + Math.cos(a) * wobble;
      const y = cy + Math.sin(a) * wobble;
      if (a === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.closePath();
    c.shadowColor = "rgba(30, 5, 18, 0.45)";
    c.shadowBlur = 14;
    c.shadowOffsetY = 4;
    c.fill();
    c.shadowColor = "transparent";

    c.strokeStyle = "rgba(255, 255, 255, 0.35)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    c.stroke();

    // embossed heart
    const s = r * 0.42;
    const hy = cy + s * 0.12;
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.moveTo(cx, hy + s * 0.55);
    c.bezierCurveTo(cx - s * 1.25, hy - s * 0.25, cx - s * 0.6, hy - s * 1.15, cx, hy - s * 0.45);
    c.bezierCurveTo(cx + s * 0.6, hy - s * 1.15, cx + s * 1.25, hy - s * 0.25, cx, hy + s * 0.55);
    c.fill();

    // label
    c.fillStyle = "#ffffff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = '700 24px "Aref Ruqaa", "Amiri", serif';
    c.fillText(label, cx, Math.min(height - 28, cy + r + 30));
  }, [label]);

  useLayoutEffect(() => {
    paint();
    // fonts may load late → repaint while untouched
    document.fonts?.ready.then(() => !started.current && paint());
    const ro = new ResizeObserver(() => !started.current && paint());
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [paint]);

  const reveal = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setRevealed(true);
    window.setTimeout(() => setGone(true), 750);
    onComplete?.();
  }, [onComplete]);

  const start = () => {
    if (started.current) return;
    started.current = true;
    onScratchStart?.();
  };

  const toPoint = (e: PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    // canvas bitmap is in CSS px × dpr (setTransform); scale if the element was stretched
    const sx = canvas.width / dpr / rect.width;
    const sy = canvas.height / dpr / rect.height;
    return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy };
  };

  const scratch = (from: Point, to: Point) => {
    const c = ctx();
    if (!c) return;
    c.globalCompositeOperation = "destination-out";
    // the eraser must be fully opaque (paint() leaves translucent styles/shadows behind)
    c.strokeStyle = "#000";
    c.fillStyle = "#000";
    c.globalAlpha = 1;
    c.shadowColor = "transparent";
    c.shadowBlur = 0;
    c.shadowOffsetX = 0;
    c.shadowOffsetY = 0;
    c.lineWidth = brushSize;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(from.x, from.y);
    c.lineTo(to.x, to.y);
    c.stroke();
  };

  const clearedRatio = () => {
    const canvas = canvasRef.current;
    const c = ctx();
    if (!canvas || !c) return 0;
    const { data } = c.getImageData(0, 0, canvas.width, canvas.height);
    let cleared = 0;
    let total = 0;
    // sample every 8th pixel's alpha channel
    for (let i = 3; i < data.length; i += 32) {
      total++;
      if (data[i] < 24) cleared++;
    }
    return total ? cleared / total : 0;
  };

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    start();
    const p = toPoint(e);
    lastPoint.current = p;
    scratch(p, p);
  };

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !lastPoint.current) return;
    const p = toPoint(e);
    scratch(lastPoint.current, p);
    lastPoint.current = p;
  };

  const onPointerUp = () => {
    drawing.current = false;
    lastPoint.current = null;
    if (clearedRatio() >= threshold) reveal();
  };

  return (
    <div ref={wrapRef} className="relative select-none overflow-hidden rounded-[28px]">
      {children}
      {!gone && (
      <canvas
        ref={canvasRef}
        role="button"
        tabIndex={revealed ? -1 : 0}
        aria-label="اخربشي الكارت عشان تفتحي الرسالة (أو اضغطي Enter)"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            start();
            reveal();
          }
        }}
        className={`absolute inset-0 h-full w-full cursor-grab touch-none transition-opacity duration-700 focus-visible:outline-4 focus-visible:outline-brand-200 ${
          revealed ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      />
      )}
    </div>
  );
}
