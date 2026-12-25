// مولّد الأوراق المرجعية الأربع للشخصية — بتخطيط ورقة الإنتاج الاحترافية:
// خلفية بيضاء نقية بلا إطارات ولا نصوص:
// أعلى المنتصف واليمين: جسم كامل (أمامي / جانبي / خلفي)
// منتصف اليسار: ٣ دراسات رأس | أسفل اليسار: صدرية كبيرة مفصّلة
// أسفل المنتصف: ٣ لقطات تفاصيل وإكسسوارات | أسفل اليمين: شريط ألوان متصل + تفصيلة قماش
// يدعم Gemini Image API (مع الصورة المرجعية + مرجع الأسلوب)، OpenAI Images API، أو أي Custom API،
// مع معاينات مركّبة داخل المتصفح عند غياب المفتاح — وكل الصور بصيغة data URL (متوافقة مع iOS Safari).
import { getEffectiveConfig, hasImageApi } from "./config.js";
import { getStyleById } from "./i18n.js";

export function readPhotoAsDataUrl(file, msgs = {}) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      return reject(new Error(msgs.errBadPhoto || "اختر ملف صورة صالحاً"));
    }
    const fr = new FileReader();
    fr.onerror = () => reject(new Error(msgs.errReadPhoto || "تعذّرت قراءة الصورة — جرّب صورة JPG أو PNG"));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error(msgs.errOpenPhoto || "تعذّر فتح الصورة (ربما HEIC) — حوّلها إلى JPG ثم أعد المحاولة"));
      img.onload = () => {
        const maxSide = 1280;
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.88));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image load error"));
    img.src = src;
  });
}

