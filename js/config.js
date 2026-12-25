// إعدادات التوليد — يضع المالك مفاتيحه هنا بنفسه. لا مفاتيح مدمجة إطلاقاً.
// Generation config — the owner fills in their own keys. No keys are bundled.
export const CONFIG = {
  // خدمة توليد فيديو أنمي (حركة وصوت) — فارغ = الطلبات تبقى «قيد الانتظار»
  videoApi: { provider: "custom", endpoint: "", apiKey: "", model: "" },
  // خدمة توليد أوراق شخصيات أنمي مرسومة بالكامل (gemini | openai | fal | custom) — فارغ = معاينة أنمي تخطيطية داخل المتصفح
  imageApi: { provider: "gemini", endpoint: "", apiKey: "", model: "gemini-2.5-flash-image" },
};

const OVERRIDE_KEY = "animeStudioAntigravity.apiOverride.v1";

function loadRuntimeOverrides() {
  try {
    const raw = localStorage.getItem(OVERRIDE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function getEffectiveConfig() {
  const ov = loadRuntimeOverrides();
  const imgProvider = (ov?.imageApi?.provider ?? CONFIG.imageApi.provider ?? "gemini").trim() || "gemini";
  const defaultImgModel =
    imgProvider === "gemini"
      ? "gemini-2.5-flash-image"
      : imgProvider === "openai"
      ? "gpt-image-1"
      : imgProvider === "fal"
      ? "fal-ai/nano-banana-pro/edit"
      : "";
  return {
    videoApi: {
      provider: (ov?.videoApi?.provider ?? CONFIG.videoApi.provider ?? "custom").trim() || "custom",
      endpoint: (ov?.videoApi?.endpoint ?? CONFIG.videoApi.endpoint ?? "").trim(),
      apiKey: (ov?.videoApi?.apiKey ?? CONFIG.videoApi.apiKey ?? "").trim(),
      model: (ov?.videoApi?.model ?? CONFIG.videoApi.model ?? "").trim(),
    },
    imageApi: {
      provider: imgProvider,
      endpoint: (ov?.imageApi?.endpoint ?? CONFIG.imageApi.endpoint ?? "").trim(),
      apiKey: (ov?.imageApi?.apiKey ?? CONFIG.imageApi.apiKey ?? "").trim(),
      model: (ov?.imageApi?.model ?? CONFIG.imageApi.model ?? defaultImgModel).trim() || defaultImgModel,
    },
  };
}

export function saveRuntimeOverrides(overrides) {
  try {
    const clean = {
      videoApi: {
        provider: String(overrides?.videoApi?.provider || "custom").trim(),
        endpoint: String(overrides?.videoApi?.endpoint || "").trim(),
        apiKey: String(overrides?.videoApi?.apiKey || "").trim(),
        model: String(overrides?.videoApi?.model || "").trim(),
      },
      imageApi: {
        provider: String(overrides?.imageApi?.provider || "gemini").trim(),
        endpoint: String(overrides?.imageApi?.endpoint || "").trim(),
        apiKey: String(overrides?.imageApi?.apiKey || "").trim(),
        model: String(overrides?.imageApi?.model || "").trim(),
      },
    };
    const isEmpty =
      !clean.videoApi.endpoint &&
      !clean.videoApi.apiKey &&
      !clean.imageApi.endpoint &&
      !clean.imageApi.apiKey;
    if (isEmpty) localStorage.removeItem(OVERRIDE_KEY);
    else localStorage.setItem(OVERRIDE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function clearRuntimeOverrides() {
  try {
    localStorage.removeItem(OVERRIDE_KEY);
  } catch {}
}

export const hasVideoApi = () => {
  const c = getEffectiveConfig();
  return Boolean(c.videoApi.endpoint && c.videoApi.apiKey);
};

export const hasImageApi = () => {
  const c = getEffectiveConfig();
  if (!c.imageApi.apiKey) return false;
  if (c.imageApi.provider === "gemini" || c.imageApi.provider === "openai" || c.imageApi.provider === "fal") {
    return true;
  }
  return Boolean(c.imageApi.endpoint);
};
