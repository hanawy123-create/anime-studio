// محرك تنفيذ التوليد الحقيقي للفيديو (Google Veo عبر Gemini API، Fal.ai / Kling، أو Custom REST)
// ومحرّك المخرج الذكي (AI Director) لتوسيع وتحليل القصص عبر Gemini/OpenAI عند توفّر المفتاح
import { getEffectiveConfig, hasDirectorLlm } from "./config.js?v=5";
import { getStyleById } from "./i18n.js?v=5";

function splitDataUrl(dataUrl) {
  const m = String(dataUrl || "").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------- توليد الفيديو الحقيقي بالحركة والصوت ----------
async function generateVideoViaGeminiVeo(req, cfg, onProgress) {
  const model = cfg.model || "veo-2.0-generate-001";
  const baseUrl = "https://generativelanguage.googleapis.com/v1beta";
  const startEndpoint =
    cfg.endpoint || `${baseUrl}/models/${encodeURIComponent(model)}:predictLongRunning`;
  const url = startEndpoint.includes("key=")
    ? startEndpoint
    : `${startEndpoint}?key=${encodeURIComponent(cfg.apiKey)}`;

  const instance = { prompt: req.prompt };
  // استخدام إطار البداية إن وُجد، أو ورقة الشخصية الأولى كمرجع بصري
  const refImg = req.startFrame || req.characters?.[0]?.sheet || null;
  if (refImg) {
    const parsed = splitDataUrl(refImg);
    if (parsed) {
      instance.image = { bytesBase64Encoded: parsed.data, mimeType: parsed.mimeType };
    }
  }

  const parameters = {
    aspectRatio: req.aspect === "9:16" ? "9:16" : "16:9",
    durationSeconds: Math.max(5, Math.min(8, Number(req.duration) || 8)),
  };

  if (onProgress) onProgress("Submitting to Google Veo…");
  const startRes = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ instances: [instance], parameters }),
  });
  if (!startRes.ok) {
    const txt = await startRes.text().catch(() => "");
    throw new Error(`Veo HTTP ${startRes.status}${txt ? `: ${txt.slice(0, 140)}` : ""}`);
  }
  const op = await startRes.json();
  const opName = op?.name;
  if (!opName) throw new Error("Veo did not return an operation name");

  // متابعة حالة التوليد حتى الجاهزية (حتى ~4 دقائق)
  for (let i = 1; i <= 48; i++) {
    if (onProgress) onProgress(`Rendering anime video (${i * 5}s)…`);
    await sleep(5000);
    const pollUrl = `${baseUrl}/${opName}?key=${encodeURIComponent(cfg.apiKey)}`;
    const pRes = await fetch(pollUrl);
    if (!pRes.ok) throw new Error(`Veo poll HTTP ${pRes.status}`);
    const pData = await pRes.json();
    if (pData.error) throw new Error(pData.error.message || "Veo generation error");
    if (pData.done) {
      const sample =
        pData?.response?.generateVideoResponse?.generatedSamples?.[0] ||
        pData?.response?.videos?.[0];
      const videoUri = sample?.video?.uri || sample?.uri;
      if (sample?.video?.bytesBase64Encoded) {
        const bin = atob(sample.video.bytesBase64Encoded);
        const arr = new Uint8Array(bin.length);
        for (let j = 0; j < bin.length; j++) arr[j] = bin.charCodeAt(j);
        return new Blob([arr], { type: "video/mp4" });
      }
      if (!videoUri) throw new Error("Veo completed without a video URI");
      const dlUrl = videoUri.includes("key=")
        ? videoUri
        : `${videoUri}${videoUri.includes("?") ? "&" : "?"}key=${encodeURIComponent(cfg.apiKey)}`;
      const vRes = await fetch(dlUrl);
      if (!vRes.ok) throw new Error(`Video download HTTP ${vRes.status}`);
      return await vRes.blob();
    }
  }
  throw new Error("Timed out waiting for Veo video generation");
}

