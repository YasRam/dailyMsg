import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { api } from "./api";
import { APP_NAME, setPartnerName } from "./config";

/** The current sign-in session (undefined while loading). */
export function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

/** Me, my partner and pending link requests. Keeps the app title = partner's name. */
export function useAccount(enabled = true) {
  const query = useQuery({ queryKey: ["whoami"], queryFn: api.whoami, enabled, refetchInterval: 60_000 });
  const partner = query.data?.partner?.name;
  setPartnerName(partner);
  useEffect(() => {
    document.title = partner ? `لـ${partner} 💌` : APP_NAME;
  }, [partner]);
  return query;
}

export async function signOut() {
  await supabase.auth.signOut();
  location.assign("/");
}
