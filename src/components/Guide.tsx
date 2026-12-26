import { useEffect, useState } from "react";

/** "إزاي التطبيق شغال؟" — every option, in plain words. */
const SECTIONS: { emoji: string; title: string; lines: string[] }[] = [
  {
    emoji: "💞",
    title: "الربط",
    lines: [
      "من «الحساب» ابعت لينك دعوة على واتساب، أو اكتب كود الشخص التاني.",
      "التاني يدوس «قبول» وتبدأوا. كل واحد مربوط بشخص واحد بس.",
      "تقدر تجهّز كروت قبل الربط، وهتبدأ توصل أول ما تتربطوا.",
    ],
  },
  {
    emoji: "✍️",
    title: "ابعت",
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
    lines: [
      "سطّب التطبيق على الموبايل من كروم (⋮ ← تثبيت التطبيق).",
      "من أي تطبيق دوس «مشاركة» ← «المزيد» ← «رسايلنا»، واختار القسم.",
      "العنوان والصورة بيتجابوا لوحدهم لما يكونوا متاحين.",
    ],
  },
  {
    emoji: "💌",
    title: "النهارده",
    lines: [
      "هنا اللي اتبعتلك النهارده. خربش الكارت عشان تشوفه.",
      "قبل ميعاد كروت النهارده بتفضل شايف كروت امبارح.",
      "تحت الكارت تقدر تعلّق، والتاني بيوصله إشعار.",
    ],
  },
  {
    emoji: "🤍",
    title: "ذكرياتنا",
    lines: [
      "كل يوم وكل اللي اتبعت فيه منكم انتو الاتنين.",
      "«🤍 عجبتني» على اللي اتبعتلك، والفلتر «❤️ المفضلة» يجمعهم.",
      "الاتنين يقدروا يعلّقوا على أي كارت.",
    ],
  },
  {
    emoji: "📅",
    title: "مواعيدنا",
    lines: [
      "المناسبات المهمة مشتركة بينكم، وأي حد فيكم يضيف أو يعدّل.",
      "العد التنازلي والتذكير بيبدأوا قبلها بالمدة اللي تختارها (العادي ١٠ أيام)، وكمان يوم المناسبة.",
    ],
  },
  {
    emoji: "🔔",
    title: "الإشعارات",
    lines: [
      "فعّل الإشعارات عشان يوصلك اللي اتبعتلك، ولما التاني يفتح أو يعلّق، والتذكيرات.",
      "بالليل بيجيلك تذكير لو بكرة ناقصه حاجات في أقسامك.",
    ],
  },
  {
    emoji: "✂️",
    title: "فك الربط",
    lines: [
      "من «الحساب». الكروت اللي لسه متفتحتش بترجع للطابور.",
      "الذكريات بتفضل محفوظة، إلا لو اخترت تمسحها من عندك.",
    ],
  },
];

export function GuideButton() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="إزاي التطبيق شغال؟"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-brand-200 bg-white text-lg font-bold text-brand-700 hover:bg-brand-50"
      >
        ؟
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="إزاي التطبيق شغال؟"
          className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 sm:items-center"
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88dvh] w-full max-w-xl animate-rise flex-col gap-4 overflow-y-auto rounded-t-[28px] bg-white p-6 sm:rounded-[28px]"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-3xl text-brand-700">إزاي التطبيق شغال؟</h2>
              <button type="button" onClick={() => setOpen(false)} className="text-2xl text-stone-400" aria-label="إغلاق">
                ×
              </button>
            </div>
            {SECTIONS.map((s) => (
              <section key={s.title} className="flex flex-col gap-1.5">
                <h3 className="font-bold text-stone-800">
                  {s.emoji} {s.title}
                </h3>
                <ul className="flex list-disc flex-col gap-1 ps-5 text-sm leading-relaxed text-stone-600">
                  {s.lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </section>
            ))}
            <button type="button" onClick={() => setOpen(false)} className="rounded-2xl bg-brand-600 py-3 font-bold text-white">
              تمام 👍
            </button>
          </div>
        </div>
      )}
    </>
  );
}