async function generateVideoViaFalKling(req, cfg, onProgress) {
  const hasStart = Boolean(req.startFrame || req.characters?.[0]?.sheet);
  let model = cfg.model || (hasStart ? "fal-ai/kling-video/v2.1/master/image-to-video" : "fal-ai/kling-video/v2.1/master/text-to-video");
  if (hasStart && model.endsWith("/text-to-video") && !cfg.endpoint) {
    model = model.replace("/text-to-video", "/image-to-video");
  }
  const endpoint = cfg.endpoint || `https://queue.fal.run/${model}`;

  const payload = {
    prompt: req.prompt,
    duration: Number(req.duration) >= 10 ? "10" : "5",
    aspect_ratio: req.aspect || "16:9",
  };
  const startImg = req.startFrame || req.characters?.[0]?.sheet || null;
  if (startImg) payload.image_url = startImg;
  if (req.endFrame) payload.tail_image_url = req.endFrame;

  if (onProgress) onProgress("Submitting to Kling / Fal.ai…");
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Key ${cfg.apiKey}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Fal/Kling HTTP ${res.status}${txt ? `: ${txt.slice(0, 140)}` : ""}`);
  }
  const data = await res.json();

  // استجابة مباشرة أو عبر طابور Fal
  let finalData = data;
  if (data.status_url || data.response_url) {
    const statusUrl = data.status_url;
    const responseUrl = data.response_url;
    for (let i = 1; i <= 60; i++) {
      if (onProgress) onProgress(`Rendering Kling anime clip (${i * 5}s)…`);
      await sleep(5000);
      const sRes = await fetch(statusUrl, {
        headers: { Authorization: `Key ${cfg.apiKey}` },
      });
      if (!sRes.ok) throw new Error(`Fal poll HTTP ${sRes.status}`);
      const sData = await sRes.json();
      if (sData.status === "COMPLETED") {
        const fRes = await fetch(responseUrl, {
          headers: { Authorization: `Key ${cfg.apiKey}` },
        });
        if (!fRes.ok) throw new Error(`Fal result HTTP ${fRes.status}`);
        finalData = await fRes.json();
        break;
      }
      if (sData.status === "FAILED") {
        throw new Error(sData.error || "Kling / Fal generation failed");
      }
    }
  }

  const videoUrl = finalData?.video?.url || finalData?.video_url || finalData?.url || finalData?.output?.[0];
  if (!videoUrl) throw new Error("Kling / Fal did not return a video URL");
  const vRes = await fetch(videoUrl);
  if (!vRes.ok) throw new Error(`Video download HTTP ${vRes.status}`);
  return await vRes.blob();
}

async function generateVideoViaCustom(req, cfg) {
  const res = await fetch(cfg.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model || undefined,
      prompt: req.prompt,
      duration: req.duration,
      aspect_ratio: req.aspect,
      quality: req.quality || "1080p",
      fps: req.fps || "24",
      tempo: req.tempo || "auto",
      genre: req.genre || "auto",
      dialogue_language: req.dialogueLang || "ar",
      start_frame: req.startFrame || undefined,
      end_frame: req.endFrame || undefined,
      characters: req.characters.map((c) => ({
        name: c.name,
        look: c.look,
        traits: c.traits,
        voice: c.voice,
        style: c.style,
        lock: c.lock,
        sheet: c.sheet,
        photo: c.photo,
      })),
      elements: req.elements || [],
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const videoUrl = data?.video_url || data?.url || data?.output?.[0] || data?.data?.[0]?.url;
  if (!videoUrl) throw new Error("No video URL returned by API");
  const vRes = await fetch(videoUrl);
  if (!vRes.ok) throw new Error(`Video download HTTP ${vRes.status}`);
  return await vRes.blob();
}

export async function executeVideoGeneration(req, onProgress) {
  const cfg = getEffectiveConfig().videoApi;
  if (!cfg.apiKey) throw new Error("Missing Video API key");
  if (cfg.provider === "gemini-veo") return generateVideoViaGeminiVeo(req, cfg, onProgress);
  if (cfg.provider === "fal-kling") return generateVideoViaFalKling(req, cfg, onProgress);
  if (!cfg.endpoint) throw new Error("Missing Video API endpoint");
  return generateVideoViaCustom(req, cfg);
}

// ---------- المخرج الذكي (AI Director): تطوير فكرة قصيرة إلى قصة مشاهد أنمي ----------
export async function brainstormAnimeStory({ idea, styleId, lang = "ar" }) {
  const style = getStyleById(styleId);
  const cleanIdea = String(idea || "").trim();

  if (hasDirectorLlm()) {
    const cfg = getEffectiveConfig().imageApi;
    const instruction =
      lang === "en"
        ? `You are an acclaimed Japanese anime film director. Expand this short premise into a vivid, emotionally engaging 4-to-5-scene anime short script (each scene on its own clear paragraph, rich in visual motion, lighting/shadows, and sound/dialogue cues, strictly 2D anime style: ${style.en}). Keep it concise (120-200 words), safe, and cinematic. Premise: ${cleanIdea}`
        : `أنت مخرج أفلام أنمي محترف. طوّر هذه الفكرة القصيرة إلى نص قصة أنمي متكامل من ٤ إلى ٥ مشاهد مترابطة (كل مشهد في سطر واضح ومستقل، غني بالحركة البصرية والظلال والإضاءة والصوت والحوار بأسلوب: ${style.ar}). اجعل النص مكثفاً وجذاباً وآمناً (١٢٠ إلى ٢٠٠ كلمة بالعربية فقط، بلا عناوين جانبية معقدة). الفكرة: ${cleanIdea}`;

    if (cfg.provider === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: instruction }] }] }),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join("\n").trim();
        if (text) return { text, viaAi: true };
      }
    } else if (cfg.provider === "openai") {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [{ role: "user", content: instruction }],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content?.trim();
        if (text) return { text, viaAi: true };
      }
    }
  }

  // بديل محلي ذكي منظم (بدون اختراع شخصيات مسبقة — يبني على فكرة المستخدم فقط)
  if (lang === "en") {
    return {
      viaAi: false,
      text: [
        `Wide establishing shot introducing the world of "${cleanIdea}", soft anime light drifting across the scene with gentle ambient sound.`,
        `Medium tracking shot as the lead character moves into action around "${cleanIdea}", expressive eyes and flowing hair catching rim highlights.`,
        `Dramatic close-up capturing the turning point of "${cleanIdea}", subtle shadows deepening as music swells and a decisive line is spoken.`,
        `Warm cinematic closing shot resolving "${cleanIdea}" with fluid motion, soft glowing light, and a resonant musical finale.`,
      ].join("\n"),
    };
  }
  return {
    viaAi: false,
    text: [
      `لقطة تأسيسية واسعة تفتح عالم «${cleanIdea}» مع إضاءة أنمي ناعمة وظلال مدروسة وأصوات محيط هادئة.`,
      `لقطة تتبع متوسطة تبدأ فيها الحركة الرئيسية لحدث «${cleanIdea}» مع تعبيرات وجه واضحة وحركة طبيعية للشعر والملابس.`,
      `لقطة قريبة معبّرة للحظة التحوّل في «${cleanIdea}» حيث تتصاعد الموسيقى وتبرز الإضاءة والظلال السينمائية مع حوار مؤثر.`,
      `لقطة ختامية دافئة تنهي «${cleanIdea}» بابتسامة أو طمأنينة وحركة كاميرا ناعمة مع خاتمة موسيقية هادئة.`,
    ].join("\n"),
  };
}
