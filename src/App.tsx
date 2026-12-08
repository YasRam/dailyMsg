import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { useAuth } from "./hooks/useAuth";
import { Layout, FullScreenSpinner } from "./components/Layout";
import { Login } from "./pages/Login";
import { Today } from "./pages/receiver/Today";
import { Archive } from "./pages/receiver/Archive";
import { Messages } from "./pages/sender/Messages";
import { supabase } from "./lib/supabase";

export default function App() {
  const { loading, session, profile } = useAuth();

  if (loading) return <FullScreenSpinner />;
  if (!session) return <Login />;

  if (!profile) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="flex flex-col gap-3">
          <p>الحساب ده مش متربط بدور (راسل / مستقبل).</p>
          <button className="text-brand-700 underline" onClick={() => supabase.auth.signOut()}>
            خروج
          </button>
        </div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Layout profile={profile}>
        <Routes>
          {profile.role === "sender" ? (
            <>
              <Route path="/sender" element={<Messages />} />
              <Route path="*" element={<Navigate to="/sender" replace />} />
            </>
          ) : (
            <>
              <Route path="/" element={<Today />} />
              <Route path="/archive" element={<Archive />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </>
          )}
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}
