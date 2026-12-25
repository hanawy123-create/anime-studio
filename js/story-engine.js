// محرك القصة، تفكيك المشاهد، بناء البرومبتات، وإعادة الصياغة الآمنة
import { getStyleById, CAMERA_FRAMINGS, CAMERA_MOTIONS, LIGHTING_MOODS } from "./i18n.js?v=4";

const RISKY_REGEX =
  /(طفل|طفلة|أطفال|رضيع|ابني|ابنتي|صغير|صغيرة).{0,45}(يسقط|تسقط|سقوط|يقع|تقع|خطر|حافة|سطح|شرفة|غرق|حريق|نار|ضرب|إصابة|دم|سكين|سلاح|يصدم|دهس)|(يسقط|تسقط|سقوط|يقع|تقع).{0,35}(من السطح|من الشرفة|من الحافة|من المبنى|على الأرض بقوة)|(child|kid|toddler|baby|daughter|son).{0,45}(fall|falling|edge|roof|balcony|danger|hurt|bleed|drown|fire|hit|weapon|crash)|(falls? from (a )?(roof|balcony|cliff|ledge|building))/i;

export function detectSafeRewrite(desc, lang = "ar") {
  const text = String(desc || "").trim();
  if (!text || !RISKY_REGEX.test(text)) return null;
  if (lang === "en") {
    return (
      "Safe cinematic scene: the character stays completely safe inside a securely fenced area, " +
      "briefly stumbles lightly on flat ground while a caring guardian immediately catches and hugs them — " +
      "no falling, no injury, no actual danger, resolving into warm relief and a bright smile. " +
      `(Adapted safely from: ${text})`
    );
  }
  return (
    "مشهد سينمائي آمن: الشخصية آمنة تماماً داخل مساحة محمية بحاجز واضح ومتين، تتعثر بخفة على أرض مستوية فيمسكها المرافق فوراً ويحتضنها بطمأنينة، " +
    "بلا سقوط ولا إصابة ولا خطر فعلي، وتنتهي اللقطة بابتسامة دافئة وراحة نفسية. " +
    `(مكيّف بأمان من: ${text})`
  );
}

