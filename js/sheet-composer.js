// مولّد الأوراق المرجعية الأربع للشخصية (بلا نص إطلاقاً، خلفية بيضاء عرضية)
// يدعم API صور حقيقي عند تهيئة config.js، ومعاينات مركّبة عالية الدقة داخل المتصفح عند غيابه
// كل الصور المعادة بصيغة data URL (بدون blob URL) لتوافق سفاري iOS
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
        const maxSide = 1024;
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.86));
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

// استخراج لوحة ألوان حقيقية من الصورة المرفوعة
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
    if (lum > 245 || lum < 12) continue;
    const qr = Math.round(r / 32) * 32;
    const qg = Math.round(g / 32) * 32;
    const qb = Math.round(b / 32) * 32;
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
      (p) => Math.abs(p[0] - rgb[0]) + Math.abs(p[1] - rgb[1]) + Math.abs(p[2] - rgb[2]) < 70
    );
    if (!tooClose) picked.push(rgb);
    if (picked.length === 6) break;
  }
  while (picked.length < 6) {
    const fallback = [
      [242, 224, 212],
      [62, 52, 58],
      [94, 128, 162],
      [216, 152, 134],
      [234, 228, 216],
      [148, 174, 198],
    ][picked.length];
    picked.push(fallback);
  }
  return picked.map(([r, g, b]) => `rgb(${r}, ${g}, ${b})`);
}

// استنتاج ألوان الشعر والعيون والملابس من الوصف النصي (عربي وإنجليزي)
function parseColorsFromDescription(desc, variantIdx) {
  const txt = String(desc || "").toLowerCase();
  const hairMap = [
    { re: /(شعر.{0,12}أزرق|أزرق|blue hair)/i, c: ["#2e4c7d", "#3d649e", "#223b66", "#4670a8"] },
    { re: /(شعر.{0,12}أحمر|قرمزي|red hair|crimson)/i, c: ["#8b2635", "#a3333d", "#6e1d29", "#b34448"] },
    { re: /(شعر.{0,12}أشقر|ذهبي|blonde|golden hair)/i, c: ["#d6a85a", "#e2ba6f", "#c29248", "#ebd08b"] },
    { re: /(شعر.{0,12}أبيض|فضي|رمادي|white hair|silver hair)/i, c: ["#d8dce6", "#c6cddb", "#e4e7f0", "#b6bfd1"] },
    { re: /(شعر.{0,12}وردي|زهري|pink hair)/i, c: ["#d47c99", "#e08eab", "#bf6985", "#e8a5bc"] },
    { re: /(شعر.{0,12}أخضر|زمردي|green hair)/i, c: ["#2f6c58", "#3d826b", "#245445", "#4c947b"] },
    { re: /(شعر.{0,12}بني|كستنائي|brown hair|chestnut)/i, c: ["#5c3d2e", "#6e4b3a", "#4a3024", "#7d5744"] },
    { re: /(شعر.{0,12}أسود|داكن|black hair|dark hair)/i, c: ["#23222b", "#2c2a36", "#1c1b22", "#343240"] },
  ];
  const outfitMap = [
    { re: /(أبيض|كريمي|بيج|white|cream|beige)/i, c: ["#f2ece1", "#ebe4d8", "#f7f3eb", "#e3d9c8"] },
    { re: /(أزرق|كحلي|سماوي|blue|navy|denim)/i, c: ["#2f4b6e", "#3d618c", "#243b57", "#537ca8"] },
    { re: /(أحمر|عنابي|red|burgundy)/i, c: ["#8c2f39", "#a43d48", "#70242c", "#b84f5a"] },
    { re: /(أخضر|زيتي|green|olive|emerald)/i, c: ["#345e4e", "#427562", "#284a3d", "#558c76"] },
    { re: /(أسود|داكن|رمادي|black|charcoal|dark coat)/i, c: ["#2a2f3a", "#363c4a", "#1f232c", "#454c5c"] },
    { re: /(وردي|زهري|pink|pastel)/i, c: ["#e3a6b8", "#ebb8c7", "#cf8fa2", "#f2cad6"] },
    { re: /(أصفر|خردلي|ذهبي|yellow|gold|amber)/i, c: ["#d9a441", "#e5b454", "#c28f32", "#efc670"] },
  ];
  const eyeMap = [
    { re: /(عيون.{0,10}زرق|أزرق|blue eyes)/i, c: "#3b76ad" },
    { re: /(عيون.{0,10}خضر|أخضر|green eyes)/i, c: "#3b8a6b" },
    { re: /(عيون.{0,10}عسل|ذهبي|amber|gold eyes)/i, c: "#b87a2e" },
    { re: /(عيون.{0,10}حمر|قرمزي|red eyes)/i, c: "#a83848" },
    { re: /(عيون.{0,10}بني|بنية|brown eyes)/i, c: "#543627" },
  ];

  const defaultHair = ["#2b2528", "#3f3238", "#2d3b52", "#593e32"];
  const defaultOutfit = ["#f2ede4", "#324966", "#d8c8b8", "#3d5e58"];
  const defaultAccent = ["#7fa9c4", "#d98c7a", "#c9a86a", "#78a898"];

  const hair = (hairMap.find((m) => m.re.test(txt))?.c || defaultHair)[variantIdx % 4];
  const outfit = (outfitMap.find((m) => m.re.test(txt))?.c || defaultOutfit)[variantIdx % 4];
  const eyes = eyeMap.find((m) => m.re.test(txt))?.c || ["#4a3328", "#355e85", "#4c7860", "#754732"][variantIdx % 4];
  const skin = ["#fce6da", "#f8dfd0", "#f4d7c4", "#fceade"][variantIdx % 4];
  const skinShadow = ["#e6bfa9", "#deb49d", "#d8ab92", "#e8c4ae"][variantIdx % 4];
  const accent = defaultAccent[variantIdx % 4];
  const blush = "rgba(232, 134, 134, 0.36)";

  return {
    hair,
    outfit,
    eyes,
    skin,
    skinShadow,
    accent,
    blush,
    palette: [skin, hair, eyes, outfit, accent, skinShadow],
  };
}

