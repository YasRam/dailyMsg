import { useEffect, useState } from "react";

/** "إزاي التطبيق شغال؟" — every option, in plain words. */
type Page = "/" | "/archive" | "/send" | "/account";
const SECTIONS: { emoji: string; title: string; pages: Page[]; lines: string[] }[] = [
  {
    emoji: "💞",
    title: "الربط",
    pages: ["/account"],
    lines: [
      "من «الحساب» ابعت لينك دعوة على واتساب، أو اكتب كود الشخص التاني.",
      "التاني يدوس «قبول» وتبدأوا. كل واحد مربوط بشخص واحد بس.",
      "تقدر تجهّز كروت قبل الربط، وهتبدأ توصل أول ما تتربطوا.",
    ],
  },
  {
    emoji: "✍️",
    title: "ابعت",
    pages: ["/send"],
    lines: [
      "اختار القسم واكتب الرسالة أو حط لينك أو صورة، ودوس «ضيف».",
      "«واحدة» = كل اللي كتبته كارت واحد. «كذا واحدة» = كل سطر (أو كل فقرة) كارت.",
      "من غير تاريخ = بيدخل الطابور ويطلع كارت كل يوم بالترتيب (تقدر تسحب وترتّب).",
      "بتاريخ = بيظهر في اليوم ده. «يوم ورا يوم» يوزّعهم على أيام ورا بعض.",
      "«⚡ اعرضها دلوقتي» = تظهر حالاً من غير ما تستنى ميعادها.",
      "«↩️ تتخربش تاني» = الكارت اللي اتفتح يرجع مقفول.",
      "«👀 معاينة» = تشوف الكارت زي ما هيظهر عند التاني.",
      "لو حطيت حاجة متكررة هيظهرلك تنبيه، وتقدر تضيفها عادي أو تشيلها.",
    ],
  },
  {
    emoji: "🗂️",
    title: "الأقسام",
    pages: ["/send"],
    lines: [
      "كارت يتخربش: يظهر في «النهارده» ويتخربش عشان يتفتح.",
      "إشعار: الجملة بتوصل إشعار في الميعاد من غير خربشة (زي جملة الصبح).",
      "جملة ثابتة: بتظهر تحت في صفحة التاني، جملة كل يوم.",
      "لكل قسم ميعاد بيظهر فيه (العادي ١٢ الظهر، والإشعار ١٠ الصبح)، وعنوان تكتبه فوق الكارت.",
      "تقدر تعمل قسم جديد، أو توقّف قسم، أو تمسحه. لما تمسح قسم، اللي اتشاف منه بيفضل في ذكرياتنا.",
      "«🎁 زيادة» = تدي التاني كارت زيادة من القسم يفتحه وقت ما يحب.",
    ],
  },
  {
    emoji: "🔗",
    title: "الشير من يوتيوب وفيسبوك وتيك توك",
    pages: ["/send"],
    lines: [
      "سطّب التطبيق على الموبايل من كروم (⋮ ← تثبيت التطبيق).",
      "من أي تطبيق دوس «مشاركة» ← «المزيد» ← «رسايلنا»، واختار القسم.",
      "العنوان والصورة بيتجابوا لوحدهم لما يكونوا متاحين.",
    ],
  },
  {
    emoji: "💌",
    title: "النهارده",
    pages: ["/"],
    lines: [
      "هنا اللي اتبعتلك النهارده. خربش الكارت عشان تشوفه.",
      "قبل ميعاد كروت النهارده بتفضل شايف كروت امبارح.",
      "تحت الكارت تقدر تعلّق، والتاني بيوصله إشعار.",
    ],
  },
  {
    emoji: "🤍",
    title: "ذكرياتنا",
    pages: ["/archive"],
    lines: [
      "كل يوم وكل اللي اتبعت فيه منكم انتو الاتنين.",
      "«🤍 عجبتني» على اللي اتبعتلك، والفلتر «❤️ المفضلة» يجمعهم.",
      "الاتنين يقدروا يعلّقوا على أي كارت.",
    ],
  },
  {
    emoji: "📅",
    title: "مواعيدنا",
    pages: ["/send"],
    lines: [
      "المناسبات المهمة مشتركة بينكم، وأي حد فيكم يضيف أو يعدّل.",
      "العد التنازلي والتذكير بيبدأوا قبلها بالمدة اللي تختارها (العادي ١٠ أيام)، وكمان يوم المناسبة.",
    ],
  },
  {
    emoji: "🔔",
    title: "الإشعارات",
    pages: ["/"],
    lines: [
      "فعّل الإشعارات عشان يوصلك اللي اتبعتلك، ولما التاني يفتح أو يعلّق، والتذكيرات.",
      "بالليل بيجيلك تذكير لو بكرة ناقصه حاجات في أقسامك.",
    ],
  },
  {
    emoji: "✂️",
    title: "فك الربط",
    pages: ["/account"],
    lines: [
      "من «الحساب». الكروت اللي لسه متفتحتش بترجع للطابور.",
      "الذكريات بتفضل محفوظة، إلا لو اخترت تمسحها من عندك.",
    ],
  },
];

