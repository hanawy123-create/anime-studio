// مولّد الأوراق المرجعية الأربع للشخصية — إخراج أنمي 2D حصراً (ممنوع تماماً عرض صور حقيقية)
// تخطيط ورقة الإنتاج الاحترافية على خلفية بيضاء صافية بلا إطارات ولا نصوص:
// أعلى المنتصف واليمين: جسم كامل أنمي (أمامي / جانبي / خلفي)
// منتصف اليسار: ٣ دراسات رأس أنمي | أسفل اليسار: صدرية أنمي كبيرة مفصّلة
// أسفل المنتصف: ٣ لقطات تفاصيل وإكسسوارات | أسفل اليمين: شريط ألوان متصل + تفصيلة قماش
// يدعم Gemini Image API، OpenAI Images (/edits & /generations)، Fal.ai (Kling/Nano-Banana)، أو أي Custom API.
import { getEffectiveConfig, hasImageApi } from "./config.js?v=5";
import { getStyleById } from "./i18n.js?v=5";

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

// برومبت صارم لإخراج أنمي 2D سينمائي (بمستوى استوديوهات الأنمي / كلينك) مع منع تام للصور الحقيقية
export function buildCharacterSheetPrompt({ name, desc, styleId, variantIdx = 0, hasPhoto = false }) {
  const style = getStyleById(styleId);
  const variantNotes = [
    "high-budget Japanese anime movie character design sheet, crisp dark ink lineart, sculpted anime cel shadows, luminous detailed eyes, soft cinematic rim light",
    "refined theatrical anime production art, smooth painterly skin shading with subtle warm blush, layered glossy hair strands, clean clothing folds",
    "expressive studio anime turnaround sheet, balanced key lighting, crisp cel-shaded shadows and delicate highlights, rich fabric texture",
    "polished anime OVA master character model sheet, harmonious muted color palette, clean silhouette clarity and cinematic light falloff",
  ];
  const vNote = variantNotes[variantIdx % 4];
  return [
    "STRICTLY 2D HAND-DRAWN JAPANESE ANIME CHARACTER DESIGN TURNAROUND SHEET ONLY.",
    "FORBIDDEN: NO real photographs, NO photorealism, NO 3D realism, NO camera background, NO real-life room or wall, NO text, NO letters, NO numbers, NO labels, NO watermarks, NO box frames, NO grid lines.",
    "Pure seamless solid white (#FFFFFF) background everywhere.",
    "Exact landscape 4:3 production turnaround layout:",
    "- Upper-center to upper-right: three tall full-body standing 2D anime turnaround figures side-by-side with identical proportions — (1) front three-quarter view, (2) clean side profile view, (3) back view.",
    "- Middle-left: three 2D anime head-and-neck angle/expression studies in a horizontal row (front three-quarter, side profile, alternate three-quarter).",
    "- Bottom-left: one large highly detailed 2D anime bust portrait (head and shoulders) showing luminous anime eyes, detailed hair strands, facial shading, collar, and accessories.",
    "- Bottom-center: three isolated 2D anime detail close-up callouts floating cleanly on white (signature emblem/collar/accessory, hand/wrist/sleeve detail, and footwear/shoe detail).",
    "- Bottom-right: one seamless horizontal 6-swatch solid color palette strip (no gaps) with a folded anime garment/fabric swatch directly below it.",
    `Art Style: ${style.prompt}; ${vNote}.`,
    hasPhoto
      ? `Complete photo-to-anime transformation: transform the person in the reference photo 100% into a drawn 2D anime character (${name || "character"}), preserving age, gender, hairstyle shape, hair color, eye color, facial expression, and outfit colors, while completely discarding the photographic texture and real background.`
      : `Character (${name || "character"}): ${desc || "original 2D anime character with cohesive outfit and signature accessories"}.`,
    desc && hasPhoto ? `Additional character notes: ${desc}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// استخراج متوسط لون منطقة من الصورة (لاستلهام ألوان الشعر/البشرة/الملابس للرسم الأنمي بدون عرض الصورة الحقيقية إطلاقاً)
function sampleRegionRgb(ctx, x0, y0, x1, y1, W, H) {
  const sx = Math.max(0, Math.floor(x0 * W));
  const sy = Math.max(0, Math.floor(y0 * H));
  const sw = Math.max(1, Math.floor((x1 - x0) * W));
  const sh = Math.max(1, Math.floor((y1 - y0) * H));
  const d = ctx.getImageData(sx, sy, sw, sh).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum > 246) continue;
    r += d[i];
    g += d[i + 1];
    b += d[i + 2];
    n++;
  }
  if (!n) return null;
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
}

function rgbToHex([r, g, b]) {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");
}

function shiftRgb([r, g, b], delta) {
  return [
    Math.max(18, Math.min(248, r + delta)),
    Math.max(18, Math.min(248, g + delta)),
    Math.max(18, Math.min(248, b + delta)),
  ];
}

function extractAnimeColorsFromPhoto(img) {
  const c = document.createElement("canvas");
  const W = 64, H = 64;
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0, W, H);

  const hairRgb = sampleRegionRgb(ctx, 0.35, 0.10, 0.65, 0.28, W, H) || [36, 38, 46];
  const skinRaw = sampleRegionRgb(ctx, 0.38, 0.28, 0.62, 0.52, W, H) || [235, 198, 174];
  // تصفية لون البشرة ليبقى دافئاً بطابع أنمي ناعم حتى لو كانت إضاءة الصورة الأصلية خافتة
  const skinRgb = [
    Math.max(210, Math.min(250, Math.round(skinRaw[0] * 0.5 + 128))),
    Math.max(175, Math.min(224, Math.round(skinRaw[1] * 0.5 + 102))),
    Math.max(152, Math.min(206, Math.round(skinRaw[2] * 0.5 + 88))),
  ];
  const outfitRgb = sampleRegionRgb(ctx, 0.30, 0.62, 0.70, 0.94, W, H) || [32, 36, 44];
  const darkHair = shiftRgb(hairRgb, -24);
  const accentRgb = [
    Math.min(220, Math.max(40, 220 - outfitRgb[0] + 30)),
    Math.min(185, Math.max(85, outfitRgb[1] + 55)),
    Math.min(210, Math.max(105, outfitRgb[2] + 75)),
  ];

  return {
    hair: rgbToHex(darkHair),
    skin: rgbToHex(skinRgb),
    skinShadow: rgbToHex(shiftRgb(skinRgb, -26)),
    outfit: rgbToHex(outfitRgb),
    innerShirt: rgbToHex(shiftRgb(outfitRgb, -18)),
    accent: rgbToHex(accentRgb),
    palette: [
      rgbToHex(outfitRgb),
      rgbToHex(skinRgb),
      rgbToHex(accentRgb),
      rgbToHex(darkHair),
      rgbToHex(shiftRgb(outfitRgb, -22)),
      "#cfd6e0",
    ],
  };
}

function parseCharacterProfile(desc, variantIdx, photoColors = null) {
  const txt = String(desc || "").toLowerCase();
  const isChild = /(طفل|طفلة|ولد|بنت|صغير|صغيرة|ابن|ابنة|boy|girl|kid|child|young)/i.test(txt);
  const isFemale = /(فتاة|بنت|طفلة|بطلة|أم|أخت|شعر طويل|فستان|girl|woman|female|heroine|dress|sister|mother)/i.test(txt);
  const isMale = !isFemale && (/(رجل|شاب|فتى|ولد|بطل|أب|والد|لحية|شارب|ابن|man|boy|male|beard|hero|guy|son)/i.test(txt) || Boolean(photoColors));
  const hasGlasses = /(نظار|نظارة|glasses|sunglasses|shades)/i.test(txt);
  const hasBeard = !isChild && /(لحية|ذقن|شارب|beard|goatee|stubble)/i.test(txt);
  const hasCoat = /(معطف|جاكيت|سترة|بالطو|coat|trench|jacket|cloak|cape)/i.test(txt);

  const hairMap = [
    { re: /(شعر.{0,12}أزرق|أزرق|blue hair)/i, c: ["#2b4878", "#3a6098", "#20365e", "#466da6"] },
    { re: /(شعر.{0,12}أحمر|قرمزي|red hair|crimson)/i, c: ["#8b2635", "#a3333d", "#6e1d29", "#b34448"] },
    { re: /(شعر.{0,12}أشقر|ذهبي|blonde|golden hair)/i, c: ["#d6a85a", "#e2ba6f", "#c29248", "#ebd08b"] },
    { re: /(شعر.{0,12}أبيض|فضي|رمادي|شيب|white hair|silver|grey|gray)/i, c: ["#535a68", "#656d7d", "#454b57", "#747d8f"] },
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

  const variantAccents = ["#1b7580", "#3a78a8", "#c27d58", "#2e7f6e"];
  const hairMatch = hairMap.find((m) => m.re.test(txt));
  const outfitMatch = outfitMap.find((m) => m.re.test(txt));
  const accentMatch = accentMap.find((m) => m.re.test(txt));

  const hair = hairMatch
    ? hairMatch.c[variantIdx % 4]
    : photoColors?.hair || ["#24272f", "#2f333d", "#3c2f2a", "#263344"][variantIdx % 4];
  const outfit = outfitMatch
    ? outfitMatch.c[variantIdx % 4]
    : photoColors?.outfit || ["#222833", "#2b3648", "#e8e1d5", "#26383b"][variantIdx % 4];
  const accent = accentMatch ? accentMatch.c : variantAccents[variantIdx % 4];
  const skin = photoColors?.skin || ["#fae0cf", "#f5d6c3", "#fce6d8", "#f0ccb5"][variantIdx % 4];
  const skinShadow = photoColors?.skinShadow || ["#dfb79f", "#d7ab92", "#e4beaa", "#cfa085"][variantIdx % 4];
  const innerShirt = photoColors?.innerShirt || (outfit === "#ece6db" || outfit === "#f2ede4" ? "#2c3442" : "#181c24");
  const metal = "#cfd6e0";
  const eyes = ["#4a3428", "#2e5d88", "#3b755d", "#634030"][variantIdx % 4];

  return {
    isMale,
    isFemale,
    isChild,
    hasGlasses,
    hasBeard,
    hasCoat: hasCoat || (!isChild && variantIdx % 2 === 0),
    hair,
    outfit,
    innerShirt,
    accent,
    skin,
    skinShadow,
    metal,
    eyes,
    blush: "rgba(235, 132, 132, 0.30)",
    palette: photoColors ? [outfit, skin, accent, hair, innerShirt, metal] : [outfit, skin, accent, innerShirt, hair, metal],
  };
}

// رسم شخصية أنمي 2D كاملة على خلفية بيضاء نقية (بلا صور حقيقية وبلا إطارات)
function drawCleanAnimeFigure(ctx, cx, topY, height, prof, view = "front", variant = 0) {
  const line = "#1b1d24";
  const headR = height * (prof.isChild ? 0.088 : prof.isMale ? 0.068 : 0.076);
  const headY = topY + headR * 1.32;
  const shY = headY + headR * 1.44;
  const shW = height * (prof.isChild ? 0.112 : prof.isMale ? 0.142 : 0.114) * (view === "side" ? 0.56 : 1);
  const waistY = topY + height * 0.44;
  const hipY = topY + height * 0.52;
  const footY = topY + height * 0.96;

  ctx.save();
  ctx.strokeStyle = line;
  ctx.lineWidth = 2.1;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // ظل أرضي أنمي ناعم
  ctx.fillStyle = "rgba(20, 28, 42, 0.08)";
  ctx.beginPath();
  ctx.ellipse(cx, footY + 4, height * 0.085, height * 0.013, 0, 0, Math.PI * 2);
  ctx.fill();

  // بطانة المعطف إن وجد
  if (prof.hasCoat) {
    ctx.fillStyle = prof.accent;
    ctx.beginPath();
    if (view === "side") {
      ctx.moveTo(cx - shW * 0.48, shY + 12);
      ctx.lineTo(cx + shW * 0.52, shY + 12);
      ctx.lineTo(cx + shW * 1.25, topY + height * 0.78);
      ctx.lineTo(cx - shW * 0.72, topY + height * 0.78);
    } else {
      ctx.moveTo(cx - shW * 0.9, shY + 14);
      ctx.lineTo(cx + shW * 0.9, shY + 14);
      ctx.lineTo(cx + shW * 1.45, topY + height * 0.79);
      ctx.lineTo(cx - shW * 1.45, topY + height * 0.79);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // الساقان والحذاء
  const legW = height * (prof.isMale ? 0.042 : 0.035);
  const legSpread = view === "side" ? 0 : height * 0.04;
  const drawLeg = (lx) => {
    ctx.fillStyle = prof.innerShirt;
    ctx.beginPath();
    ctx.moveTo(lx - legW * 0.65, hipY);
    ctx.lineTo(lx + legW * 0.65, hipY);
    ctx.lineTo(lx + legW * 0.46, footY - 22);
    ctx.lineTo(lx - legW * 0.46, footY - 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // حذاء أنمي
    ctx.fillStyle = "#1d2028";
    ctx.beginPath();
    ctx.roundRect(lx - legW * 0.56, footY - 26, legW * (view === "side" ? 1.72 : 1.15), 26, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = prof.metal;
    ctx.fillRect(lx - legW * 0.5, footY - 5, legW * (view === "side" ? 1.6 : 1.05), 4);
  };
  if (view === "side") drawLeg(cx);
  else {
    drawLeg(cx - legSpread);
    drawLeg(cx + legSpread);
  }

  // الجذع والقميص أو السترة
  ctx.fillStyle = view === "back" ? prof.outfit : prof.hasCoat ? prof.innerShirt : prof.outfit;
  ctx.beginPath();
  ctx.moveTo(cx - shW * 0.78, shY);
  ctx.lineTo(cx + shW * 0.78, shY);
  ctx.lineTo(cx + shW * 0.64, hipY + 10);
  ctx.lineTo(cx - shW * 0.64, hipY + 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // شارة أو خط رياضي / ياقة على الصدر
  if (view === "front") {
    ctx.fillStyle = prof.accent;
    ctx.beginPath();
    ctx.roundRect(cx - shW * 0.54, waistY - 4, shW * 1.08, 10, 4);
    ctx.fill();
    ctx.stroke();
  }

  if (prof.hasCoat) {
    ctx.fillStyle = prof.outfit;
    if (view === "back") {
      ctx.beginPath();
      ctx.moveTo(cx - shW * 0.96, shY);
      ctx.lineTo(cx + shW * 0.96, shY);
      ctx.lineTo(cx + shW * 1.32, topY + height * 0.76);
      ctx.quadraticCurveTo(cx, topY + height * 0.7, cx - shW * 1.32, topY + height * 0.76);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (view === "side") {
      ctx.beginPath();
      ctx.moveTo(cx - shW * 0.74, shY);
      ctx.lineTo(cx + shW * 0.84, shY);
      ctx.lineTo(cx + shW * 1.2, topY + height * 0.77);
      ctx.lineTo(cx - shW * 0.62, topY + height * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      for (const dir of [-1, 1]) {
        ctx.fillStyle = prof.outfit;
        ctx.beginPath();
        ctx.moveTo(cx + dir * shW * 0.22, shY);
        ctx.lineTo(cx + dir * shW * 0.98, shY + 6);
        ctx.lineTo(cx + dir * shW * 1.35, topY + height * 0.77);
        ctx.lineTo(cx + dir * shW * 0.5, topY + height * 0.73);
        ctx.lineTo(cx + dir * shW * 0.36, waistY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = prof.accent;
        ctx.beginPath();
        ctx.moveTo(cx + dir * shW * 0.24, shY - 5);
        ctx.lineTo(cx + dir * shW * 0.62, shY + 12);
        ctx.lineTo(cx + dir * shW * 0.32, waistY - 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // الذراعان واليدان
  if (view !== "side") {
    for (const dir of [-1, 1]) {
      ctx.fillStyle = prof.outfit;
      ctx.beginPath();
      ctx.roundRect(cx + dir * shW * 0.86 - legW * 0.4, shY + 4, legW * 0.8, height * 0.3, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = prof.skin;
      ctx.beginPath();
      ctx.arc(cx + dir * shW * 0.86, shY + height * 0.32, legW * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = prof.outfit;
    ctx.beginPath();
    ctx.roundRect(cx - legW * 0.42, shY + 6, legW * 0.84, height * 0.29, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = prof.skin;
    ctx.beginPath();
    ctx.arc(cx + 2, shY + height * 0.31, legW * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // الرقبة
  ctx.fillStyle = prof.skinShadow;
  ctx.beginPath();
  ctx.roundRect(cx - headR * 0.32, headY + headR * 0.78, headR * 0.64, headR * 0.78, 5);
  ctx.fill();
  ctx.stroke();

  drawCleanAnimeHead(ctx, cx, headY, headR, prof, view, variant);
  ctx.restore();
}

function drawCleanAnimeHead(ctx, cx, cy, r, prof, view = "front", variant = 0) {
  const line = "#1b1d24";
  ctx.save();
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(1.8, r * 0.044);
  ctx.lineJoin = "round";

  // الشعر الخلفي
  ctx.fillStyle = prof.hair;
  ctx.beginPath();
  if (prof.isFemale) {
    ctx.ellipse(cx, cy + r * 0.14, r * 1.2, r * 1.32, 0, 0, Math.PI * 2);
  } else {
    ctx.ellipse(cx, cy - r * 0.14, r * 1.08, r * 1.08, 0, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  if (view === "back") {
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.12, r * 0.68, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // الأذنان
  ctx.fillStyle = prof.skin;
  if (view === "front") {
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + dir * r * 0.88, cy + r * 0.18, r * 0.14, r * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.18, cy + r * 0.18, r * 0.14, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // الوجه الأنمي
  ctx.fillStyle = prof.skin;
  ctx.beginPath();
  const faceX = view === "side" ? cx - r * 0.12 : cx;
  ctx.moveTo(faceX - r * 0.86, cy - r * 0.15);
  ctx.quadraticCurveTo(faceX - r * 0.88, cy + r * 0.66, faceX, cy + r * 1.0);
  ctx.quadraticCurveTo(faceX + r * 0.88, cy + r * 0.66, faceX + r * 0.86, cy - r * 0.15);
  ctx.arc(faceX, cy - r * 0.15, r * 0.86, 0, Math.PI, true);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // تظليل بشرة ناعم واحمرار خفيف
  ctx.fillStyle = "rgba(130, 82, 62, 0.10)";
  ctx.beginPath();
  ctx.ellipse(faceX + r * 0.42, cy + r * 0.25, r * 0.32, r * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = prof.blush;
  if (view === "front") {
    ctx.beginPath();
    ctx.ellipse(faceX - r * 0.45, cy + r * 0.36, r * 0.16, r * 0.08, 0, 0, Math.PI * 2);
    ctx.ellipse(faceX + r * 0.45, cy + r * 0.36, r * 0.16, r * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(faceX - r * 0.36, cy + r * 0.36, r * 0.16, r * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (prof.hasBeard) {
    ctx.fillStyle = prof.hair;
    ctx.beginPath();
    ctx.moveTo(faceX - r * 0.74, cy + r * 0.35);
    ctx.quadraticCurveTo(faceX, cy + r * 1.14, faceX + r * 0.74, cy + r * 0.35);
    ctx.quadraticCurveTo(faceX, cy + r * 0.8, faceX - r * 0.74, cy + r * 0.35);
    ctx.fill();
  }

  // العيون الأنمي اللامعة أو النظارة
  const eyeY = cy + r * 0.12;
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
      ctx.ellipse(ex, ey, er * 1.06, er * 1.02, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = prof.eyes;
      ctx.beginPath();
      ctx.arc(ex, ey + er * 0.04, er * 0.76, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#141219";
      ctx.beginPath();
      ctx.arc(ex, ey + er * 0.08, er * 0.38, 0, Math.PI * 2);
      ctx.fill();
      // لمعات عين أنمي مزدوجة
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex - er * 0.26, ey - er * 0.24, er * 0.24, 0, Math.PI * 2);
      ctx.arc(ex + er * 0.24, ey + er * 0.22, er * 0.11, 0, Math.PI * 2);
      ctx.fill();
      // خط الرمش العلوي والحاجب
      ctx.strokeStyle = line;
      ctx.lineWidth = Math.max(2.2, r * 0.06);
      ctx.beginPath();
      ctx.arc(ex, ey, er * 1.08, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.lineWidth = Math.max(1.8, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(ex - er * 0.9, ey - er * 1.45);
      ctx.quadraticCurveTo(ex, ey - er * 1.72, ex + er * 0.9, ey - er * 1.42);
      ctx.stroke();
    };
    const er = r * (prof.isChild || prof.isFemale ? 0.21 : 0.17);
    if (view === "side") drawEye(faceX - r * 0.42, eyeY, er * 0.9);
    else {
      drawEye(faceX - r * 0.35, eyeY, er);
      drawEye(faceX + r * 0.35, eyeY, er);
    }
  }

  // الفم والأنف الأنمي الناعم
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

  // خصلات الغرة الأمامية الأنمي ولمعة الشعر
  ctx.fillStyle = prof.hair;
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(1.8, r * 0.045);
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.18, r * 0.98, Math.PI * 1.04, Math.PI * 1.96);
  ctx.lineTo(cx + r * 0.74, cy - r * 0.16);
  ctx.quadraticCurveTo(cx + r * 0.34, cy - r * (0.48 + (variant % 2) * 0.08), cx + r * 0.05, cy - r * 0.12);
  ctx.quadraticCurveTo(cx - r * 0.28, cy - r * 0.48, cx - r * 0.48, cy - r * 0.14);
  ctx.quadraticCurveTo(cx - r * 0.68, cy - r * 0.36, cx - r * 0.8, cy - r * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(255,255,255,0.44)";
  ctx.lineWidth = Math.max(2.2, r * 0.06);
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.24, r * 0.68, Math.PI * 1.22, Math.PI * 1.76);
  ctx.stroke();

  ctx.restore();
}

// تركيب ورقة مرجعية أنمي 2D حصراً (1280×900، خلفية بيضاء نقية، بلا أي صور حقيقية ولا إطارات ولا نص)
async function composeLocalAnimeSheet(photoDataUrl, variantIdx, desc) {
  const W = 1280;
  const H = 900;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // عند وجود صورة مرجعية، نستخلص ألوانها فقط للرسم الأنمي — ولا نعرض الصورة الحقيقية إطلاقاً!
  let photoColors = null;
  if (photoDataUrl) {
    try {
      const loadedImg = await loadImage(photoDataUrl);
      photoColors = extractAnimeColorsFromPhoto(loadedImg);
    } catch {}
  }

  const prof = parseCharacterProfile(desc, variantIdx, photoColors);
  const palette = prof.palette;

  // أعلى المنتصف إلى اليمين: ٣ وقفات جسم كامل أنمي (أمامي / جانبي / خلفي)
  drawCleanAnimeFigure(ctx, 540, 26, 610, prof, "front", variantIdx);
  drawCleanAnimeFigure(ctx, 810, 26, 610, prof, "side", variantIdx);
  drawCleanAnimeFigure(ctx, 1085, 26, 610, prof, "back", variantIdx);

  // منتصف اليسار: ٣ دراسات رأس أنمي أفقية
  drawCleanAnimeHead(ctx, 86, 468, 46, prof, "front", variantIdx);
  drawCleanAnimeHead(ctx, 206, 468, 46, prof, "side", variantIdx);
  drawCleanAnimeHead(ctx, 324, 476, 42, prof, "front", variantIdx + 1);

  // أسفل اليسار: صدرية أنمي كبيرة مفصّلة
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
  ctx.moveTo(114, 774);
  ctx.lineTo(175, 886);
  ctx.lineTo(236, 774);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  drawCleanAnimeHead(ctx, 172, 702, 72, prof, "front", variantIdx);

  // أسفل المنتصف: ٣ تفاصيل إكسسوارات مرسومة بأنمي 2D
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

  // تفصيلة طيّة القماش والبطانة أسفل شريط الألوان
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

  return c.toDataURL("image/jpeg", 0.88);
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

function dataUrlToBlob(dataUrl) {
  const parsed = splitDataUrl(dataUrl);
  if (!parsed) return null;
  const bin = atob(parsed.data);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: parsed.mimeType });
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
      parts.push({
        text: "Reference photo of the real person — convert 100% into 2D hand-drawn anime art (NEVER output photographic pixels or the real background):",
      });
      parts.push({ inline_data: { mime_type: parsed.mimeType, data: parsed.data } });
    }
  }

  if (getStyleById(styleId).hasReferenceImage) {
    const refUrl = await getStyleReferenceDataUrl();
    const parsedRef = splitDataUrl(refUrl);
    if (parsedRef) {
      parts.push({
        text: "Visual anime art style reference ONLY (match the crisp anime linework, luminous eyes, detailed hair highlights, soft skin shading, and shadows/lighting — do NOT copy the character from this style image):",
      });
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

async function generateViaOpenAI({ cfg, prompt, photoDataUrl }) {
  const model = cfg.model || "gpt-image-1";
  let res;
  if (photoDataUrl && model.startsWith("gpt-image")) {
    const blob = dataUrlToBlob(photoDataUrl);
    const fd = new FormData();
    fd.append("model", model);
    fd.append("prompt", prompt);
    fd.append("size", "1536x1024");
    fd.append("image", blob, "reference.jpg");
    res = await fetch(cfg.endpoint || "https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      body: fd,
    });
  } else {
    res = await fetch(cfg.endpoint || "https://api.openai.com/v1/images/generations", {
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
  }
  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
  const data = await res.json();
  const item = data?.data?.[0];
  if (item?.b64_json) return `data:image/png;base64,${item.b64_json}`;
  if (item?.url) return fetchUrlAsDataUrl(item.url);
  throw new Error("لم يُرجع OpenAI صورة صالحة");
}

async function generateViaFal({ cfg, prompt, photoDataUrl }) {
  const model = cfg.model || (photoDataUrl ? "fal-ai/nano-banana-pro/edit" : "fal-ai/nano-banana-pro");
  const endpoint = cfg.endpoint || `https://fal.run/${model}`;
  const payload = {
    prompt,
    aspect_ratio: "4:3",
    num_images: 1,
  };
  if (photoDataUrl) {
    payload.image_urls = [photoDataUrl];
    payload.image_url = photoDataUrl;
  }
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Key ${cfg.apiKey}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Fal/Kling HTTP ${res.status}`);
  const data = await res.json();
  const imgUrl = data?.images?.[0]?.url || data?.image?.url || data?.url;
  if (!imgUrl) throw new Error("لم يُرجع Fal/Kling صورة صالحة");
  return imgUrl.startsWith("data:image/") ? imgUrl : fetchUrlAsDataUrl(imgUrl);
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
  if (cfg.provider === "gemini") return generateViaGemini({ cfg, prompt, photoDataUrl, styleId });
  if (cfg.provider === "openai") return generateViaOpenAI({ cfg, prompt, photoDataUrl });
  if (cfg.provider === "fal") return generateViaFal({ cfg, prompt, photoDataUrl });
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
      const sheet = await composeLocalAnimeSheet(photoDataUrl, i, desc);
      results.push(sheet);
    }
  }
  return { sheets: results, viaApi: useApi };
}

// توليد مرجع أنمي لمكان أو إكسسوار (Locations & Props) — 2D أنمي حصراً بدون أي صور حقيقية
export async function generateWorldElementArt({ kind = "location", name, desc, styleId }) {
  const style = getStyleById(styleId);
  if (hasImageApi()) {
    const cfg = getEffectiveConfig().imageApi;
    const prompt =
      kind === "prop"
        ? `STRICTLY 2D HAND-DRAWN ANIME PROP DESIGN SHEET on pure white (#FFFFFF) background, NO TEXT, NO PHOTOREALISM. Show front, side, and close-up detail of prop "${name}": ${desc}. Style: ${style.prompt}.`
        : `STRICTLY 2D HAND-DRAWN ANIME FILM BACKGROUND CONCEPT ART, NO TEXT, NO PHOTOREALISM, NO CHARACTERS. Location "${name}": ${desc}. Style: ${style.prompt}, rich atmospheric perspective and cinematic lighting.`;
    if (cfg.provider === "gemini") return { image: await generateViaGemini({ cfg, prompt, photoDataUrl: null, styleId }), viaApi: true };
    if (cfg.provider === "openai") return { image: await generateViaOpenAI({ cfg, prompt, photoDataUrl: null }), viaApi: true };
    if (cfg.provider === "fal") return { image: await generateViaFal({ cfg, prompt, photoDataUrl: null }), viaApi: true };
    return { image: await generateViaCustom({ cfg, prompt, photoDataUrl: null }), viaApi: true };
  }

  // رسم تخطيطي أنمي 2D نظيف داخل المتصفح للمكان أو الإكسسوار (بلا نص)
  const W = 960, H = 640;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");

  if (kind === "prop") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#1b1d24";
    ctx.lineWidth = 3;
    ctx.fillStyle = style.swatches[1] || "#2dd4bf";
    ctx.beginPath();
    ctx.roundRect(260, 160, 440, 300, 36);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = style.swatches[2] || "#f59e0b";
    ctx.beginPath();
    ctx.arc(480, 310, 82, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(454, 286, 22, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, style.swatches[0] || "#1e293b");
    g.addColorStop(0.55, style.swatches[3] || "#38bdf8");
    g.addColorStop(1, style.swatches[1] || "#0f172a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // سحب وأفق أنمي ناعم
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath();
    ctx.ellipse(240, 165, 130, 38, 0, 0, Math.PI * 2);
    ctx.ellipse(710, 135, 150, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(18, 26, 40, 0.45)";
    ctx.beginPath();
    ctx.moveTo(0, 440);
    ctx.quadraticCurveTo(260, 330, 520, 420);
    ctx.quadraticCurveTo(760, 310, W, 430);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(12, 18, 28, 0.72)";
    ctx.fillRect(0, 470, W, H - 470);
  }
  return { image: c.toDataURL("image/jpeg", 0.86), viaApi: false };
}

