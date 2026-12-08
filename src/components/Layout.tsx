import type { ReactNode } from "react";
import { NavLink } from "react-router";
import type { Role } from "../lib/api";
import { PushToggle } from "./PushToggle";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-full px-4 py-1.5 text-sm font-semibold transition ${
    isActive ? "bg-brand-600 text-white" : "text-stone-600 hover:bg-brand-50"
  }`;

export function Layout({ role, children }: { role: Role; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-6 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-10">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold text-brand-700">
          {role === "sender" ? "لوحة سارة ✍️" : "💌"}
        </h1>
        {role === "receiver" && (
          <nav className="flex gap-2">
            <NavLink to="/" end className={navClass}>النهارده</NavLink>
            <NavLink to="/archive" className={navClass}>ذكرياتنا</NavLink>
          </nav>
        )}
      </header>

      <PushToggle role={role} />

      <main className="flex flex-1 flex-col gap-6">{children}</main>
    </div>
  );
}

export function FullScreenSpinner() {
  return (
    <div className="grid min-h-[50dvh] place-items-center">
      <span className="h-8 w-8 animate-spin rounded-full border-4 border-brand-100 border-t-brand-600" />
    </div>
  );
}