export function analyzeStory(storyText, styleId, lang = "ar") {
  const text = String(storyText || "").trim();
  const style = getStyleById(styleId);
  const lower = text.toLowerCase();

  const isNight = /(ليل|قمر|نجوم|مساء|ظلام|نيون|مطر|night|moon|midnight|neon|rain|evening)/i.test(lower);
  const isSunset = /(غروب|شفق|أصيل|ذهبي|sunset|dusk|golden hour)/i.test(lower);
  const isIndoor = /(غرفة|منزل|بيت|أريكة|مقهى|مكتبة|صف|نافذة|room|house|home|sofa|couch|cafe|library|window|indoor)/i.test(lower);
  const isAction = /(معركة|سباق|قفز|مطاردة|هجوم|سيف|طيران|حماس|battle|race|chase|jump|sword|fly|action|fight)/i.test(lower);
  const isWarm = /(ابتسامة|ضحك|عائلة|صديق|لعب|هدوء|دافئ|أمل|smile|laugh|family|friend|play|calm|warm|hope|cozy)/i.test(lower);

  const tone =
    lang === "en"
      ? isAction
        ? "Energetic, kinetic, and dramatic with strong emotional stakes"
        : isWarm
        ? "Warm, heartfelt, expressive, and comforting"
        : isNight
        ? "Atmospheric, contemplative, and cinematic"
        : "Expressive, story-driven, and emotionally grounded"
      : isAction
      ? "حماسي ومتحرّك بإيقاع سينمائي وتصاعد عاطفي واضح"
      : isWarm
      ? "دافئ، إنساني، لطيف، وغني بالتعبيرات القريبة من القلب"
      : isNight
      ? "شاعري، سينمائي، وهادئ بعمق بصري جذاب"
      : "قصصي متوازن يبرز المشاعر وحركة الشخصيات بوضوح";

  const setting =
    lang === "en"
      ? isIndoor
        ? "Detailed interior space with cozy textures and natural depth"
        : isNight
        ? "Evening/night outdoor environment with atmospheric depth and layered lights"
        : "Open scenic environment supporting fluid character movement"
      : isIndoor
      ? "بيئة داخلية مفصّلة بخامات مريحة وعمق بصري دافئ"
      : isNight
      ? "بيئة خارجية مسائية أو ليلية بعمق جوي وإضاءات موزّعة"
      : "بيئة خارجية رحبة تدعم حركة الشخصيات وانسياب الكاميرا";

  const lightingId = isSunset
    ? "golden-hour"
    : isNight
    ? "night-cinematic"
    : isIndoor
    ? "daylight-window"
    : isAction
    ? "dramatic-rim"
    : "soft-studio";

  const lightingObj = LIGHTING_MOODS.find((l) => l.id === lightingId) || LIGHTING_MOODS[0];
  const lighting = lang === "en" ? lightingObj.en : lightingObj.ar;

  const audio =
    lang === "en"
      ? isAction
        ? "Dynamic orchestral/synth pulse, crisp motion foley, expressive character voice"
        : isNight
        ? "Soft ambient night breeze, delicate piano/strings underscore, intimate dialogue"
        : "Natural room/outdoor ambience, warm melodic anime score, clear character dialogue"
      : isAction
      ? "موسيقى حماسية متصاعدة، مؤثرات حركة واضحة، وحوار حيوي معبّر"
      : isNight
      ? "أصوات ليل هادئة ونسيم لطيف، بيانو شاعري ناعم، وحوار دافئ قريب"
      : "أصوات محيط طبيعية، موسيقى أنمي دافئة، وحوار واضح بنبرة طبيعية";

  // استخراج إشارات الأدوار من نص القصة فقط (دون اختراع شخصيات مسبقة)
  const roleMatches = [];
  const rolePatterns = [
    { re: /(بطل|البطل|شاب|فتى|hero|protagonist|boy)/i, ar: "البطل / الشخصية الرئيسية", en: "Lead Protagonist" },
    { re: /(بطلة|البطلة|فتاة|بنت|طفلة|heroine|girl)/i, ar: "البطلة / الشخصية المحورية", en: "Lead Female Character" },
    { re: /(أب|والد|أم|والدة|أخ|أخت|عائلة|father|mother|parent|brother|sister|family)/i, ar: "شخصية عائلية مرافقة", en: "Supporting Family Character" },
    { re: /(صديق|صديقة|رفيق|زميل|friend|companion|partner)/i, ar: "صديق / رفيق في القصة", en: "Companion / Friend" },
    { re: /(معلم|مدرب|حكيم|حارس|mentor|teacher|guardian)/i, ar: "مرشد أو مرافق حكيم", en: "Mentor / Guardian" },
    { re: /(قط|كلب|طائر|تنين|مخلوق|cat|dog|bird|dragon|creature|pet)/i, ar: "مخلوق أو حيوان أليف مرافق", en: "Companion Pet / Creature" },
  ];
  for (const rp of rolePatterns) {
    if (rp.re.test(text)) roleMatches.push(lang === "en" ? rp.en : rp.ar);
  }
  if (!roleMatches.length) {
    roleMatches.push(lang === "en" ? "Primary story character (assign from roster or create)" : "الشخصية الرئيسية للقصة (اخترها من الطاقم أو أنشئها)");
  }

  return {
    styleId: style.id,
    tone,
    setting,
    lightingId,
    lighting,
    audio,
    roles: roleMatches.join(lang === "en" ? " • " : " • "),
  };
}

