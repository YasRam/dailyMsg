import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { useAccount, useSession } from "../lib/account";
import { FullScreenSpinner } from "./Layout";
import { Login } from "../pages/account/Login";

/** Nothing of the app is shown until the person signs in; their account is loaded first. */
export function AuthGate({ children }: { children: ReactNode }) {
  const session = useSession();
  const { pathname } = useLocation();
  const account = useAccount(!!session);

  if (session === undefined) return <FullScreenSpinner />;
  if (!session) return <Login returnTo={pathname} />;
  if (account.isLoading) return <FullScreenSpinner />;
  if (account.isError)
    return <p className="p-8 text-center text-stone-500">مقدرناش نحمّل حسابك. اعمل refresh.</p>;
  return <>{children}</>;
}
