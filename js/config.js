// إعدادات التوليد — يضع المالك مفاتيحه هنا بنفسه. لا مفاتيح مدمجة إطلاقاً.
// Generation config — the owner fills in their own keys. No keys are bundled.
export const CONFIG = {
  // خدمة توليد فيديو (مثال: Kling / Runway / أي API متوافق) — فارغ = الطلبات تبقى «قيد الانتظار»
  videoApi: { endpoint: "", apiKey: "", model: "" },
  // خدمة توليد صور لأوراق الشخصيات المرسومة بالكامل — فارغ = معاينات مركّبة داخل المتصفح
  imageApi: { endpoint: "", apiKey: "", model: "" },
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
  return {
    videoApi: {
      endpoint: (ov?.videoApi?.endpoint ?? CONFIG.videoApi.endpoint ?? "").trim(),
      apiKey: (ov?.videoApi?.apiKey ?? CONFIG.videoApi.apiKey ?? "").trim(),
      model: (ov?.videoApi?.model ?? CONFIG.videoApi.model ?? "").trim(),
    },
    imageApi: {
      endpoint: (ov?.imageApi?.endpoint ?? CONFIG.imageApi.endpoint ?? "").trim(),
      apiKey: (ov?.imageApi?.apiKey ?? CONFIG.imageApi.apiKey ?? "").trim(),
      model: (ov?.imageApi?.model ?? CONFIG.imageApi.model ?? "").trim(),
    },
  };
}

export function saveRuntimeOverrides(overrides) {
  try {
    const clean = {
      videoApi: {
        endpoint: String(overrides?.videoApi?.endpoint || "").trim(),
        apiKey: String(overrides?.videoApi?.apiKey || "").trim(),
        model: String(overrides?.videoApi?.model || "").trim(),
      },
      imageApi: {
        endpoint: String(overrides?.imageApi?.endpoint || "").trim(),
        apiKey: String(overrides?.imageApi?.apiKey || "").trim(),
        model: String(overrides?.imageApi?.model || "").trim(),
      },
    };
    const isEmpty =
      !clean.videoApi.endpoint &&
      !clean.videoApi.apiKey &&
      !clean.videoApi.model &&
      !clean.imageApi.endpoint &&
      !clean.imageApi.apiKey &&
      !clean.imageApi.model;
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
  return Boolean(c.imageApi.endpoint && c.imageApi.apiKey);
};
