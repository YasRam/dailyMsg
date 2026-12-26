import { Link } from "react-router";
import { useAccount } from "../../lib/account";
import { useState } from "react";
import { ItemsTab } from "./ItemsTab";
import { CategoriesTab } from "./CategoriesTab";
import { EventsTab } from "./EventsTab";
import { Memories } from "../../components/Memories";

const TABS = [
  { id: "items", label: "الكروت 💌" },
  { id: "categories", label: "الأقسام 🗂️" },
  { id: "events", label: "مواعيدنا 📅" },
  { id: "memories", label: "ذكرياتنا 🤍" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function SenderPage() {
  // a notification tap opens /sender?memory=<reveal id> → that card in ذكرياتنا
  const [focusId] = useState(() => {
    const id = Number(new URLSearchParams(location.search).get("memory"));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [tab, setTab] = useState<TabId>(focusId ? "memories" : "items");

  const account = useAccount();
  return (
    <>
      {account.data && !account.data.partner && (
        <p className="rounded-2xl border border-dashed border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-800">
          لسه مش مربوط بحد — جهّز اللي عايزه، وهيبدأ يوصل أول ما تتربطوا.{" "}
          <Link to="/account" className="font-bold underline">اتربط</Link>
        </p>
      )}
      <div role="tablist" className="grid grid-cols-4 gap-1 rounded-2xl bg-white p-1 shadow-sm">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-xl py-2 text-xs font-bold sm:text-sm transition ${
              tab === t.id ? "bg-brand-600 text-white" : "text-stone-500 hover:bg-brand-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "items" && <ItemsTab />}
      {tab === "categories" && <CategoriesTab />}
      {tab === "events" && <EventsTab />}
      {tab === "memories" && <Memories role="sender" focusId={focusId} />}
    </>
  );
}