// برومبت احترافي مطابق تماماً لتخطيط ورقة الإنتاج المرجعية المطلوبة (بلا أي نص أو إطارات)
export function buildCharacterSheetPrompt({ name, desc, styleId, variantIdx = 0, hasPhoto = false }) {
  const style = getStyleById(styleId);
  const variantNotes = [
    "clean balanced studio key lighting with crisp anime cel shadows and subtle rim highlights",
    "slightly warmer cinematic lighting with refined hair highlight sheen and expressive poise",
    "crisp high-definition anime production lineart with rich garment fold shadows and soft blush depth",
    "refined anime movie character design polish with cohesive silhouette clarity and delicate shading",
  ];
  const vNote = variantNotes[variantIdx % 4];
  return [
    "Professional anime character design reference turnaround sheet on a pure seamless solid white (#FFFFFF) background.",
    "STRICTLY NO TEXT, NO LETTERS, NO NUMBERS, NO LABELS, NO WATERMARKS, NO BOX FRAMES, NO GRID LINES.",
    "Exact landscape 4:3 composition layout:",
    "- Upper-center to upper-right: three tall full-body standing turnaround figures side-by-side with consistent proportions — (1) front three-quarter view, (2) clean side profile view, (3) back view.",
    "- Middle-left: three head-and-neck angle/expression studies arranged neatly in a horizontal row (front three-quarter, side profile, and alternate three-quarter).",
    "- Bottom-left: one large, highly detailed bust portrait (head and shoulders) showcasing facial structure, luminous eyes, hair strands, collar, and accessories.",
    "- Bottom-center: three isolated detail close-up callouts floating cleanly on white (signature brooch/hair-clip/emblem, wrist/hand/accessory detail, and footwear/boot/shoe detail).",
    "- Bottom-right: one seamless horizontal 6-swatch solid color palette strip (no gaps between swatches) with a small folded fabric/garment lining detail swatch directly beneath it.",
    `Art Style: ${style.prompt}, ${vNote}.`,
    hasPhoto
      ? `Identity fidelity: faithfully adapt the uploaded reference photo into this anime character (${name || "character"}) preserving facial likeness, hairstyle, age, build, clothing colors, and signature accessories.`
      : `Character (${name || "character"}): ${desc || "original anime character with cohesive outfit and signature accessories"}.`,
    desc && hasPhoto ? `Additional details: ${desc}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// استخراج لوحة ٦ ألوان حقيقية من الصورة المرفوعة
function extractPaletteFromImage(img) {
  const c = document.createElement("canvas");
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0, 48, 48);
  const data = ctx.getImageData(0, 0, 48, 48).data;
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum > 246 || lum < 10) continue;
    const qr = Math.round(r / 28) * 28;
    const qg = Math.round(g / 28) * 28;
    const qb = Math.round(b / 28) * 28;
    const key = `${qr},${qg},${qb}`;
    const prev = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
    prev.r += r;
    prev.g += g;
    prev.b += b;
    prev.n += 1;
    buckets.set(key, prev);
  }
  const sorted = [...buckets.values()].sort((a, b) => b.n - a.n);
  const picked = [];
  for (const item of sorted) {
    const rgb = [Math.round(item.r / item.n), Math.round(item.g / item.n), Math.round(item.b / item.n)];
    const tooClose = picked.some(
      (p) => Math.abs(p[0] - rgb[0]) + Math.abs(p[1] - rgb[1]) + Math.abs(p[2] - rgb[2]) < 65
    );
    if (!tooClose) picked.push(rgb);
    if (picked.length === 6) break;
  }
  while (picked.length < 6) {
    const fallback = [
      [34, 38, 46],
      [234, 200, 174],
      [18, 92, 102],
      [14, 62, 78],
      [24, 26, 30],
      [196, 202, 210],
    ][picked.length];
    picked.push(fallback);
  }
  return picked.map(([r, g, b]) => `rgb(${r}, ${g}, ${b})`);
}

function parseCharacterProfile(desc, variantIdx) {
  const txt = String(desc || "").toLowerCase();
  const isMale = /(رجل|شاب|فتى|بطل|أب|والد|لحية|شارب|man|boy|male|beard|hero|guy|gentleman)/i.test(txt);
  const hasGlasses = /(نظار|نظارة|glasses|sunglasses|shades)/i.test(txt);
  const hasBeard = /(لحية|ذقن|شارب|beard|goatee|stubble)/i.test(txt);
  const hasCoat = /(معطف|جاكيت|سترة|بالطو|coat|trench|jacket|cloak|cape)/i.test(txt);

  const hairMap = [
    { re: /(شعر.{0,12}أزرق|أزرق|blue hair)/i, c: ["#2b4878", "#3a6098", "#20365e", "#466da6"] },
    { re: /(شعر.{0,12}أحمر|قرمزي|red hair|crimson)/i, c: ["#8b2635", "#a3333d", "#6e1d29", "#b34448"] },
    { re: /(شعر.{0,12}أشقر|ذهبي|blonde|golden hair)/i, c: ["#d6a85a", "#e2ba6f", "#c29248", "#ebd08b"] },
    { re: /(شعر.{0,12}أبيض|فضي|رمادي|شيب|white hair|silver|grey|gray)/i, c: ["#484d56", "#585f6b", "#3c4048", "#656d7a"] },
    { re: /(شعر.{0,12}وردي|زهري|pink hair)/i, c: ["#d47c99", "#e08eab", "#bf6985", "#e8a5bc"] },
    { re: /(شعر.{0,12}أخضر|زمردي|green hair)/i, c: ["#2f6c58", "#3d826b", "#245445", "#4c947b"] },
    { re: /(شعر.{0,12}بني|كستنائي|brown hair|chestnut)/i, c: ["#56392b", "#684636", "#452d22", "#75503e"] },
    { re: /(شعر.{0,12}أسود|داكن|black hair|dark hair)/i, c: ["#22252c", "#2a2d36", "#1a1c22", "#323640"] },
  ];
  const outfitMap = [
    { re: /(أبيض|كريمي|بيج|white|cream|beige)/i, c: ["#ece6db", "#e5ddd0", "#f2ede4", "#dcd2c2"] },
    { re: /(أزرق|كحلي|سماوي|blue|navy|denim)/i, c: ["#243448", "#2e435e", "#1c293a", "#3a5473"] },
    { re: /(أحمر|عنابي|red|burgundy)/i, c: ["#7d2832", "#94323d", "#631e26", "#a6404c"] },
    { re: /(أخضر|تركواز|زمردي|teal|green|emerald)/i, c: ["#185862", "#1f6c78", "#12464f", "#277d8a"] },
    { re: /(أسود|داكن|رمادي|black|charcoal|dark)/i, c: ["#20252e", "#282e3a", "#181c24", "#313846"] },
    { re: /(وردي|زهري|pink|pastel)/i, c: ["#df9eb2", "#e8b0c1", "#cc889d", "#efc2d0"] },
  ];
  const accentMap = [
    { re: /(تركواز|فيروزي|أخضر مزرق|teal|cyan)/i, c: "#166973" },
    { re: /(ذهبي|أصفر|gold|amber)/i, c: "#c99a42" },
    { re: /(أحمر|قرمزي|crimson|red)/i, c: "#a83344" },
    { re: /(أزرق|سماوي|blue)/i, c: "#3f7aa8" },
    { re: /(فضي|silver)/i, c: "#b8c0cc" },
  ];

  const hair = (hairMap.find((m) => m.re.test(txt))?.c || ["#24272f", "#2f333d", "#3c2f2a", "#263344"])[variantIdx % 4];
  const outfit = (outfitMap.find((m) => m.re.test(txt))?.c || ["#222833", "#2b3648", "#e8e1d5", "#26383b"])[variantIdx % 4];
  const accent = accentMap.find((m) => m.re.test(txt))?.c || ["#176975", "#3b769e", "#b87a52", "#2b7a6b"][variantIdx % 4];
  const skin = ["#f2cfb8", "#ecc5ac", "#f5d7c3", "#e8be9e"][variantIdx % 4];
  const skinShadow = ["#d6aa8f", "#cea084", "#ddb49a", "#c9997b"][variantIdx % 4];
  const innerShirt = outfit === "#ece6db" || outfit === "#f2ede4" ? "#2c3442" : "#161920";
  const metal = "#c8cfd8";
  const eyes = isMale ? "#3d332c" : "#4a3328";

  return {
    isMale,
    hasGlasses,
    hasBeard,
    hasCoat,
    hair,
    outfit,
    innerShirt,
    accent,
    skin,
    skinShadow,
    metal,
    eyes,
    palette: [outfit, skin, accent, innerShirt, hair, metal],
  };
}

// رسم شخصية كاملة بنسب أنمي ناضجة على خلفية بيضاء نقية (بلا إطار ولا نص)
function drawCleanAnimeFigure(ctx, cx, topY, height, prof, view = "front", variant = 0) {
  const line = "#1b1d24";
  const headR = height * (prof.isMale ? 0.064 : 0.074);
  const headY = topY + headR * 1.35;
  const shY = headY + headR * 1.48;
  const shW = height * (prof.isMale ? 0.145 : 0.115) * (view === "side" ? 0.56 : 1);
  const waistY = topY + height * 0.43;
  const hipY = topY + height * 0.50;
  const footY = topY + height * 0.96;

  ctx.save();
  ctx.strokeStyle = line;
  ctx.lineWidth = 2.1;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // ظل أرضي خفيف جداً تحت القدمين
  ctx.fillStyle = "rgba(20, 28, 42, 0.08)";
  ctx.beginPath();
  ctx.ellipse(cx, footY + 4, height * 0.09, height * 0.014, 0, 0, Math.PI * 2);
  ctx.fill();

  // بطانة المعطف الخلفية (تظهر بلون التمييز مثل الصورة المرجعية)
  if (prof.hasCoat || prof.isMale || variant % 2 === 0) {
    ctx.fillStyle = prof.accent;
    ctx.beginPath();
    if (view === "side") {
      ctx.moveTo(cx - shW * 0.5, shY + 12);
      ctx.lineTo(cx + shW * 0.55, shY + 12);
      ctx.lineTo(cx + shW * 1.35, topY + height * 0.80);
      ctx.lineTo(cx - shW * 0.75, topY + height * 0.80);
    } else {
      ctx.moveTo(cx - shW * 0.92, shY + 14);
      ctx.lineTo(cx + shW * 0.92, shY + 14);
      ctx.lineTo(cx + shW * 1.55, topY + height * 0.81);
      ctx.lineTo(cx - shW * 1.55, topY + height * 0.81);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // الساقان والحذاء
  const legW = height * (prof.isMale ? 0.044 : 0.036);
  const legSpread = view === "side" ? 0 : height * 0.042;
  const drawLeg = (lx) => {
    ctx.fillStyle = prof.innerShirt;
    ctx.beginPath();
    ctx.moveTo(lx - legW * 0.65, hipY);
    ctx.lineTo(lx + legW * 0.65, hipY);
    ctx.lineTo(lx + legW * 0.45, footY - 20);
    ctx.lineTo(lx - legW * 0.45, footY - 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // الحذاء
    ctx.fillStyle = "#1d2028";
    ctx.beginPath();
    ctx.roundRect(lx - legW * 0.55, footY - 26, legW * (view === "side" ? 1.75 : 1.15), 26, 7);
    ctx.fill();
    ctx.stroke();
  };
  if (view === "side") drawLeg(cx);
  else {
    drawLeg(cx - legSpread);
    drawLeg(cx + legSpread);
  }

  // القميص / الجذع الداخلي
  ctx.fillStyle = view === "back" ? prof.outfit : prof.innerShirt;
  ctx.beginPath();
  ctx.moveTo(cx - shW * 0.72, shY);
  ctx.lineTo(cx + shW * 0.72, shY);
  ctx.lineTo(cx + shW * 0.56, hipY + 8);
  ctx.lineTo(cx - shW * 0.56, hipY + 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // المعطف / السترة الخارجية
  ctx.fillStyle = prof.outfit;
  if (view === "back") {
    ctx.beginPath();
    ctx.moveTo(cx - shW * 0.96, shY);
    ctx.lineTo(cx + shW * 0.96, shY);
    ctx.lineTo(cx + shW * 1.38, topY + height * 0.78);
    ctx.quadraticCurveTo(cx, topY + height * 0.72, cx - shW * 1.38, topY + height * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (view === "side") {
    ctx.beginPath();
    ctx.moveTo(cx - shW * 0.75, shY);
    ctx.lineTo(cx + shW * 0.85, shY);
    ctx.lineTo(cx + shW * 1.25, topY + height * 0.79);
    ctx.lineTo(cx - shW * 0.65, topY + height * 0.77);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // جانبا المعطف المفتوح مع ياقة بلون التمييز
    for (const dir of [-1, 1]) {
      ctx.fillStyle = prof.outfit;
      ctx.beginPath();
      ctx.moveTo(cx + dir * shW * 0.22, shY);
      ctx.lineTo(cx + dir * shW * 0.98, shY + 6);
      ctx.lineTo(cx + dir * shW * 1.42, topY + height * 0.79);
      ctx.lineTo(cx + dir * shW * 0.52, topY + height * 0.75);
      ctx.lineTo(cx + dir * shW * 0.36, waistY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // ياقة بلون التمييز
      ctx.fillStyle = prof.accent;
      ctx.beginPath();
      ctx.moveTo(cx + dir * shW * 0.24, shY - 6);
      ctx.lineTo(cx + dir * shW * 0.64, shY + 12);
      ctx.lineTo(cx + dir * shW * 0.32, waistY - 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // حزام وشارة صدر معدنية
    ctx.fillStyle = prof.accent;
    ctx.fillRect(cx - shW * 0.56, waistY - 4, shW * 1.12, 10);
    ctx.strokeRect(cx - shW * 0.56, waistY - 4, shW * 1.12, 10);
    ctx.fillStyle = prof.metal;
    ctx.beginPath();
    ctx.arc(cx + shW * 0.52, shY + 28, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // الذراعان واليدان
  if (view !== "side") {
    for (const dir of [-1, 1]) {
      ctx.fillStyle = prof.outfit;
      ctx.beginPath();
      ctx.roundRect(cx + dir * shW * 0.88 - legW * 0.42, shY + 4, legW * 0.84, height * 0.31, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = prof.skin;
      ctx.beginPath();
      ctx.arc(cx + dir * shW * 0.88, shY + height * 0.33, legW * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = prof.outfit;
    ctx.beginPath();
    ctx.roundRect(cx - legW * 0.44, shY + 6, legW * 0.88, height * 0.30, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = prof.skin;
    ctx.beginPath();
    ctx.arc(cx + 2, shY + height * 0.32, legW * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // الرقبة والرأس
  ctx.fillStyle = prof.skinShadow;
  ctx.beginPath();
  ctx.roundRect(cx - headR * 0.34, headY + headR * 0.78, headR * 0.68, headR * 0.82, 5);
  ctx.fill();
  ctx.stroke();

  drawCleanAnimeHead(ctx, cx, headY, headR, prof, view, variant);
  ctx.restore();
}

function drawCleanAnimeHead(ctx, cx, cy, r, prof, view = "front", variant = 0) {
  const line = "#1b1d24";
  ctx.save();
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(1.8, r * 0.045);
  ctx.lineJoin = "round";

  // الشعر الخلفي
  ctx.fillStyle = prof.hair;
  ctx.beginPath();
  if (prof.isMale) {
    ctx.ellipse(cx, cy - r * 0.14, r * 1.06, r * 1.08, 0, 0, Math.PI * 2);
  } else {
    ctx.ellipse(cx, cy + r * 0.12, r * 1.18, r * 1.28, 0, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  if (view === "back") {
    // لمعات شعر خلفية فقط
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.12, r * 0.68, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // شكل الوجه
  ctx.fillStyle = prof.skin;
  ctx.beginPath();
  const faceX = view === "side" ? cx - r * 0.1 : cx;
  ctx.moveTo(faceX - r * 0.86, cy - r * 0.15);
  ctx.quadraticCurveTo(faceX - r * 0.88, cy + r * 0.68, faceX, cy + r * 1.02);
  ctx.quadraticCurveTo(faceX + r * 0.88, cy + r * 0.68, faceX + r * 0.86, cy - r * 0.15);
  ctx.arc(faceX, cy - r * 0.15, r * 0.86, 0, Math.PI, true);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // تظليل جانب الوجه
  ctx.fillStyle = "rgba(130, 82, 62, 0.12)";
  ctx.beginPath();
  ctx.ellipse(faceX + r * 0.42, cy + r * 0.25, r * 0.34, r * 0.58, 0, 0, Math.PI * 2);
  ctx.fill();

  // اللحية إن وجدت في الوصف
  if (prof.hasBeard) {
    ctx.fillStyle = prof.hair;
    ctx.beginPath();
    ctx.moveTo(faceX - r * 0.74, cy + r * 0.35);
    ctx.quadraticCurveTo(faceX, cy + r * 1.16, faceX + r * 0.74, cy + r * 0.35);
    ctx.quadraticCurveTo(faceX, cy + r * 0.82, faceX - r * 0.74, cy + r * 0.35);
    ctx.fill();
  }

  // العيون أو النظارة الشمسية
  const eyeY = cy + r * 0.1;
  if (prof.hasGlasses) {
    ctx.fillStyle = "#1d222b";
    ctx.strokeStyle = prof.metal;
    ctx.lineWidth = Math.max(1.8, r * 0.05);
    if (view === "side") {
      ctx.beginPath();
      ctx.ellipse(faceX - r * 0.45, eyeY, r * 0.24, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(faceX + dir * r * 0.34, eyeY, r * 0.26, r * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(faceX - r * 0.08, eyeY);
      ctx.lineTo(faceX + r * 0.08, eyeY);
      ctx.stroke();
    }
  } else {
    const drawEye = (ex, ey, er) => {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(ex, ey, er * 1.05, er * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = prof.eyes;
      ctx.beginPath();
      ctx.arc(ex, ey + er * 0.04, er * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#151319";
      ctx.beginPath();
      ctx.arc(ex, ey + er * 0.08, er * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex - er * 0.26, ey - er * 0.22, er * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = line;
      ctx.lineWidth = Math.max(2, r * 0.055);
      ctx.beginPath();
      ctx.arc(ex, ey, er * 1.04, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    };
    const er = r * (prof.isMale ? 0.16 : 0.21);
    if (view === "side") drawEye(faceX - r * 0.42, eyeY, er * 0.9);
    else {
      drawEye(faceX - r * 0.35, eyeY, er);
      drawEye(faceX + r * 0.35, eyeY, er);
    }
  }

  // الفم
  ctx.strokeStyle = "#7a4c43";
  ctx.lineWidth = Math.max(1.6, r * 0.04);
  ctx.beginPath();
  if (view === "side") {
    ctx.moveTo(faceX - r * 0.62, cy + r * 0.56);
    ctx.lineTo(faceX - r * 0.36, cy + r * 0.58);
  } else {
    ctx.arc(faceX, cy + r * 0.48, r * 0.16, 0.2 * Math.PI, 0.8 * Math.PI);
  }
  ctx.stroke();

  // الغرة الأمامية بخصلات ولمعة
  ctx.fillStyle = prof.hair;
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(1.8, r * 0.045);
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.18, r * 0.98, Math.PI * 1.04, Math.PI * 1.96);
  ctx.lineTo(cx + r * 0.72, cy - r * 0.18);
  ctx.quadraticCurveTo(cx + r * 0.25, cy - r * (0.48 + (variant % 2) * 0.08), cx - r * 0.12, cy - r * 0.2);
  ctx.quadraticCurveTo(cx - r * 0.48, cy - r * 0.45, cx - r * 0.78, cy - r * 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // لمعة شعر
  ctx.strokeStyle = "rgba(255,255,255,0.42)";
  ctx.lineWidth = Math.max(2.2, r * 0.06);
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.24, r * 0.68, Math.PI * 1.22, Math.PI * 1.76);
  ctx.stroke();

  ctx.restore();
}

// تركيب ورقة مرجعية محلية مطابقة لتخطيط الصورة المرجعية (1280×900، خلفية بيضاء نقية، بلا إطارات ولا نص)
async function composeLocalCandidateSheet(photoDataUrl, variantIdx, desc) {
  const W = 1280;
  const H = 900;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");

  // خلفية بيضاء صافية تماماً بلا حدود ولا خطوط شبكة
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  let loadedImg = null;
  let palette;
  if (photoDataUrl) {
    loadedImg = await loadImage(photoDataUrl);
    palette = extractPaletteFromImage(loadedImg);
  }
  const prof = parseCharacterProfile(desc, variantIdx);
  if (!palette) palette = prof.palette;

  const variantFilters = [
    "contrast(1.05) saturate(1.06) brightness(1.02)",
    "contrast(1.09) saturate(0.96) brightness(1.03) hue-rotate(-5deg)",
    "contrast(1.07) saturate(1.12) brightness(1.01) sepia(0.06)",
    "contrast(1.11) saturate(1.02) brightness(1.03) hue-rotate(5deg)",
  ];
  const vf = variantFilters[variantIdx % 4];

  // رسم مقطع نظيف من الصورة المرفوعة بحواف ناعمة على الأبيض (بدون إطارات رمادية)
  const drawPhotoCutout = (dx, dy, w, h, zoom, flip, yBias = 0.2, radius = 16) => {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(dx, dy, w, h, radius);
    ctx.clip();
    ctx.filter = vf;
    const s = Math.max(w / loadedImg.naturalWidth, h / loadedImg.naturalHeight) * zoom;
    const iw = loadedImg.naturalWidth * s;
    const ih = loadedImg.naturalHeight * s;
    const drawY = dy + (h - ih) * yBias;
    if (flip) {
      ctx.translate(dx + w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(loadedImg, (w - iw) / 2, drawY, iw, ih);
    } else {
      ctx.drawImage(loadedImg, dx + (w - iw) / 2, drawY, iw, ih);
    }
    ctx.filter = "none";
    ctx.restore();
  };

  if (loadedImg) {
    // أعلى المنتصف إلى اليمين: ٣ وقفات جسم كامل (أمامي / جانبي / خلفي)
    drawPhotoCutout(430, 26, 250, 608, 1.0, false, 0.2, 18);
    drawPhotoCutout(704, 26, 232, 608, 1.12, true, 0.18, 18);
    drawPhotoCutout(960, 26, 276, 608, 1.05, true, 0.24, 18);
    // منتصف اليسار: ٣ دراسات رأس أفقية
    drawPhotoCutout(24, 378, 122, 196, 1.95, false, 0.1, 14);
    drawPhotoCutout(156, 378, 122, 196, 2.15, true, 0.1, 14);
    drawPhotoCutout(288, 378, 122, 196, 2.3, false, 0.12, 14);
    // أسفل اليسار: صدرية كبيرة مفصّلة
    drawPhotoCutout(24, 594, 326, 286, 1.48, false, 0.14, 18);
    // أسفل المنتصف: ٣ لقطات تفاصيل وإكسسوارات
    drawPhotoCutout(382, 672, 142, 186, 2.8, false, 0.34, 14);
    drawPhotoCutout(542, 702, 152, 156, 3.1, true, 0.48, 14);
    drawPhotoCutout(712, 682, 160, 168, 2.6, false, 0.72, 14);
  } else {
    // أعلى المنتصف إلى اليمين: ٣ وقفات جسم كامل (أمامي / جانبي / خلفي)
    drawCleanAnimeFigure(ctx, 540, 26, 610, prof, "front", variantIdx);
    drawCleanAnimeFigure(ctx, 810, 26, 610, prof, "side", variantIdx);
    drawCleanAnimeFigure(ctx, 1085, 26, 610, prof, "back", variantIdx);

    // منتصف اليسار: ٣ دراسات رأس أفقية
    drawCleanAnimeHead(ctx, 86, 468, 46, prof, "front", variantIdx);
    drawCleanAnimeHead(ctx, 206, 468, 46, prof, "side", variantIdx);
    drawCleanAnimeHead(ctx, 324, 476, 42, prof, "front", variantIdx + 1);

    // أسفل اليسار: صدرية كبيرة مفصّلة مع الياقة والكتفين
    ctx.save();
    ctx.fillStyle = prof.outfit;
    ctx.strokeStyle = "#1b1d24";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(26, 886);
    ctx.quadraticCurveTo(64, 780, 175, 766);
    ctx.quadraticCurveTo(295, 780, 336, 886);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = prof.accent;
    ctx.beginPath();
    ctx.moveTo(112, 774);
    ctx.lineTo(175, 886);
    ctx.lineTo(238, 774);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawCleanAnimeHead(ctx, 172, 702, 72, prof, "front", variantIdx);

    // أسفل المنتصف: ٣ تفاصيل إكسسوارات (شارة، يد/ساعة، حذاء)
    // ١) تفصيلة شارة / ياقة
    ctx.save();
    ctx.fillStyle = prof.outfit;
    ctx.strokeStyle = "#1b1d24";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(392, 672);
    ctx.lineTo(506, 672);
    ctx.lineTo(516, 842);
    ctx.lineTo(384, 866);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = prof.accent;
    ctx.beginPath();
    ctx.moveTo(392, 672);
    ctx.lineTo(466, 672);
    ctx.lineTo(426, 856);
    ctx.lineTo(384, 866);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = prof.metal;
    ctx.beginPath();
    ctx.moveTo(468, 696);
    ctx.lineTo(482, 722);
    ctx.lineTo(508, 734);
    ctx.lineTo(482, 746);
    ctx.lineTo(468, 772);
    ctx.lineTo(454, 746);
    ctx.lineTo(428, 734);
    ctx.lineTo(454, 722);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // ٢) تفصيلة معصم وساعة / كم
    ctx.save();
    ctx.fillStyle = prof.skin;
    ctx.strokeStyle = "#1b1d24";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(546, 756, 92, 86, 26);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = prof.outfit;
    ctx.beginPath();
    ctx.roundRect(610, 694, 74, 82, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = prof.metal;
    ctx.beginPath();
    ctx.arc(614, 766, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1e232c";
    ctx.beginPath();
    ctx.arc(614, 766, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // ٣) تفصيلة حذاء
    ctx.save();
    ctx.fillStyle = "#1e222b";
    ctx.strokeStyle = "#111318";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(786, 692);
    ctx.lineTo(856, 692);
    ctx.lineTo(858, 822);
    ctx.lineTo(712, 836);
    ctx.quadraticCurveTo(698, 820, 718, 800);
    ctx.lineTo(772, 760);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(732, 808);
    ctx.lineTo(796, 768);
    ctx.stroke();
    ctx.restore();
  }

  // أسفل اليمين: شريط لوحة الألوان المتصل (٦ ألوان بلا فواصل ولا نص)
  const palX = 900;
  const palY = 674;
  const palW = 354;
  const palH = 54;
  const swW = palW / 6;
  palette.slice(0, 6).forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(palX + i * swW, palY, swW + 0.5, palH);
  });

  // تفصيلة طيّة القماش والبطانة مباشرة أسفل شريط الألوان (مطابق للصورة المرجعية)
  ctx.save();
  ctx.strokeStyle = "#1b1d24";
  ctx.lineWidth = 2.2;
  ctx.fillStyle = palette[2] || prof.accent;
  ctx.beginPath();
  ctx.moveTo(902, 742);
  ctx.lineTo(1004, 742);
  ctx.lineTo(966, 862);
  ctx.quadraticCurveTo(930, 828, 902, 866);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette[0] || prof.outfit;
  ctx.beginPath();
  ctx.moveTo(954, 742);
  ctx.lineTo(1042, 742);
  ctx.lineTo(1086, 826);
  ctx.quadraticCurveTo(1038, 868, 996, 834);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // إرجاع data URL مباشرة (بلا blob URL لتوافق سفاري iOS)
  return c.toDataURL("image/jpeg", 0.86);
}

async function fetchUrlAsDataUrl(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(new Error("Failed to read image response"));
    fr.readAsDataURL(blob);
  });
}

function splitDataUrl(dataUrl) {
  const m = String(dataUrl || "").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

let cachedStyleRefDataUrl = null;
async function getStyleReferenceDataUrl() {
  if (cachedStyleRefDataUrl) return cachedStyleRefDataUrl;
  try {
    cachedStyleRefDataUrl = await fetchUrlAsDataUrl("assets/style-reference.jpg");
    return cachedStyleRefDataUrl;
  } catch {
    return null;
  }
}

async function generateViaGemini({ cfg, prompt, photoDataUrl, styleId }) {
  const model = cfg.model || "gemini-2.5-flash-image";
  const endpoint =
    cfg.endpoint ||
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const url = endpoint.includes("key=") ? endpoint : `${endpoint}?key=${encodeURIComponent(cfg.apiKey)}`;

  const parts = [{ text: prompt }];

  if (photoDataUrl) {
    const parsed = splitDataUrl(photoDataUrl);
    if (parsed) {
      parts.push({ text: "Character identity reference photo (adapt this exact person/character into the turnaround sheet):" });
      parts.push({ inline_data: { mime_type: parsed.mimeType, data: parsed.data } });
    }
  }

  if (getStyleById(styleId).hasReferenceImage) {
    const refUrl = await getStyleReferenceDataUrl();
    const parsedRef = splitDataUrl(refUrl);
    if (parsedRef) {
      parts.push({ text: "Visual art style reference ONLY (match the linework, eyes, hair highlights, soft skin shading, and lighting/shadows — do NOT copy the person in this style reference):" });
      parts.push({ inline_data: { mime_type: parsedRef.mimeType, data: parsedRef.data } });
    }
  }

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        responseModalities: ["IMAGE"],
        imageConfig: { aspectRatio: "4:3" },
      },
    }),
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(`Gemini HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 140)}` : ""}`);
  }
  const data = await res.json();
  const candParts = data?.candidates?.[0]?.content?.parts || [];
  const imgPart = candParts.find((p) => p.inlineData?.data || p.inline_data?.data);
  const inline = imgPart?.inlineData || imgPart?.inline_data;
  if (!inline?.data) throw new Error("لم يُرجع Gemini صورة في الرد");
  const mime = inline.mimeType || inline.mime_type || "image/png";
  return `data:${mime};base64,${inline.data}`;
}

