import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText, notify } from "../../lib/api";
import { signOut, useAccount } from "../../lib/account";
import { FullScreenSpinner } from "../../components/Layout";
import { ConfirmButton } from "../../components/ConfirmButton";

const card = "flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm";
const input = "min-w-0 flex-1 rounded-xl border border-stone-200 px-3 py-2 outline-none focus:border-brand-500";

/** Name, my code / invite link, requests, the link with my partner, sign out. */
export function Account() {
  const queryClient = useQueryClient();
  const account = useAccount();
  const [code, setCode] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [deleteMemories, setDeleteMemories] = useState(false);

  const refresh = () => queryClient.invalidateQueries();
  const onError = (e: unknown) => toast.error(errorText(e));

  const saveName = useMutation({
    mutationFn: (n: string) => api.updateProfile(n),
    onSuccess: () => {
      toast.success("اتحفظ ✅");
      setName(null);
      refresh();
    },
    onError,
  });
  const sendCode = useMutation({
    mutationFn: (c: string) => api.requestByCode(c),
    onSuccess: (r) => {
      if (r.accepted) {
        notify("pair_accepted");
        toast.success("اتربطتوا 💞");
      } else {
        notify("pair_request");
        toast.success(`اتبعت الطلب لـ${r.to?.name} — مستني يقبل`);
      }
      setCode("");
      refresh();
    },
    onError,
  });
  const respond = useMutation({
    mutationFn: ({ id, accept }: { id: number; accept: boolean }) => api.respondRequest(id, accept),
    onSuccess: (r) => {
      if (r.accepted) {
        notify("pair_accepted");
        toast.success("اتربطتوا 💞");
      }
      refresh();
    },
    onError,
  });
  const cancel = useMutation({ mutationFn: api.cancelRequest, onSuccess: refresh, onError });
  const unlink = useMutation({
    mutationFn: () => api.unlink(deleteMemories),
    onSuccess: () => {
      toast.success("اتفك الربط");
      setConfirmUnlink(false);
      refresh();
    },
    onError,
  });
  const deleteOld = useMutation({
    mutationFn: api.deleteOldMemories,
    onSuccess: () => {
      toast.success("اتمسحت الذكريات القديمة");
      refresh();
    },
    onError,
  });

  const shareInvite = async () => {
    try {
      const token = await api.inviteLinkToken();
      const url = `${location.origin}/join/${token}`;
      const text = `تعالى نبعت لبعض كل يوم حاجة حلوة 💌`;
      if (navigator.share) await navigator.share({ title: "رسايلنا 💌", text, url }).catch(() => undefined);
      else {
        await navigator.clipboard.writeText(url);
        toast.success("اتنسخ اللينك 📋");
      }
    } catch (e) {
      onError(e);
    }
  };

  if (account.isLoading || !account.data) return <FullScreenSpinner />;
  const { me, partner, incoming, outgoing } = account.data;

  const submitName = (e: FormEvent) => {
    e.preventDefault();
    if (name?.trim()) saveName.mutate(name.trim());
  };

  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-display text-3xl text-stone-800">الحساب</h2>

      {incoming.map((r) => (
        <div key={r.id} className={`${card} border-2 border-brand-300`}>
          <p className="font-bold text-brand-800">{r.from.name} عايز يتربط معاك 💞</p>
          <div className="flex gap-2">
            <button onClick={() => respond.mutate({ id: r.id, accept: true })} className="flex-1 rounded-xl bg-brand-600 py-2 font-bold text-white">
              قبول
            </button>
            <button onClick={() => respond.mutate({ id: r.id, accept: false })} className="rounded-xl px-4 py-2 text-stone-500">
              رفض
            </button>
          </div>
        </div>
      ))}

      <form onSubmit={submitName} className={card}>
        <label className="text-sm font-bold text-stone-500" htmlFor="my-name">اسمك (بيظهر للي معاك)</label>
        <div className="flex gap-2">
          <input id="my-name" maxLength={40} value={name ?? me.name} onChange={(e) => setName(e.target.value)} className={input} />
          {name !== null && name.trim() !== me.name && (
            <button className="rounded-xl bg-brand-600 px-4 font-bold text-white">حفظ</button>
          )}
        </div>
      </form>

      {partner ? (
        <div className={card}>
          <p className="text-lg">
            انت مربوط مع <span className="font-bold text-brand-700">{partner.name}</span> 💞
          </p>
          {!confirmUnlink ? (
            <button onClick={() => setConfirmUnlink(true)} className="self-start text-sm text-stone-400 underline">
              فك الربط
            </button>
          ) : (
            <div className="flex flex-col gap-3 rounded-2xl bg-stone-50 p-4 text-sm">
              <p className="font-bold">متأكد إنك عايز تفك الربط مع {partner.name}؟</p>
              <p className="text-stone-500">الكروت اللي لسه متفتحتش هترجع للطابور بتاعكم.</p>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={deleteMemories} onChange={(e) => setDeleteMemories(e.target.checked)} />
                امسح الذكريات من عندي كمان
              </label>
              <div className="flex gap-2">
                <button onClick={() => unlink.mutate()} disabled={unlink.isPending} className="rounded-xl bg-stone-800 px-4 py-2 font-bold text-white">
                  أيوه فك الربط
                </button>
                <button onClick={() => setConfirmUnlink(false)} className="rounded-xl px-4 py-2 text-stone-500">
                  لأ
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className={card}>
            <p className="font-bold">اتربط باللي بتحبه 💞</p>
            <p className="text-sm text-stone-500">ابعتله لينك الدعوة، أو اكتب الكود بتاعه. ولما يقبل تبدأوا.</p>
            <button onClick={shareInvite} className="rounded-2xl bg-brand-600 py-3 font-bold text-white">
              ابعت لينك دعوة 🔗
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (code.trim()) sendCode.mutate(code.trim());
              }}
              className="flex gap-2"
            >
              <input dir="ltr" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="كود الشخص" aria-label="كود الشخص" maxLength={6} className={`${input} text-center font-mono tracking-widest`} />
              <button disabled={!code.trim() || sendCode.isPending} className="rounded-xl bg-brand-600 px-4 font-bold text-white disabled:opacity-40">
                ابعت طلب
              </button>
            </form>
          </div>

          {outgoing.map((r) => (
            <div key={r.id} className="flex items-center justify-between rounded-2xl bg-white px-4 py-3 text-sm shadow-sm">
              <span>⏳ مستني {r.to.name} يقبل</span>
              <button onClick={() => cancel.mutate(r.id)} className="text-stone-400 underline">إلغاء</button>
            </div>
          ))}

          <ConfirmButton
            onConfirm={() => deleteOld.mutate()}
            confirmText="متأكد؟ مش هترجع تاني"
            className="self-start text-xs text-stone-400 underline"
          >
            امسح ذكرياتي القديمة
          </ConfirmButton>
        </>
      )}

      <div className={card}>
        <p className="text-sm text-stone-500">الكود بتاعك (اديه للي عايز يتربط معاك)</p>
        <button
          type="button"
          onClick={() => navigator.clipboard?.writeText(me.code).then(() => toast.success("اتنسخ 📋"))}
          className="self-start rounded-xl bg-stone-100 px-4 py-2 font-mono text-2xl tracking-[0.3em] text-stone-800"
          dir="ltr"
        >
          {me.code}
        </button>
      </div>

      <button onClick={signOut} className="self-center text-sm text-stone-400 underline">تسجيل خروج</button>
    </div>
  );
}
