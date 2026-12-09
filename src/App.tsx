import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { ReceiverGate } from "./components/ReceiverGate";
import { Today } from "./pages/receiver/Today";
import { Archive } from "./pages/receiver/Archive";
import { SenderPage } from "./pages/sender/SenderPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/sender" element={<Layout role="sender"><SenderPage /></Layout>} />
        <Route path="/" element={<ReceiverGate><Layout role="receiver"><Today /></Layout></ReceiverGate>} />
        <Route path="/archive" element={<ReceiverGate><Layout role="receiver"><Archive /></Layout></ReceiverGate>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
