/** The partner's name (live binding: set once the account is loaded). */
export let RECEIVER_NAME = "شريكك";

export function setPartnerName(name: string | null | undefined) {
  RECEIVER_NAME = name?.trim() || "شريكك";
}

/** Home-screen name; the in-app title becomes the partner's name. */
export const APP_NAME = "رسايلنا 💌";

/** Shown at the top when the sender hasn't added any "banner" sentences yet. */
export const DEFAULT_QUOTES = [
  "وجودك بيخلّي أي يوم عادي يبقى أحلى يوم.",
  "ضحكتك هي أحلى حاجة بتحصل في يومي.",
  "مهما اليوم كان طويل، كفاية إنه هيخلص بكلامنا.",
  "إنتِ مش بس حد بحبه، إنتِ المكان اللي بيريّحني.",
  "كل حاجة حلوة بشوفها بتفكّرني بيكي.",
  "لو الدنيا كلها زحمة، إنتِ الهدوء اللي فيها.",
  "أنا محظوظ إني بعرف أبعتلك صباح الخير كل يوم.",
  "إنتِ أحلى صدفة وأحسن اختيار.",
  "قلبي بيعرف يوصلك حتى لو الكلام ماعرفش.",
  "كل يوم بكتشف فيكي حاجة جديدة أحبها.",
  "مع بعض، حتى الأيام الصعبة بتعدّي أسهل.",
  "إنتِ السبب إن الصبح بقى حاجة مستنيها.",
];
