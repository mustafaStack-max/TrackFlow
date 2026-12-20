# خطة مهام PWA — فرع feature/pwa-offline

> مصدر الخطة: `upload/TrackFlow_Offline_PWA_Plan.pdf` (وثيقة v1.0 — 2026-12-20).
> هذه الوثيقة تحوّل الخطة إلى مهام تنفيذية داخل الفرع المستقل. **لا دمج مع main** إلا بعد
> إنهاء كل المهام واعتماد المستخدم (بوابة المرحلة 5 في الخطة).

## حالة الإنجاز — 2026-12-20

المهام 1–4 مكتملة على الفرع (كل مهمة: اختبارات + commit منفصل):

| المهمة | Commit | اختبارات |
|---|---|---|
| 1. قشرة PWA قابلة للتثبيت | `3e95f05` | 6/6 node --test + جناح Laravel |
| 2. قاعدة Dexie + Outbox | `43c4ade` | 7/7 node --test |
| 3. كتابة أوفلاين + «زامن الآن» | `5e0cd19` | 6/6 node --test |
| 4. /api/sync + idempotency + توكن | `739c996` | 11 اختبار Laravel + 6/6 JS |

الجناح الكامل بعد المهمة 4: **205 اختبارات / 650 تأكيدًا خضراء** (الخط الأساس 194/611)،
و`npm run build` أخضر. المرحلة 5 (شاشة تعارضات + صقل) مؤجلة عمدًا — تحتاج تجربة هاتف
حقيقي بجانب المستخدم.

## خط الأساس (قبل البدء)

- فرع منقول من `135afec` — جناح الاختبارات: **194 اختبارًا / 611 تأكيدًا خضراء**.
- `vite-plugin-pwa 2.0.0` + `dexie 4.4.7` مثبتان في package.json.
- PHP 8.3.9 ساكن (`/tmp/php-bin/php`) لتشغيل phpunit في هذه البيئة.

## المهمة 1 — قشرة PWA قابلة للتثبيت (المرحلة 1 من الخطة)

بوابة الخروج: التطبيق يُثبَّت على أندرويد ويفتح ملء الشاشة ويظهر دون شبكة (قراءة «آخر حالة» فقط).

- [x] 1.1 `vite-plugin-pwa` في `vite.config.js`: `registerType: 'prompt'` (سياسة التحديث
      الآمنة — نسخة جديدة تنتظر موافقة المستخدم لا تُفرض في منتصف الاستخدام)، `manifest.webmanifest`
      كامل (اسم عربي، `dir: rtl`، أيقونات 192/512 + maskable، theme من `app.blade.php`).
- [x] 1.2 أيقونات PWA (192/512 + maskable) بألوان الهوية الحالية.
- [x] 1.3 خيار «أضف إلى الشاشة الرئيسية» داخل التطبيق (زر + شرح موجز) — hook
      `usePwaInstall()` يعتمد `beforeinstallprompt` مع سقوط آمن للمتصفحات الداعمة فقط.
- [x] 1.4 شريط «أنت دون اتصال — هذه آخر حالة» يظهر عند `offline` ويختفي عند `online`.
- [x] 1.5 تحقق البناء: `npm run build` يمر ويُصدر manifest + sw، مع حالة SW مخطية في
      بيئة عدم الإفصاح (registerType prompt لا auto).
- [x] 1.6 اختبارات: `node --test` لملف pwa (manifest url/الأيقونات/التسجيل) + إعادة تشغيل
      جناح phpunit كاملاً (صفر كسر).

**Commit 1:** `feat(pwa): installable app shell — manifest+icons+install UI+offline banner`

## المهمة 2 — قاعدة Dexie + طابور Outbox (المرحلة 2 — نصفها الأول)

بوابة الخروج: الجداول الخمسة بأعمدة التشغيل موجودة وقابلة للفحص بـ node --test.

