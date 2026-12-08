import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { Today } from "./pages/receiver/Today";
import { Archive } from "./pages/receiver/Archive";
import { SenderPage } from "./pages/sender/SenderPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/sender" element={<Layout role="sender"><SenderPage /></Layout>} />
        <Route path="/" element={<Layout role="receiver"><Today /></Layout>} />
        <Route path="/archive" element={<Layout role="receiver"><Archive /></Layout>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
