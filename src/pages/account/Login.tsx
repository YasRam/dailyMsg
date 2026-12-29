import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "../../lib/supabase";
import { errorText } from "../../lib/api";
import { APP_NAME } from "../../lib/config";

type Mode = "signin" | "signup";

/** Google, or email + password (no emails are ever sent: confirmation is off). */
export function Login({ returnTo = "/", invitedBy }: { returnTo?: string; invitedBy?: string }) {
  const [mode, setMode] = useState<Mode>(invitedBy ? "signup" : "signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const google = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}${returnTo}` },
    });
    if (error) toast.error(errorText(error));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { error } =
        mode === "signin"
          ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
          : await supabase.auth.signUp({ email: email.trim(), password, options: { data: { name: name.trim() } } });
      if (error) throw error;
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const input =
    "rounded-2xl border border-stone-200 bg-white px-4 py-3 outline-none focus:border-brand-500";

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6 py-10">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="text-5xl">💌</span>
        <h1 className="font-display text-4xl text-brand-700">{APP_NAME}</h1>
        <p className="text-stone-500">
          {invitedBy ? `${invitedBy} عازمك تبعتوا لبعض كل يوم حاجة حلوة 🤍` : "كل يوم حاجة حلوة بينك وبين اللي بتحبه"}
        </p>
      </div>

      <button
        type="button"
        onClick={google}
        className="flex items-center justify-center gap-2 rounded-2xl border border-stone-200 bg-white py-3 font-bold text-stone-700 shadow-sm hover:bg-stone-50"
      >
        <span aria-hidden>G</span> ادخل بجوجل
      </button>

      <div className="flex items-center gap-3 text-xs text-stone-400">
        <span className="h-px flex-1 bg-stone-200" /> أو بالإيميل <span className="h-px flex-1 bg-stone-200" />
      </div>

      <form onSubmit={submit} className="flex flex-col gap-3">
        <div role="radiogroup" className="flex rounded-full bg-stone-100 p-1 text-sm font-bold">
          {(["signin", "signup"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={`flex-1 rounded-full py-1.5 ${mode === m ? "bg-white text-brand-700 shadow-sm" : "text-stone-500"}`}
            >
              {m === "signin" ? "عندي حساب" : "حساب جديد"}
            </button>
          ))}
        </div>
        {mode === "signup" && (
          <input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="اسمك (هيظهر للي معاك)" className={input} />
        )}
        <input required type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="الإيميل" className={input} />
        <input required type="password" dir="ltr" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="الباسورد (٦ حروف على الأقل)" className={input} />
        <button disabled={busy} className="rounded-2xl bg-brand-600 py-3 font-bold text-white disabled:opacity-50">
          {mode === "signin" ? "ادخل" : "اعمل حساب"}
        </button>
      </form>

      <p className="text-center text-xs text-stone-400">
        <a href="/privacy.html" className="underline">سياسة الخصوصية</a> · <a href="/terms.html" className="underline">شروط الاستخدام</a>
        <br />
        من <a href="https://tutelalabs.ai/" target="_blank" rel="noreferrer" className="underline">Tutela Labs</a>
      </p>
    </div>
  );
}
