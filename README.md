# استوديو الأنمي — Anime Studio (Antigravity Package)

برنامج مستقل لصنع مقاطع أنمي: وضع سريع ووضع استوديو، معالج قصة من ٦ خطوات،
شخصيات يدرجها المشغّل فقط (وصف أو صورة ← ٤ أوراق مرجعية مرشحة للاختيار قبل الحفظ)،
طلبات توليد مشاهد تنسخ ملفات الشخصيات المختارة داخلها، ومقاطع نهائية قابلة
للحفظ على الجهاز والمشاركة/النشر.

A standalone anime clip-making studio: Quick mode + Studio mode, a 6-step
story-to-clip wizard, operator-entered characters only (description or photo →
4 reference-sheet candidates previewed and chosen before saving), scene
generation requests that copy the selected character files into the request,
and finished clips that can be saved to the device and shared/published.

## الفتح في Antigravity — Open in Antigravity

1. فك ضغط الملف `anime-studio-antigravity.zip`.
2. في Antigravity: **File → Open Folder** واختر مجلد `anime-studio-antigravity`.
3. اقرأ `AGENTS.md` (و`GEMINI.md`) — فيهما قواعد المشروع الملزمة لوكلاء Antigravity.
4. شغّل التطبيق كما في الأسفل، ثم اطلب من الوكيل تطوير أي جزء.

1. Unzip `anime-studio-antigravity.zip`.
2. In Antigravity: **File → Open Folder**, choose `anime-studio-antigravity`.
3. Read `AGENTS.md` (and `GEMINI.md`) — the binding project rules for agents.
4. Run the app as below, then ask the agent to extend any part.

## التشغيل — Run

لا توجد خطوة بناء. أي خادم ملفات ثابت يكفي (مطلوب لعمل وحدات JS وIndexedDB):

No build step. Any static file server works (needed for JS modules/IndexedDB):

```bash
cd anime-studio-antigravity
python3 -m http.server 8000
# افتح http://localhost:8000
```

أو: `npx serve .` — أو امتداد Live Server داخل Antigravity/VS Code.

## خريطة الميزات — Feature map

| الميزة | أين |
|---|---|
| وضع سريع: وصف مشهد ← طلب توليد | تبويب «سريع» |
| وضع استوديو + معالج قصة ٦ خطوات (قصة، تحليل، شخصيات لازمة، تفكيك مشاهد، تحرير لقطات، برومبتات وإرسال) | تبويب «استوديو» |
| شخصيات: إضافة بوصف أو صورة، ٤ أوراق مرشحة، اختيار ثم حفظ بقفل ثبات | تبويب «الشخصيات» |
| استيراد/تصدير ملفات شخصيات JSON، مسح شخصية أو الكل | تبويب «الشخصيات» |
| طلبات بحالات: قيد الانتظار / قيد التوليد / جاهز / تعذّر، مع نسخ ملفات الشخصيات داخل الطلب | تبويب «الطلبات» |
| مقاطع جاهزة: تشغيل، حفظ على الجهاز، مشاركة/نشر | تبويب «مقاطعي» |
| تضمين تلقائي لمقاطع سابقة أثناء العمل (مفتاح في الترويسة، مفعّل افتراضياً) | الترويسة + الاستوديو |
| أسلوب مرجعي ناعم افتراضي + ١٢ أسلوب أنمي قابلاً للاختيار | الترويسة |
| عربية RTL افتراضياً + تبديل English | الترويسة |
| إعادة صياغة آمنة مقترحة للمشاهد الخطرة | عند إرسال المشهد |
| حفظ محلي: localStorage للحالة، IndexedDB لملفات المقاطع | تلقائي |

## حدود معروفة — Known limits

- **التوليد الحقيقي للمقاطع والأوراق المرسومة بالكامل يحتاج مفتاح API** لخدمة
  فيديو/صور يضعه المالك في `js/config.js` (أماكن مهيأة، بلا أي مفاتيح مدمجة).
  بدون مفتاح: الطلبات تُحفظ «قيد الانتظار»، وأوراق الشخصيات معاينات مركّبة
  داخل المتصفح، ويمكن إرفاق مقطع جاهز (MP4) بأي طلب ليصبح قابلاً للحفظ/النشر.
- Real clip generation and fully drawn character sheets require an AI
  video/image **API key configured by the owner** in `js/config.js`
  (placeholders only — no keys are bundled). Without a key, requests stay
  queued, sheets are in-browser composed previews, and a finished MP4 can be
  attached to any request for save/share.
- **يبدأ البرنامج فارغاً**: لا شخصيات ولا قصة ولا مقاطع جاهزة. كل المحتوى
  يدرجه المشغّل. / Starts empty: no preset characters, story, or clips.
- البيانات محلية في المتصفح (localStorage + IndexedDB)؛ لا خادم ولا حسابات.
- المقاطع الكبيرة جداً قد تتجاوز حصة تخزين المتصفح؛ صدّر/احفظ على الجهاز.

## البنية — Structure

```
anime-studio-antigravity/
├─ index.html               الواجهة الرئيسية والنوافذ
├─ css/styles.css           نظام التصميم السينمائي (RTL، استجابة للآيباد)
├─ js/config.js             إعدادات ومفاتيح API (فارغة — يضعها المالك)
├─ js/i18n.js               الترجمة الكاملة (عربية/إنجليزية) و١٣ أسلوب أنمي
├─ js/storage.js            التخزين المحلي (localStorage + IndexedDB)
├─ js/sheet-composer.js     مولّد ٤ أوراق مرجعية مرشحة (بلا نص)
├─ js/story-engine.js       تحليل القصة، تفكيك المشاهد، البرومبتات، الصياغة الآمنة
├─ js/app.js                منطق التطبيق الرئيسي
├─ assets/style-reference.jpg   مرجع الأسلوب الناعم
├─ docs/حالة-المشروع.md         القرارات المعتمدة
├─ AGENTS.md / GEMINI.md        قواعد الوكلاء
└─ README.md
```
