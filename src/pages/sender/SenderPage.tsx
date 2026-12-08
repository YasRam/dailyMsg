import { useState } from "react";
import { ItemsTab } from "./ItemsTab";
import { CategoriesTab } from "./CategoriesTab";
import { EventsTab } from "./EventsTab";

const TABS = [
  { id: "items", label: "الكروت 💌" },
  { id: "categories", label: "الأقسام 🗂️" },
  { id: "events", label: "مواعيدنا 📅" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function SenderPage() {
  const [tab, setTab] = useState<TabId>("items");

  return (
    <>
      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-sm">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-xl py-2 text-sm font-bold transition ${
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
    </>
  );
}
