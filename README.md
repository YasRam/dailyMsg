# رسالة اليوم 💌

موقع (PWA) لشخصين، **من غير أكونتات**:

- **الراسل** ← `/sender`: بيكتب رسايل (بتاريخ أو من غير)، وبيفعّل «رسالة زيادة» بإيده.
- **المستقبل** ← `/`: بيخربش كارت واحد كل يوم، ويقدر يرجع للأرشيف.

الجداول مقفولة على الـ API، وكل حاجة بتعدّي من RPCs. كل صفحة بتشترك في الإشعارات بدورها (sender / receiver).

**Stack:** React 19 + Vite + Tailwind v4 + vite-plugin-pwa · Supabase (Postgres + RLS + RPC + Edge Functions + pg_cron) · Web Push.

---

## إزاي الموقع شغال

| القاعدة | التنفيذ |
|---|---|
| كارت واحد في اليوم (بتوقيت القاهرة) | `get_today()` + unique index على `reveals(reveal_date) where kind='daily'` |
| الرسالة اللي ليها تاريخ تظهر في يومها | `next_message_id()` بيقدّم الرسايل اللي تاريخها النهارده أو عدّى |
| الرسالة اللي ملهاش تاريخ تظهر في الأيام الفاضية | طابور FIFO |
| لو المستقبل مفتحش الكارت، يتأجل لبكرة | الكارت اللي ماتفتحش بيترحّل لتاريخ النهارده |
| لو الطابور فاضي | بتظهر رسالة «صباح الخير» افتراضية، ولو الراسل ضاف رسالة قبل ما الكارت يتفتح بتتبدّل بيها |
| مفيش طريقة يشوف بيها الرسالة قبل ما يخربش | جدول `messages` مقفول، والنص بيوصل من `open_reveal()` أول ما يبدأ يخربش |
| الرسالة الزيادة | الراسل يعمل `grant_bonus()`، فيظهر للمستقبل زرار، ولما يدوس بيتعمل `claim_bonus()`. الرسالة الزيادة بتتاخد من الطابور اللي من غير تاريخ بس |
| الراسل مايقدرش يعدّل رسالة اتفتحت | `save_message()` / `delete_message()` بيرفضوا |

**الإشعارات:**

- الراسل: كل يوم الساعة 9 بالليل يجيله تذكير، وبيقوله لو مفيش رسالة جاهزة لبكرة. وبيجيله إشعار لما المستقبل يفتح رسالة.
- المستقبل: كل يوم الساعة 8 الصبح يجيله «رسالتك النهارده وصلت»، وبيجيله إشعار لما الراسل يفعّل رسالة زيادة.

---

## خطوات التشغيل

### 1) Supabase
1. اعمل مشروع جديد على supabase.com.
2. اربط المشروع:
   ```bash
   npx supabase login
   npx supabase init            # لو مفيش config.toml
   npx supabase link --project-ref <project-ref>
   ```
3. قبل الـ cron migration، خزّن السيكرتس في Vault من **SQL Editor**:
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
   select vault.create_secret('<random-long-string>', 'cron_secret');
   ```
4. ارفع الـ migrations:
   ```bash
   npx supabase db push
   ```

### 2) مفاتيح Web Push
```bash
npx web-push generate-vapid-keys
```

### 3) Edge Function
```bash
npx supabase secrets set \
  VAPID_PUBLIC_KEY=... \
  VAPID_PRIVATE_KEY=... \
  VAPID_SUBJECT=mailto:you@example.com \
  CRON_SECRET=<نفس قيمة cron_secret> \
  APP_URL=https://your-app.vercel.app \
  SENDER_REMINDER_HOUR=21 \
  RECEIVER_NOTIFY_HOUR=8

npx supabase functions deploy push --no-verify-jwt
# (or deploy from Dashboard → Edge Functions, then turn OFF "Verify JWT" in its Settings)
```
> `--no-verify-jwt` مطلوب عشان الـ cron بينادي الفانكشن من غير JWT. الفانكشن بتعمل التحقق بنفسها: بتشيك على `x-cron-secret` لنداءات الـ cron، وعلى `auth.getUser` لنداءات اليوزرز.

تجربة الإشعار فوراً:
```bash
curl -X POST https://<project-ref>.supabase.co/functions/v1/push \
  -H "Content-Type: application/json" -H "x-cron-secret: <CRON_SECRET>" \
  -d '{"event":"tick","force":"receiver"}'
