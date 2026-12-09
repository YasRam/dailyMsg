import type { ReactNode } from "react";
import { NavLink } from "react-router";
import type { Role } from "../lib/api";
import { PushToggle } from "./PushToggle";
import { NightSky } from "./NightSky";

const nightNav = ({ isActive }: { isActive: boolean }) =>
  `rounded-full px-4 py-1.5 text-base transition ${
    isActive ? "bg-petal-200 text-night-800 font-bold" : "text-petal-100/70 hover:text-petal-100"
  }`;

export function Layout({ role, children }: { role: Role; children: ReactNode }) {
  if (role === "receiver") {
    return (
      <div className="relative isolate min-h-dvh text-petal-100">
        <NightSky />
        <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-8 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-14">
          <header className="flex items-center justify-between gap-3">
            <span className="font-display text-2xl text-gold-300" aria-hidden>
              ❦
            </span>
            <nav className="flex gap-1 rounded-full bg-night-900/40 p-1 ring-1 ring-gold-400/20 backdrop-blur-sm">
              <NavLink to="/" end className={nightNav}>
                النهارده
              </NavLink>
              <NavLink to="/archive" className={nightNav}>
                ذكرياتنا
              </NavLink>
            </nav>
          </header>
          <main className="flex flex-1 flex-col gap-8">{children}</main>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-6 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-10">
      <header className="flex items-center justify-between gap-3">
        <h1 className="font-display text-3xl text-brand-700">لوحة سارة</h1>
        <span className="text-2xl" aria-hidden>
          ✍️
        </span>
      </header>
      <PushToggle role={role} />
      <main className="flex flex-1 flex-col gap-6">{children}</main>
    </div>
  );
}

export function FullScreenSpinner() {
  return (
    <div className="grid min-h-[50dvh] place-items-center">
      <span className="h-8 w-8 animate-spin rounded-full border-4 border-petal-200/40 border-t-gold-400" />
    </div>
  );
}