// رسم شخصية بأسلوب أنمي ناعم (أمامي / جانبي / خلفي) بدون أي نص
function drawAnimeFullBody(ctx, x, y, w, h, colors, view = "front", variant = 0) {
  const cx = x + w / 2;
  const headR = Math.min(w * 0.24, h * 0.095);
  const headY = y + h * 0.16;

  // ظل أرضي ناعم
  ctx.save();
  ctx.fillStyle = "rgba(35, 45, 65, 0.12)";
  ctx.beginPath();
  ctx.ellipse(cx, y + h * 0.92, w * 0.26, h * 0.025, 0, 0, Math.PI * 2);
  ctx.fill();

  const lineCol = "#26232a";
  ctx.strokeStyle = lineCol;
  ctx.lineWidth = 2.2;
  ctx.lineJoin = "round";

  // الساقان والحذاء
  const legTop = y + h * 0.62;
  const legBot = y + h * 0.89;
  const legSpread = view === "side" ? 4 : w * 0.1;
  ctx.fillStyle = colors.skin;
  if (view === "side") {
    ctx.beginPath();
    ctx.roundRect(cx - w * 0.07, legTop, w * 0.14, legBot - legTop, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = colors.hair;
    ctx.beginPath();
    ctx.ellipse(cx + w * 0.03, legBot + 5, w * 0.11, h * 0.024, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    for (const dir of [-1, 1]) {
      ctx.fillStyle = colors.skin;
      ctx.beginPath();
      ctx.roundRect(cx + dir * legSpread - w * 0.055, legTop, w * 0.11, legBot - legTop, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = colors.hair;
      ctx.beginPath();
      ctx.ellipse(cx + dir * legSpread, legBot + 5, w * 0.075, h * 0.024, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // الجذع / الزي
  const torsoTop = headY + headR * 1.15;
  const torsoH = h * 0.39;
  const torsoW = view === "side" ? w * 0.34 : w * 0.48;
  ctx.fillStyle = colors.outfit;
  ctx.beginPath();
  ctx.moveTo(cx - torsoW * 0.42, torsoTop);
  ctx.lineTo(cx + torsoW * 0.42, torsoTop);
  ctx.lineTo(cx + torsoW * 0.56, torsoTop + torsoH);
  ctx.quadraticCurveTo(cx, torsoTop + torsoH + 14, cx - torsoW * 0.56, torsoTop + torsoH);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // تظليل الزي
  ctx.fillStyle = "rgba(25, 32, 52, 0.11)";
  ctx.beginPath();
  ctx.moveTo(cx, torsoTop);
  ctx.lineTo(cx + torsoW * 0.42, torsoTop);
  ctx.lineTo(cx + torsoW * 0.56, torsoTop + torsoH);
  ctx.lineTo(cx, torsoTop + torsoH + 6);
  ctx.closePath();
  ctx.fill();

  // ياقة أو حزام تفصيلي
  ctx.fillStyle = colors.accent;
  ctx.beginPath();
  ctx.roundRect(cx - torsoW * 0.45, torsoTop + torsoH * 0.52, torsoW * 0.9, 12, 6);
  ctx.fill();
  ctx.stroke();

  // الذراعان
  if (view !== "side") {
    for (const dir of [-1, 1]) {
      ctx.fillStyle = colors.outfit;
      ctx.beginPath();
      ctx.roundRect(cx + dir * (torsoW * 0.48) - w * 0.06, torsoTop + 6, w * 0.12, torsoH * 0.68, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = colors.skin;
      ctx.beginPath();
      ctx.arc(cx + dir * (torsoW * 0.48), torsoTop + torsoH * 0.74, w * 0.055, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = colors.outfit;
    ctx.beginPath();
    ctx.roundRect(cx - w * 0.06, torsoTop + 10, w * 0.13, torsoH * 0.68, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = colors.skin;
    ctx.beginPath();
    ctx.arc(cx + w * 0.01, torsoTop + torsoH * 0.75, w * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // الرقبة
  ctx.fillStyle = colors.skinShadow;
  ctx.beginPath();
  ctx.roundRect(cx - headR * 0.28, headY + headR * 0.78, headR * 0.56, headR * 0.55, 6);
  ctx.fill();
  ctx.stroke();

  // الشعر الخلفي
  ctx.fillStyle = colors.hair;
  ctx.beginPath();
  ctx.ellipse(cx, headY + headR * 0.1, headR * 1.18, headR * 1.24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // كعكتان أو خصلات مميزة حسب التنويعة
  if (variant % 2 === 0) {
    for (const dir of [-1, 1]) {
      ctx.fillStyle = colors.hair;
      ctx.beginPath();
      ctx.arc(cx + dir * headR * 0.95, headY - headR * 0.78, headR * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = colors.accent;
      ctx.beginPath();
      ctx.arc(cx + dir * headR * 0.72, headY - headR * 0.55, headR * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = colors.hair;
    ctx.beginPath();
    ctx.ellipse(cx, headY + headR * 0.95, headR * 1.08, headR * 0.92, 0, 0, Math.PI);
    ctx.fill();
    ctx.stroke();
  }

  // الرأس والوجه
  if (view !== "back") {
    ctx.fillStyle = colors.skin;
    ctx.beginPath();
    ctx.ellipse(cx + (view === "side" ? headR * 0.12 : 0), headY + headR * 0.08, headR * 0.92, headR * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // احمرار خدود لطيف
    ctx.fillStyle = colors.blush;
    if (view === "front") {
      ctx.beginPath();
      ctx.ellipse(cx - headR * 0.48, headY + headR * 0.34, headR * 0.18, headR * 0.09, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + headR * 0.48, headY + headR * 0.34, headR * 0.18, headR * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.ellipse(cx + headR * 0.42, headY + headR * 0.34, headR * 0.18, headR * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // عيون أنمي كبيرة لامعة
    const drawEye = (ex, ey, er) => {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(ex, ey, er * 1.05, er * 1.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colors.eyes;
      ctx.beginPath();
      ctx.arc(ex, ey + er * 0.04, er * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#18141a";
      ctx.beginPath();
      ctx.arc(ex, ey + er * 0.08, er * 0.38, 0, Math.PI * 2);
      ctx.fill();
      // لمعات العين
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex - er * 0.28, ey - er * 0.28, er * 0.24, 0, Math.PI * 2);
      ctx.arc(ex + er * 0.26, ey + er * 0.26, er * 0.12, 0, Math.PI * 2);
      ctx.fill();
      // خط الرمش العلوي
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(ex, ey, er * 1.08, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.lineWidth = 2.2;
    };

    if (view === "front") {
      drawEye(cx - headR * 0.36, headY + headR * 0.14, headR * 0.2);
      drawEye(cx + headR * 0.36, headY + headR * 0.14, headR * 0.2);
      // ابتسامة ناعمة
      ctx.strokeStyle = "#8a5a52";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, headY + headR * 0.44, headR * 0.15, 0.2 * Math.PI, 0.8 * Math.PI);
      ctx.stroke();
    } else {
      drawEye(cx + headR * 0.46, headY + headR * 0.14, headR * 0.18);
      ctx.strokeStyle = "#8a5a52";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx + headR * 0.65, headY + headR * 0.46, headR * 0.12, 0.35 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }

    // غرة الشعر الأمامية بخصلات ولمعة
    ctx.fillStyle = colors.hair;
    ctx.beginPath();
    ctx.arc(cx, headY - headR * 0.08, headR * 1.02, Math.PI * 1.05, Math.PI * 1.95);
    ctx.lineTo(cx + headR * 0.72, headY - headR * 0.05);
    ctx.quadraticCurveTo(cx + headR * 0.35, headY - headR * 0.35, cx, headY - headR * 0.06);
    ctx.quadraticCurveTo(cx - headR * 0.35, headY - headR * 0.35, cx - headR * 0.72, headY - headR * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 2;
    ctx.stroke();

    // لمعة شعر ناعمة
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, headY - headR * 0.12, headR * 0.72, Math.PI * 1.22, Math.PI * 1.78);
    ctx.stroke();
  } else {
    // منظر خلفي: خصلات ولمعة شعر خلفية
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, headY - headR * 0.1, headR * 0.72, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHeadExpressionStudy(ctx, x, y, w, h, colors, expr = "smile", variant = 0) {
  const cx = x + w / 2;
  const cy = y + h * 0.56;
  const r = Math.min(w, h) * 0.34;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // خلفية ناعمة محايدة
  const bg = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, Math.max(w, h));
  bg.addColorStop(0, "#ffffff");
  bg.addColorStop(1, "#f4f6fa");
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  // شعر خلفي
  ctx.fillStyle = colors.hair;
  ctx.strokeStyle = "#26232a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 1.18, r * 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (variant % 2 === 0) {
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + dir * r * 0.9, cy - r * 0.76, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // الوجه
  ctx.fillStyle = colors.skin;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.08, r * 0.92, r * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // احمرار خفيف
  ctx.fillStyle = colors.blush;
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.45, cy + r * 0.34, r * 0.18, r * 0.09, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + r * 0.45, cy + r * 0.34, r * 0.18, r * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  // العيون حسب التعبير
  const eyeY = cy + r * 0.12;
  for (const dir of [-1, 1]) {
    const ex = cx + dir * r * 0.35;
    if (expr === "happy") {
      ctx.strokeStyle = "#26232a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ex, eyeY + r * 0.06, r * 0.18, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else {
      const er = expr === "surprised" ? r * 0.23 : r * 0.2;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, er, er * 1.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colors.eyes;
      ctx.beginPath();
      ctx.arc(ex, eyeY, er * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#18141a";
      ctx.beginPath();
      ctx.arc(ex, eyeY + 1, er * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex - er * 0.28, eyeY - er * 0.25, er * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#26232a";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ex, eyeY, er * 1.05, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
  }

  // الفم حسب التعبير
  ctx.strokeStyle = "#8a5a52";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  if (expr === "surprised") {
    ctx.fillStyle = "#d97a7a";
    ctx.ellipse(cx, cy + r * 0.54, r * 0.12, r * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expr === "happy") {
    ctx.fillStyle = "#e08787";
    ctx.arc(cx, cy + r * 0.44, r * 0.2, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.arc(cx, cy + r * 0.44, r * 0.15, 0.22 * Math.PI, 0.78 * Math.PI);
    ctx.stroke();
  }

  // الغرة
  ctx.fillStyle = colors.hair;
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.08, r * 1.02, Math.PI * 1.04, Math.PI * 1.96);
  ctx.lineTo(cx + r * 0.65, cy - r * 0.08);
  ctx.quadraticCurveTo(cx, cy - r * 0.42, cx - r * 0.65, cy - r * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawAccessoryMotif(ctx, x, y, w, h, colors, kind = 0) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.save();
  ctx.fillStyle = "#fafbfd";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#26232a";
  ctx.lineWidth = 2;

  if (kind === 0) {
    // مشبك زهرة / إكسسوار شعر
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      ctx.fillStyle = i % 2 === 0 ? "#ffffff" : colors.accent;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18, 12, 9, a, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = "#f2c96b";
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 1) {
    // تفصيلة نسيج / شارة على الملابس
    ctx.fillStyle = colors.outfit;
    ctx.beginPath();
    ctx.roundRect(cx - 34, cy - 28, 68, 56, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = colors.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // تفصيلة عين / لمعان ورموش
    ctx.fillStyle = colors.skin;
    ctx.fillRect(x + 8, y + 8, w - 16, h - 16);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(cx, cy, 28, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = colors.eyes;
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#18141a";
    ctx.beginPath();
    ctx.arc(cx, cy + 2, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx - 7, cy - 6, 5, 0, Math.PI * 2);
    ctx.arc(cx + 6, cy + 6, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#26232a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  }
  ctx.restore();
}

// تركيب ورقة مرجعية واحدة (1280×800، أبيض، عرضي، بلا أي نص إطلاقاً)
async function composeLocalCandidateSheet(photoDataUrl, variantIdx, desc) {
  const W = 1280;
  const H = 800;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");

  // خلفية بيضاء نقية تماماً
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  const lightingOverlays = [
    { a: "rgba(255, 246, 232, 0.14)", b: "rgba(30, 48, 86, 0.10)" },
    { a: "rgba(232, 244, 255, 0.16)", b: "rgba(62, 42, 76, 0.11)" },
    { a: "rgba(255, 236, 224, 0.15)", b: "rgba(26, 62, 68, 0.11)" },
    { a: "rgba(244, 248, 238, 0.14)", b: "rgba(44, 38, 62, 0.12)" },
  ];
  const grade = lightingOverlays[variantIdx % 4];

  let palette;
  let loadedImg = null;
  if (photoDataUrl) {
    loadedImg = await loadImage(photoDataUrl);
    palette = extractPaletteFromImage(loadedImg);
  }
  const parsed = parseColorsFromDescription(desc, variantIdx);
  if (!palette) palette = parsed.palette;

  const drawFrameBorder = (x, y, w, h) => {
    ctx.strokeStyle = "#e2e6ef";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
  };

  const drawPhotoSlot = (dx, dy, w, h, zoom, flip, yBias = 0.22, filterStr = "") => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(dx, dy, w, h);
    ctx.clip();

    ctx.fillStyle = "#fafbfd";
    ctx.fillRect(dx, dy, w, h);

    if (filterStr) ctx.filter = filterStr;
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

    // تظليل وإضاءة أنمي ناعمة
    const g = ctx.createLinearGradient(dx, dy, dx + w, dy + h);
    g.addColorStop(0, grade.a);
    g.addColorStop(1, grade.b);
    ctx.fillStyle = g;
    ctx.fillRect(dx, dy, w, h);
    ctx.restore();
    drawFrameBorder(dx, dy, w, h);
  };

  const variantFilters = [
    "contrast(1.04) saturate(1.06) brightness(1.03)",
    "contrast(1.09) saturate(0.95) brightness(1.02) hue-rotate(-6deg)",
    "contrast(1.06) saturate(1.12) brightness(1.01) sepia(0.08)",
    "contrast(1.10) saturate(1.02) brightness(1.04) hue-rotate(6deg)",
  ];
  const vf = variantFilters[variantIdx % 4];

  if (loadedImg) {
    // ٣ لقطات جسم كامل (أمامي / جانبي / خلفي)
    drawPhotoSlot(28, 28, 250, 628, 1.0, false, 0.2, vf);
    drawPhotoSlot(294, 28, 250, 628, 1.12, true, 0.18, vf);
    drawPhotoSlot(560, 28, 250, 628, 1.06, true, 0.25, vf + " brightness(0.96)");
    // ٣ دراسات رأس
    drawPhotoSlot(832, 28, 132, 174, 1.95, false, 0.12, vf);
    drawPhotoSlot(976, 28, 132, 174, 2.15, true, 0.1, vf);
    drawPhotoSlot(1120, 28, 132, 174, 2.35, false, 0.14, vf);
    // صدرية كبيرة
    drawPhotoSlot(832, 218, 420, 306, 1.52, false, 0.15, vf);
    // ٣ لقطات تفاصيل وإكسسوارات
    drawPhotoSlot(832, 540, 132, 116, 3.0, false, 0.1, vf);
    drawPhotoSlot(976, 540, 132, 116, 3.2, true, 0.48, vf);
    drawPhotoSlot(1120, 540, 132, 116, 3.5, false, 0.32, vf);
  } else {
    // رسم أنمي نظيف من الوصف النصي (أمامي / جانبي / خلفي)
    const panels = [
      { x: 28, y: 28, w: 250, h: 628, view: "front" },
      { x: 294, y: 28, w: 250, h: 628, view: "side" },
      { x: 560, y: 28, w: 250, h: 628, view: "back" },
    ];
    for (const p of panels) {
      ctx.fillStyle = "#fafbfd";
      ctx.fillRect(p.x, p.y, p.w, p.h);
      drawAnimeFullBody(ctx, p.x, p.y, p.w, p.h, parsed, p.view, variantIdx);
      drawFrameBorder(p.x, p.y, p.w, p.h);
    }
    // ٣ دراسات رأس (تعبيرات مختلفة)
    drawHeadExpressionStudy(ctx, 832, 28, 132, 174, parsed, "smile", variantIdx);
    drawFrameBorder(832, 28, 132, 174);
    drawHeadExpressionStudy(ctx, 976, 28, 132, 174, parsed, "happy", variantIdx);
    drawFrameBorder(976, 28, 132, 174);
    drawHeadExpressionStudy(ctx, 1120, 28, 132, 174, parsed, "surprised", variantIdx);
    drawFrameBorder(1120, 28, 132, 174);
    // صدرية كبيرة
    drawHeadExpressionStudy(ctx, 832, 218, 420, 306, parsed, "smile", variantIdx);
    drawFrameBorder(832, 218, 420, 306);
    // ٣ تفاصيل إكسسوارات
    drawAccessoryMotif(ctx, 832, 540, 132, 116, parsed, 0);
    drawFrameBorder(832, 540, 132, 116);
    drawAccessoryMotif(ctx, 976, 540, 132, 116, parsed, 1);
    drawFrameBorder(976, 540, 132, 116);
    drawAccessoryMotif(ctx, 1120, 540, 132, 116, parsed, 2);
    drawFrameBorder(1120, 540, 132, 116);
  }

  // شريط لوحة الألوان في الأسفل (٦ ألوان متناسقة، بلا أي نص)
  const swW = 118;
  const swH = 82;
  const swY = 686;
  palette.slice(0, 6).forEach((col, i) => {
    const sx = 28 + i * 132;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(sx, swY, swW, swH, 10);
    ctx.fill();
    ctx.strokeStyle = "#d8dde8";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  // نعيد data URL مباشرة (متوافق 100% مع iOS Safari)
  return c.toDataURL("image/jpeg", 0.84);
}

// تحويل رابط صورة من API إلى data URL (لتفادي blob URL ومشاكل الصلاحية)
async function fetchImageUrlAsDataUrl(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(new Error("Failed to read API image response"));
    fr.readAsDataURL(blob);
  });
}

async function generateApiCandidateSheet({ name, desc, photoDataUrl, styleId, variantIdx }) {
  const cfg = getEffectiveConfig().imageApi;
  const style = getStyleById(styleId);
  const sheetPrompt =
    `Landscape anime character reference turnaround sheet on a pure solid white background, NO TEXT, NO LABELS, NO WATERMARK. ` +
    `Layout: full-body front view, side profile view, and back view on the left; 3 expressive head studies top-right; large detailed bust portrait middle-right; 3 accessory/detail close-ups lower-right; clean color palette swatches bar along the bottom. ` +
    `Style: ${style.prompt}. Variation #${variantIdx + 1} with distinct subtle lighting & polish. ` +
    `Character (${name}): ${desc || "faithfully match the provided reference photo"}.`;

  const res = await fetch(cfg.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model || undefined,
      prompt: sheetPrompt,
      reference_image: photoDataUrl || undefined,
      size: "1280x800",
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
  return fetchImageUrlAsDataUrl(imgUrl);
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
      // إتاحة لحظة قصيرة لتحديث واجهة التقدم البصري بسلاسة
      await new Promise((r) => setTimeout(r, 90));
      const sheet = await composeLocalCandidateSheet(photoDataUrl, i, desc);
      results.push(sheet);
    }
  }
  return { sheets: results, viaApi: useApi };
}