- [x] 2.1 `resources/js/offline/db.js`: قاعدة Dexie بالجداول الخمسة
      (transactions/accounts/categories/goals/budgets) + `outbox`، كل جدول بأعمدة التشغيل
      الأربعة (local_status/client_updated_at/remote_updated_at/op_id) عبر مزيج موحد.
- [x] 2.2 مبادئ الخطة مطبقة: المبالغ نصوص عشرية (لا float)، التواريخ ISO UTC.
- [x] 2.3 `node --test`: إنشاء الجداول، أعمدة التشغيل، كتابة آمنة ضمن معاملة Dexie واحدة
      (صف الكيان pending + أمر Outbox ذري).

**Commit 2:** `feat(offline): Dexie local base + Outbox queue with operational columns`

## المهمة 3 — كتابة أوفلاين للمعاملات + «زامن الآن» يدوي (المرحلة 2 — نصفها الثاني)

بوابة الخروج: سيناريو الطائرة نصف آلي — تسجيل معاملات بلا شبكة، دفعة يدوية، كلها في الخادم.

- [x] 3.1 طبقة `localFirst`: كتابة المعاملة محليًا (uuid يولد في العميل) عبر Outbox،
      والقراءة محليًا أولًا ثم إعادة تعبئة من الخادم.
- [x] 3.2 شريط حالة المزامنة: عدّاد معلق + زر «زامن الآن» يدوي (متعمّد قبل الأتمتة).
- [x] 3.3 الزر يدفع الدفعة إلى مسار Inertia القائم (نقطة النهاية الحالية) — نسخة مبسرة
      من عقد POST /api/sync تسبق المرحلة 3.
- [x] 3.4 اختبارات `node --test` لمنطق الطابور (ترتيب الأوامر، retry count، موت الدفعة).

**Commit 3:** `feat(offline): offline transaction writes via Outbox + manual sync + status bar`

## المهمة 4 — الخادم: uuid للفئات + POST /api/sync + idempotency (المرحلة 3)

بوابة الخروج: دفعة كاملة داخل معاملة DB واحدة + تكرار op_id = skipped-duplicate.

- [x] 4.1 ترحيلة uuid لجدول الفئات (متطلب سابق مكتشف في الخطة) + تعبئة رجعية.
- [x] 4.2 جدول idempotency + Model SyncOperation.
- [x] 4.3 توكن Sanctum بقدرة `sync` (token abilities) + مسار `POST /api/sync`
      (middleware auth:sanctum + ability) — الرد per-op verdict: applied /
      skipped-duplicate / conflict + changes[] منذ `since`.
- [x] 4.4 Background Sync في Service Worker يستيقظ عند عودة الشبكة + عند فتح التطبيق.
- [x] 4.5 اختبارات Laravel: idempotency، عزل الغريب (استنساخ صرامة
      TransactionOwnershipValidation)، تعارض client_updated_at، since/changes،
      uuid الفئات. + إعادة تشغيل الجناح كاملًا.
- [x] 4.6 إسقاط توكن المزامنة عند تسجيل الخروج (الفصل 7 من الخطة).

**Commit 4:** `feat(sync): /api/sync endpoint + idempotency + category uuid migration`

## المهمة 5 — تعارضات + صقل (المرحلة 3-4) — بعد اعتماد المستخدم للمخرج الحالي

شاشة تعارضات + stale-while-revalidate للقراءة + سياسة تحديث آمنة عند إغلاق الصفحات +
تقليل حجم الأصول. **مؤجلة عمداً: هذه تحتاج تجربة هاتف حقيقي بجانب المستخدم.**

## قواعد العمل داخل الفرع

1. كل مهمة: تنفيذ → اختبارات → commit منفصل وصفي. لا دمج مع main إطلاقاً في هذا الفرع.
2. جناح phpunit كامل قبل كل commit (خط الأساس 194/611 لا ينكسر).
3. npm run build يمر قبل كل commit يلمس الواجهة.
4. أي انحراف عن الخطة يُسجَّل هنا أولاً ثم يُنفَّذ.
