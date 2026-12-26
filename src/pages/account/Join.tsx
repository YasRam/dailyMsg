import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { api, errorText, notify } from "../../lib/api";
import { useAccount, useSession } from "../../lib/account";
import { FullScreenSpinner } from "../../components/Layout";
import { Login } from "./Login";

/** /join/:token — an invite link. Shows who invited you, sign in, then accept. */
export function Join() {
  const { token = "" } = useParams();
  const session = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const info = useQuery({ queryKey: ["invite", token], queryFn: () => api.inviteInfo(token) });
  const account = useAccount(!!session);

  const accept = useMutation({
    mutationFn: () => api.acceptInvite(token),
    onSuccess: async (r) => {
      notify("pair_accepted");
      toast.success(`اتربطت مع ${r.partner.name} 💞`);
      await queryClient.invalidateQueries();
      navigate("/", { replace: true });
    },
    onError: (e) => toast.error(errorText(e)),
  });

  if (session === undefined || info.isLoading) return <FullScreenSpinner />;
  const inviter = info.data?.from.name;
  if (!session) return <Login returnTo={`/join/${token}`} invitedBy={inviter} />;
  if (account.isLoading) return <FullScreenSpinner />;
  if (account.data?.partner) return <Navigate to="/" replace />;

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-5 px-6 text-center">
      <span className="text-6xl">💞</span>
      {!info.data ? (
        <>
          <p className="font-display text-2xl text-stone-700">اللينك ده اتستخدم أو اتلغى</p>
          <button onClick={() => navigate("/account")} className="rounded-2xl bg-brand-600 py-3 font-bold text-white">
            روح للحساب
          </button>
        </>
      ) : !info.data.available ? (
        <p className="font-display text-2xl text-stone-700">{inviter} مربوط بحد تاني دلوقتي</p>
      ) : (
        <>
          <p className="font-display text-3xl text-stone-800">{inviter} عايز يتربط معاك</p>
          <p className="text-stone-500">بعد الربط تقدروا تبعتوا لبعض، وتشوفوا ذكرياتكم ومواعيدكم مع بعض.</p>
          <button
            disabled={accept.isPending}
            onClick={() => accept.mutate()}
            className="rounded-2xl bg-brand-600 py-3 text-lg font-bold text-white disabled:opacity-50"
          >
            قبول 💞
          </button>
        </>
      )}
    </div>
  );
}