const PAGES: Page[] = ["/", "/archive", "/send", "/account"];
const seenKey = (page: Page) => `guide-seen:${page}`;

function wasSeen(page: Page) {
  try {
    return localStorage.getItem(seenKey(page)) === "1";
  } catch {
    return true; // no storage → don't keep popping up
  }
}
function markSeen(page: Page) {
  try {
    localStorage.setItem(seenKey(page), "1");
  } catch {
    /* ignore */
  }
}

/**
 * ؟ in the header. The first visit to each page opens that page's guide by itself;
 * from the button you can replay this page's guide, or the whole guide from the start.
 */
export function GuideButton({ pathname }: { pathname: string }) {
  const page: Page = PAGES.includes(pathname as Page) ? (pathname as Page) : "/";
  const [mode, setMode] = useState<"page" | "all" | null>(null);

  useEffect(() => {
    if (!wasSeen(page)) setMode("page");
  }, [page]);

  const close = () => {
    markSeen(page);
    setMode(null);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setMode("page")}
        aria-label="إزاي التطبيق شغال؟"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-brand-200 bg-white text-lg font-bold text-brand-700 hover:bg-brand-50"
      >
        ؟
      </button>
      {mode && (
        <GuideDialog
          key={mode + page}
          steps={mode === "all" ? SECTIONS : SECTIONS.filter((s) => s.pages.includes(page))}
          isAll={mode === "all"}
          onAll={() => setMode("all")}
          onClose={close}
        />
      )}
    </>
  );
}

function GuideDialog({
  steps,
  isAll,
  onAll,
  onClose,
}: {
  steps: typeof SECTIONS;
  isAll: boolean;
  onAll: () => void;
  onClose: () => void;
}) {
  const [i, setI] = useState(0);
  const step = steps[i];
  const last = i === steps.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="إزاي التطبيق شغال؟"
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-xl animate-rise flex-col gap-4 overflow-y-auto rounded-t-[28px] bg-white p-6 sm:rounded-[28px]"
      >
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-stone-400">
            {isAll ? "الدليل كله" : "دليل الصفحة دي"} · {(i + 1).toLocaleString("ar-EG")} من {steps.length.toLocaleString("ar-EG")}
          </p>
          <button type="button" onClick={onClose} className="text-2xl text-stone-400" aria-label="إغلاق">
            ×
          </button>
        </div>

        <section key={step.title} className="flex animate-rise flex-col gap-2">
          <h2 className="font-display text-3xl text-brand-700">
            {step.emoji} {step.title}
          </h2>
          <ul className="flex list-disc flex-col gap-1.5 ps-5 leading-relaxed text-stone-600">
            {step.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>

        <div className="flex justify-center gap-1.5" aria-hidden>
          {steps.map((s, n) => (
            <span key={s.title} className={`h-1.5 rounded-full transition-all ${n === i ? "w-5 bg-brand-600" : "w-1.5 bg-brand-200"}`} />
          ))}
        </div>

        <div className="flex gap-2">
          {i > 0 && (
            <button type="button" onClick={() => setI(i - 1)} className="rounded-2xl px-4 py-3 font-bold text-stone-500">
              السابق
            </button>
          )}
          <button
            type="button"
            onClick={() => (last ? onClose() : setI(i + 1))}
            className="flex-1 rounded-2xl bg-brand-600 py-3 font-bold text-white"
          >
            {last ? "تمام 👍" : "التالي"}
          </button>
        </div>

        <p className="text-center text-xs text-stone-400">
          رسايلنا من{" "}
          <a href="https://tutelalabs.ai/" target="_blank" rel="noreferrer" className="underline">
            Tutela Labs
          </a>
        </p>

        {!isAll && (
          <button type="button" onClick={onAll} className="self-center text-sm text-brand-700 underline">
            شغّل الدليل كله من الأول
          </button>
        )}
      </div>
    </div>
  );
}
