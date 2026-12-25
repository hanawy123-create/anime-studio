// إعدادات محرك الذكاء الاصطناعي — يضع المالك مفاتيحه هنا بنفسه. لا مفاتيح مدمجة إطلاقاً.
// AI Engine Config — the owner fills in their own keys. No keys are bundled.
export const CONFIG = {
  // خدمة توليد أوراق الأنمي والأماكن والإكسسوارات (gemini | fal | openai | custom)
  imageApi: { provider: "gemini", endpoint: "", apiKey: "", model: "gemini-2.5-flash-image" },
  // خدمة توليد فيديو الأنمي بالحركة والصوت (gemini-veo | fal-kling | custom)
  videoApi: { provider: "gemini-veo", endpoint: "", apiKey: "", model: "veo-2.0-generate-001", shareImageKey: true },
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

  const imgKey = (ov?.imageApi?.apiKey ?? CONFIG.imageApi.apiKey ?? "").trim();

  const vidProvider = (ov?.videoApi?.provider ?? CONFIG.videoApi.provider ?? "gemini-veo").trim() || "gemini-veo";
  const shareImageKey = ov?.videoApi?.shareImageKey ?? CONFIG.videoApi.shareImageKey ?? true;
  const defaultVidModel =
    vidProvider === "gemini-veo"
      ? "veo-2.0-generate-001"
      : vidProvider === "fal-kling"
      ? "fal-ai/kling-video/v2.1/master/text-to-video"
      : "";

  let vidKey = (ov?.videoApi?.apiKey ?? CONFIG.videoApi.apiKey ?? "").trim();
  if (!vidKey && shareImageKey) {
    if (vidProvider === "gemini-veo" && imgProvider === "gemini") vidKey = imgKey;
    if (vidProvider === "fal-kling" && imgProvider === "fal") vidKey = imgKey;
  }

  return {
    imageApi: {
      provider: imgProvider,
      endpoint: (ov?.imageApi?.endpoint ?? CONFIG.imageApi.endpoint ?? "").trim(),
      apiKey: imgKey,
      model: (ov?.imageApi?.model ?? CONFIG.imageApi.model ?? defaultImgModel).trim() || defaultImgModel,
    },
    videoApi: {
      provider: vidProvider,
      endpoint: (ov?.videoApi?.endpoint ?? CONFIG.videoApi.endpoint ?? "").trim(),
      apiKey: vidKey,
      rawApiKey: (ov?.videoApi?.apiKey ?? CONFIG.videoApi.apiKey ?? "").trim(),
      model: (ov?.videoApi?.model ?? CONFIG.videoApi.model ?? defaultVidModel).trim() || defaultVidModel,
      shareImageKey: Boolean(shareImageKey),
    },
  };
}

export function saveRuntimeOverrides(overrides) {
  try {
    const clean = {
      imageApi: {
        provider: String(overrides?.imageApi?.provider || "gemini").trim(),
        endpoint: String(overrides?.imageApi?.endpoint || "").trim(),
        apiKey: String(overrides?.imageApi?.apiKey || "").trim(),
        model: String(overrides?.imageApi?.model || "").trim(),
      },
      videoApi: {
        provider: String(overrides?.videoApi?.provider || "gemini-veo").trim(),
        endpoint: String(overrides?.videoApi?.endpoint || "").trim(),
        apiKey: String(overrides?.videoApi?.apiKey || "").trim(),
        model: String(overrides?.videoApi?.model || "").trim(),
        shareImageKey: overrides?.videoApi?.shareImageKey !== false,
      },
    };
    const isEmpty =
      !clean.imageApi.endpoint &&
      !clean.imageApi.apiKey &&
      !clean.videoApi.endpoint &&
      !clean.videoApi.apiKey;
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

export const hasImageApi = () => {
  const c = getEffectiveConfig();
  if (!c.imageApi.apiKey) return false;
  if (["gemini", "openai", "fal"].includes(c.imageApi.provider)) return true;
  return Boolean(c.imageApi.endpoint);
};

export const hasVideoApi = () => {
  const c = getEffectiveConfig();
  if (!c.videoApi.apiKey) return false;
  if (["gemini-veo", "fal-kling"].includes(c.videoApi.provider)) return true;
  return Boolean(c.videoApi.endpoint);
};

export const hasDirectorLlm = () => {
  const c = getEffectiveConfig();
  return Boolean(c.imageApi.apiKey && (c.imageApi.provider === "gemini" || c.imageApi.provider === "openai"));
};
