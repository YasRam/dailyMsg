import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from "react-router";
import { Layout } from "./components/Layout";
import { AuthGate } from "./components/AuthGate";
import { Today } from "./pages/receiver/Today";
import { Memories } from "./components/Memories";
import { SenderPage } from "./pages/sender/SenderPage";
import { Account } from "./pages/account/Account";
import { Join } from "./pages/account/Join";

/** ذكرياتنا; ?memory=<id> (from a notification) opens and highlights that card */
function Archive() {
  const [params] = useSearchParams();
  const id = Number(params.get("memory"));
  return <Memories role="receiver" focusId={Number.isInteger(id) && id > 0 ? id : null} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/join/:token" element={<Join />} />
        <Route path="/" element={<AuthGate><Layout role="receiver"><Today /></Layout></AuthGate>} />
        <Route path="/archive" element={<AuthGate><Layout role="receiver"><Archive /></Layout></AuthGate>} />
        <Route path="/send" element={<AuthGate><Layout role="sender"><SenderPage /></Layout></AuthGate>} />
        <Route path="/account" element={<AuthGate><Layout role="receiver"><Account /></Layout></AuthGate>} />
        <Route path="/sender" element={<Navigate to="/send" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
