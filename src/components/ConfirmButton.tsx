import { useEffect, useState, type ReactNode } from "react";

/** Two-tap confirm (no window.confirm). */
export function ConfirmButton({
  onConfirm,
  children,
  confirmText = "متأكد؟",
  className = "",
}: {
  onConfirm: () => void;
  children: ReactNode;
  confirmText?: string;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  return (
    <button
      type="button"
      onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}
      className={`${className} ${armed ? "font-bold text-brand-700" : ""}`}
    >
      {armed ? confirmText : children}
    </button>
  );
}
