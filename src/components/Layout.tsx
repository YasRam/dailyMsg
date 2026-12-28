import type { ReactNode } from "react";
import { NavLink, useLocation } from "react-router";
import type { Role } from "../lib/api";
import { APP_NAME, RECEIVER_NAME } from "../lib/config";
import { useAccount } from "../lib/account";
import { PushToggle } from "./PushToggle";
import { GuideButton } from "./Guide";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-full px-4 py-1.5 text-base font-bold transition ${
    isActive ? "bg-brand-600 text-white" : "text-stone-600 hover:bg-brand-50"
  }`;

/** accounts version: one app for both people — the title is the partner's name */
export function Layout({ role, children }: { role: Role; children: ReactNode }) {
  const account = useAccount();
  const { pathname } = useLocation();
  const partner = account.data?.partner;
  const pending = account.data?.incoming.length ?? 0;
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-10">
      <header className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-3xl text-brand-700">{partner ? `لـ${RECEIVER_NAME} 💌` : APP_NAME}</h1>
          <GuideButton pathname={pathname} />
        </div>
        <nav className="flex flex-wrap gap-1.5">
          <NavLink to="/" end className={navClass}>النهارده</NavLink>
          <NavLink to="/archive" className={navClass}>ذكرياتنا</NavLink>
          <NavLink to="/send" className={navClass}>ابعت ✍️</NavLink>
          <NavLink to="/account" className={navClass}>
            الحساب{pending > 0 && <span className="ms-1 rounded-full bg-amber-400 px-1.5 text-xs text-amber-950">{pending}</span>}
          </NavLink>
        </nav>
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