export function breakdownStoryToScenes(storyText, analysis, characterIds = []) {
  const raw = String(storyText || "").trim();
  const chunks = raw
    .split(/(?:\n+|[.!?؟؛]+)\s*/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
    .slice(0, 10);

  const list = chunks.length ? chunks : [raw];
  const defaultLighting = analysis?.lightingId || "soft-studio";

  return list.map((desc, idx) => ({
    id: `sc_${Date.now().toString(36)}_${idx}`,
    desc,
    location: "",
    duration: 8,
    framing: idx === 0 ? "wide" : idx === list.length - 1 ? "closeup" : "medium",
    motion: idx === 0 ? "gentle-push" : "tracking",
    lighting: defaultLighting,
    audio: "",
    characterIds: [...characterIds],
  }));
}

export function buildVideoPrompt({
  desc,
  audio = "",
  location = "",
  duration = 10,
  aspect = "16:9",
  quality = "1080p",
  genreId = "auto",
  colorMoodId = "auto",
  tempoId = "auto",
  fpsId = "24",
  dialogueLangId = "ar",
  framingId = "medium",
  motionId = "gentle-push",
  lightingId = "soft-studio",
  styleId = "soft-reference",
  characters = [],
  elements = [],
  hasStartFrame = false,
  hasEndFrame = false,
  analysis = null,
  continuityClips = [],
}) {
  const style = getStyleById(styleId);
  const framing = CAMERA_FRAMINGS.find((f) => f.id === framingId) || CAMERA_FRAMINGS[0];
  const motion = CAMERA_MOTIONS.find((m) => m.id === motionId) || CAMERA_MOTIONS[0];
  const lighting = LIGHTING_MOODS.find((l) => l.id === lightingId) || LIGHTING_MOODS[0];

  const lines = [
    `[2D ANIME VIDEO CLIP — STRICTLY HAND-DRAWN ANIME ANIMATION, NO PHOTOREALISM, NO LIVE-ACTION | ${duration}s | ${aspect} | ${quality} | ${fpsId === "auto" ? "24fps" : fpsId + "fps"} | NATIVE AUDIO ON]`,
    `Scene Action: ${desc}`,
  ];
  if (location) lines.push(`Environment / Location: ${location}`);
  lines.push(`Visual Style: ${style.prompt}`);
  const builderTags = [
    genreId && genreId !== "auto" ? `Genre: ${genreId}` : "",
    colorMoodId && colorMoodId !== "auto" ? `Color Mood: ${colorMoodId}` : "",
    tempoId && tempoId !== "auto" ? `Pacing/Tempo: ${tempoId}` : "",
    dialogueLangId ? `Dialogue Language: ${dialogueLangId}` : "",
  ].filter(Boolean);
  if (builderTags.length) lines.push(`Anime Builder Direction: ${builderTags.join(" | ")}`);
  lines.push(`Camera & Framing: ${framing.prompt}, ${motion.prompt}`);
  lines.push(`Lighting & Shadows: ${lighting.prompt}`);
  if (hasStartFrame || hasEndFrame) {
    lines.push(
      `Keyframe Anchors: ${[hasStartFrame ? "Start Frame locked" : "", hasEndFrame ? "End Frame locked" : ""].filter(Boolean).join(" + ")}`
    );
  }
  lines.push(
    `Motion & Audio (ALWAYS ON): fluid anime character animation, expressive facial micro-movements, lip-synced speech if speaking, natural hair/cloth physics; audio: ${
      audio || analysis?.audio || "synchronized natural ambience, anime cinematic score, and expressive character audio"
    }`
  );
  if (analysis?.tone) lines.push(`Story Tone: ${analysis.tone}`);

  if (characters.length) {
    lines.push("Consistency-Locked Characters (independent identity sheets copied inside request):");
    characters.forEach((c, idx) => {
      const details = [c.look || c.desc, c.traits, c.voice ? `Voice: ${c.voice}` : ""].filter(Boolean).join("; ");
      lines.push(`  ${idx + 1}. @${c.name} [LOCKED]: ${details || "Follow attached reference sheet strictly"}`);
    });
  }

  if (elements.length) {
    lines.push("World Elements (Locations & Props referenced via @):");
    elements.forEach((el, idx) => {
      lines.push(`  ${idx + 1}. @${el.name} [${el.kind}]: ${el.desc || "Follow attached reference"}`);
    });
  }

  if (continuityClips.length) {
    lines.push(
      `Visual Continuity Reference (previous operator clips auto-embedded): ${continuityClips
        .slice(0, 3)
        .map((c) => c.title)
        .join(" | ")}`
    );
  }

  return lines.join("\n");
}
