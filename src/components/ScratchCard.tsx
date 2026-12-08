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
  threshold = 0.55,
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

  const ctx = () => canvasRef.current?.getContext("2d", { willReadFrequently: true }) ?? null;

  // paint the foil layer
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

    const gradient = c.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#fb7185");
    gradient.addColorStop(0.5, "#e11d48");
    gradient.addColorStop(1, "#9f1239");
    c.fillStyle = gradient;
    c.fillRect(0, 0, width, height);

    // sparkles
    c.fillStyle = "rgba(255,255,255,0.35)";
    for (let i = 0; i < 70; i++) {
      const r = Math.random() * 2 + 0.5;
      c.beginPath();
      c.arc(Math.random() * width, Math.random() * height, r, 0, Math.PI * 2);
      c.fill();
    }

    c.fillStyle = "#fff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "700 24px Cairo, sans-serif";
    c.fillText(label, width / 2, height / 2);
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
    onComplete?.();
  }, [onComplete]);

  const start = () => {
    if (started.current) return;
    started.current = true;
    onScratchStart?.();
  };

  const toPoint = (e: PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const scratch = (from: Point, to: Point) => {
    const c = ctx();
    if (!c) return;
    c.globalCompositeOperation = "destination-out";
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
      if (data[i] === 0) cleared++;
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
    <div ref={wrapRef} className="relative select-none overflow-hidden rounded-3xl">
      {children}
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
    </div>
  );
}