```

### 4) الفرونت
```bash
cp .env.example .env    # واملا القيم
npm install
npm run dev
```
الرفع على Vercel: اربط الريبو، وحط نفس متغيرات `VITE_*`. ملف `vercel.json` جاهز للـ SPA routing.

### 5) على الموبايل
- **أندرويد (Chrome):** افتح الموقع ودوس «فعّل الإشعارات».
- كل صفحة تتثبّت كتطبيق لوحدها: `/` للمستقبل، و`/sender` للراسل (بـ manifest منفصل).

---

## هيكل الملفات
```
supabase/
  migrations/…_init.sql     جداول + RLS + RPCs (كل اللوجيك هنا)
  migrations/…_cron.sql     pg_cron كل ساعة ← edge function
  functions/push/index.ts   Web Push (tick / message_opened / bonus_granted)
src/
  sw.ts                     Service worker (precache + push + notificationclick)
  lib/api.ts                RPC wrappers + types
  lib/push.ts               subscribe / unsubscribe
  components/ScratchCard.tsx  كارت الخربشة (Canvas, destination-out)
  components/RevealableCard.tsx
  pages/receiver/Today.tsx, Archive.tsx
  pages/sender/Messages.tsx, MessageForm.tsx
```

## تخصيصات سريعة
- **نص صباح الخير الافتراضي:** في `create_fallback_message()` جوه الـ init migration.
- **مواعيد الإشعارات:** من `SENDER_REMINDER_HOUR` و`RECEIVER_NOTIFY_HOUR` بتوقيت القاهرة. الـ cron بيشتغل كل ساعة، فتغيير التوقيت الصيفي مش بيأثر.
- **نسبة الخربشة اللي بعدها الكارت يتفتح:** `threshold` في `ScratchCard`، والافتراضي 30%.

---

## التيستات

| الأمر | بيختبر إيه |
|---|---|
| `npm test` | منطق صغير: تقسيم الرسايل/اللينكات، لينكات YouTube، التواريخ (Vitest) |
| `npm run test:e2e` | الموقع في متصفح حقيقي (موبايل أندرويد + كمبيوتر) مع داتا وهمية: الخربشة باللمس، تشغيل الفيديو بعد الخربشة، بوابة الإشعارات، جملة الصبح بعد الريفرش، الكومنتات، ذكرياتنا، الإضافة/التأكيد/المعاينة/المسح/إعادة القفل (Playwright) |
| `npm run test:db` | منطق الداتابيز على Postgres فاضي: كارت اليوم، الترحيل، الافتراضية، نفس التاريخ، الترتيب، الزيادة، جملة الصبح، الأمان، المواعيد |

- أول مرة: `npx playwright install chromium`
- `test:db` محتاج `DATABASE_URL` لداتابيز **فاضية** (مش مشروع Supabase الحقيقي — بيمسح الجداول):
  ```bash
  docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:16
  DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres npm run test:db
  ```
- على GitHub: كل push على `main` بيشغّل التلاتة تلقائي (`.github/workflows/tests.yml`).

---

## نسخة الحسابات (branch `accounts`) — https://rasayelna.vercel.app

نسخة منفصلة لأي اتنين: تسجيل دخول (جوجل أو إيميل وباسورد، من غير أي إيميلات)، ربط بشخص واحد
بلينك دعوة أو بكوده + قبول، وكل واحد يبعت للتاني من أقسامه هو. «مواعيدنا» و«ذكرياتنا» مشتركين،
والاتنين يعلّقوا على أي كارت.

- **الداتا:** schema لوحدها `couples` في نفس مشروع Supabase (`supabase/migrations/20261226100000_couples.sql`).
  موقع سارة (schema `public`) مش بيتلمس. الـ schema لازم تبقى في Data API → Exposed schemas.
- **الإشعارات:** edge function `couples-push` (verify JWT مقفول، بتتأكد من المستخدم بنفسها) + cron
  `couples-push-tick` كل ربع ساعة. secret: `COUPLES_APP_URL`.
- **Vercel:** مشروع `rasayelna`، الـ production branch = `accounts`.
- **Auth:** Sign-ups مفتوحة، Confirm email مقفول. لجوجل: OAuth client من Google Cloud، و redirect
  `https://tdqourghmnsxzonscgmy.supabase.co/auth/v1/callback`.
- **اختبارات:** `tests/db/couples.sql` (ربط، خصوصية، فك الربط) و `tests/e2e/accounts.spec.ts`.
