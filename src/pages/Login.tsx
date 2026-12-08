import { useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";

export function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError("الإيميل أو الباسورد غلط.");
    setBusy(false);
  };

  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4 rounded-3xl bg-white p-8 shadow-sm">
        <div className="text-center">
          <span className="text-5xl" aria-hidden>💌</span>
          <h1 className="mt-2 text-2xl font-extrabold">رسالة اليوم</h1>
        </div>
        <input
          type="email"
          required
          autoComplete="email"
          dir="ltr"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="rounded-2xl border border-stone-200 px-4 py-3 outline-none focus:border-brand-500"
        />
        <input
          type="password"
          required
          autoComplete="current-password"
          dir="ltr"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="rounded-2xl border border-stone-200 px-4 py-3 outline-none focus:border-brand-500"
        />
        {error && <p className="text-sm text-brand-700">{error}</p>}
        <button
          disabled={busy}
          className="rounded-2xl bg-brand-600 py-3 font-bold text-white transition hover:bg-brand-700 disabled:opacity-50"
        >
          دخول
        </button>
      </form>
    </div>
  );
}