async function generateViaOpenAI({ cfg, prompt }) {
  const endpoint = cfg.endpoint || "https://api.openai.com/v1/images/generations";
  const model = cfg.model || "gpt-image-1";
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model,
      prompt,
      size: model === "dall-e-3" ? "1792x1024" : "1536x1024",
      n: 1,
    }),
  });
  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
  const data = await res.json();
  const item = data?.data?.[0];
  if (item?.b64_json) return `data:image/png;base64,${item.b64_json}`;
  if (item?.url) return fetchUrlAsDataUrl(item.url);
  throw new Error("لم يُرجع OpenAI صورة صالحة");
}

async function generateViaCustom({ cfg, prompt, photoDataUrl }) {
  const res = await fetch(cfg.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model || undefined,
      prompt,
      reference_image: photoDataUrl || undefined,
      size: "1280x900",
      n: 1,
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const item = data?.data?.[0] || data?.output?.[0] || data;
  if (item?.b64_json) return `data:image/png;base64,${item.b64_json}`;
  if (typeof item === "string" && item.startsWith("data:image/")) return item;
  const imgUrl = item?.url || data?.image_url || data?.url || (typeof item === "string" ? item : "");
  if (!imgUrl) throw new Error("لم يرجع الـAPI صورة صالحة");
  return fetchUrlAsDataUrl(imgUrl);
}

async function generateApiCandidateSheet({ name, desc, photoDataUrl, styleId, variantIdx }) {
  const cfg = getEffectiveConfig().imageApi;
  const prompt = buildCharacterSheetPrompt({
    name,
    desc,
    styleId,
    variantIdx,
    hasPhoto: Boolean(photoDataUrl),
  });
  if (cfg.provider === "gemini") {
    return generateViaGemini({ cfg, prompt, photoDataUrl, styleId });
  }
  if (cfg.provider === "openai") {
    return generateViaOpenAI({ cfg, prompt });
  }
  return generateViaCustom({ cfg, prompt, photoDataUrl });
}

export async function generateFourCandidateSheets({ name, desc, photoDataUrl, styleId, onProgress }) {
  const results = [];
  const useApi = hasImageApi();
  for (let i = 0; i < 4; i++) {
    if (onProgress) onProgress(i + 1, 4, useApi);
    if (useApi) {
      const sheet = await generateApiCandidateSheet({ name, desc, photoDataUrl, styleId, variantIdx: i });
      results.push(sheet);
    } else {
      await new Promise((r) => setTimeout(r, 85));
      const sheet = await composeLocalCandidateSheet(photoDataUrl, i, desc);
      results.push(sheet);
    }
  }
  return { sheets: results, viaApi: useApi };
}
