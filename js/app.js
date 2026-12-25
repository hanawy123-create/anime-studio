// استوديو الأنمي — المنطق الرئيسي للتطبيق
// الحالة: localStorage | ملفات المقاطع: IndexedDB | التوليد الحقيقي: js/config.js
import {
  getEffectiveConfig,
  saveRuntimeOverrides,
  clearRuntimeOverrides,
  hasVideoApi,
  hasImageApi,
} from "./config.js?v=5";
import {
  STYLES,
  CAMERA_FRAMINGS,
  CAMERA_MOTIONS,
  LIGHTING_MOODS,
  GENRES,
  COLOR_MOODS,
  TEMPOS,
  FPS_OPTIONS,
  DIALOGUE_LANGS,
  QUALITIES,
  DICT,
  getStyleById,
  getStyleLabel,
} from "./i18n.js?v=5";
import {
  loadState,
  saveState,
  createEmptyState,
  estimateLocalStorageKB,
  idbPut,
  idbGet,
  idbDel,
} from "./storage.js?v=5";
import {
  readPhotoAsDataUrl,
  generateFourCandidateSheets,
  buildCharacterSheetPrompt,
  generateWorldElementArt,
} from "./sheet-composer.js?v=5";
import {
  detectSafeRewrite,
  analyzeStory,
  breakdownStoryToScenes,
  buildVideoPrompt,
} from "./story-engine.js?v=5";
import {
  executeVideoGeneration,
  brainstormAnimeStory,
} from "./ai-engine.js?v=5";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

let state = loadState();
let activeVideoUrls = [];
let quickStartFrameData = null;
let quickEndFrameData = null;

// ---------- أدوات الترجمة والإشعارات ----------
const lang = () => (state.settings.lang === "en" ? "en" : "ar");
const tr = (key, vars = {}) => {
  const dict = DICT[lang()] || DICT.ar;
  let val = dict[key] ?? DICT.ar[key] ?? key;
  if (typeof val === "string") {
    for (const [k, v] of Object.entries(vars)) {
      val = val.replaceAll(`{${k}}`, String(v));
    }
  }
  return val;
};

function persist() {
  const res = saveState(state);
  if (!res.ok) toast(tr("errQuota"));
}

function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 3800);
}

function setStatus(selector, msg, kind = "") {
  const el = $(selector);
  if (!el) return;
  el.textContent = msg || "";
  el.className = "status-line" + (kind ? ` ${kind}` : "");
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ---------- نافذة تأكيد مخصصة (بديل confirm المتصفح للآيباد) ----------
let confirmResolve = null;
function askConfirm(message) {
  return new Promise((resolve) => {
    confirmResolve = resolve;
    $("#confirmMessage").textContent = message;
    $("#confirmModal").classList.remove("hidden");
  });
}
$("#confirmCancel").onclick = () => {
  $("#confirmModal").classList.add("hidden");
  if (confirmResolve) confirmResolve(false);
  confirmResolve = null;
};
$("#confirmOk").onclick = () => {
  $("#confirmModal").classList.add("hidden");
  if (confirmResolve) confirmResolve(true);
  confirmResolve = null;
};

// ---------- نافذة تكبير الأوراق المرجعية ----------
function openLightbox(imgDataUrl, title, meta = "") {
  $("#lightboxTitle").textContent = title || "";
  $("#lightboxImg").src = imgDataUrl;
  $("#lightboxImg").alt = title || "";
  $("#lightboxMeta").textContent = meta || "";
  $("#lightboxModal").classList.remove("hidden");
}
$("#lightboxClose").onclick = () => $("#lightboxModal").classList.add("hidden");
$("#lightboxModal").onclick = (e) => {
  if (e.target.id === "lightboxModal") $("#lightboxModal").classList.add("hidden");
};

// ---------- تهيئة القوائم المنسدلة ----------
function populateSelectOptions() {
  const l = lang();
  const styleSel = $("#styleSelect");
  const curStyle = getStyleById(state.settings.style).id;
  state.settings.style = curStyle;
  styleSel.innerHTML = STYLES.map(
    (s) => `<option value="${s.id}" ${s.id === curStyle ? "selected" : ""}>${esc(l === "en" ? s.en : s.ar)}</option>`
  ).join("");

  const fill = (sel, items) => {
    const el = $(sel);
    if (!el) return;
    const prev = el.value || items[0].id;
    el.innerHTML = items
      .map((item) => `<option value="${item.id}" ${item.id === prev ? "selected" : ""}>${esc(l === "en" ? item.en : item.ar)}</option>`)
      .join("");
  };
  fill("#quickFraming", CAMERA_FRAMINGS);
  fill("#quickMotion", CAMERA_MOTIONS);
  fill("#quickLighting", LIGHTING_MOODS);
  fill("#quickGenre", GENRES);
  fill("#quickColorMood", COLOR_MOODS);
  fill("#quickTempo", TEMPOS);
  fill("#quickFps", FPS_OPTIONS);
  fill("#quickDialogueLang", DIALOGUE_LANGS);
  fill("#quickQuality", QUALITIES);
}

function updateApiIndicator() {
  const connected = hasVideoApi() || hasImageApi();
  const dot = $("#apiStatusDot");
  const txt = $("#apiStatusText");
  dot.className = "status-dot " + (connected ? "ready" : "local");
  txt.textContent = connected ? tr("apiReady") : tr("apiLocal");
}

function updateTabCounters() {
  $("#countChars").textContent = String(state.characters.length);
  const elCount = $("#countElements");
  if (elCount) elCount.textContent = String((state.elements || []).length);
  $("#countRequests").textContent = String(state.requests.length);
  $("#countClips").textContent = String(state.clips.length);
}

// ---------- نسخ ملفات الشخصيات وإرسال طلبات التوليد ----------
function snapshotCharacters(characterIds) {
  return characterIds
    .map((id) => state.characters.find((c) => c.id === id))
    .filter(Boolean)
    .map((c) =>
      JSON.parse(
        JSON.stringify({
          id: c.id,
          name: c.name,
          look: c.look || c.desc || "",
          traits: c.traits || "",
          voice: c.voice || "",
          desc: c.desc || [c.look, c.traits, c.voice].filter(Boolean).join(" — "),
          style: c.style || state.settings.style,
          sheet: c.sheet,
          photo: c.photo || null,
          lock: true,
          copiedAt: new Date().toISOString(),
        })
      )
    );
}

function extractMentionedElements(desc) {
  const txt = String(desc || "");
  return (state.elements || [])
    .filter((el) => txt.includes(`@${el.name}`))
    .map((el) => JSON.parse(JSON.stringify({ id: el.id, kind: el.kind, name: el.name, desc: el.desc, image: el.image })));
}

function submitSceneRequest({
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
  characterIds = [],
  startFrame = null,
  endFrame = null,
  source = "quick",
  analysis = null,
}) {
  // تضمين الشخصيات المذكورة بـ @ تلقائياً بالإضافة للمختارة
  const autoCharIds = state.characters
    .filter((c) => String(desc || "").includes(`@${c.name}`))
    .map((c) => c.id);
  const mergedCharIds = [...new Set([...characterIds, ...autoCharIds])];
  const copiedChars = snapshotCharacters(mergedCharIds);
  const copiedElements = extractMentionedElements(desc);
  const continuity = state.settings.autoEmbed ? state.clips.slice(0, 3) : [];
  const prompt = buildVideoPrompt({
    desc,
    audio,
    location,
    duration,
    aspect,
    quality,
    genreId,
    colorMoodId,
    tempoId,
    fpsId,
    dialogueLangId,
    framingId,
    motionId,
    lightingId,
    styleId: state.settings.style,
    characters: copiedChars,
    elements: copiedElements,
    hasStartFrame: Boolean(startFrame),
    hasEndFrame: Boolean(endFrame),
    analysis,
    continuityClips: continuity,
  });

  const req = {
    id: uid(),
    desc,
    audio,
    location,
    duration: Math.max(3, Math.min(45, Number(duration) || 10)),
    aspect,
    quality,
    genre: genreId,
    colorMood: colorMoodId,
    tempo: tempoId,
    fps: fpsId,
    dialogueLang: dialogueLangId,
    framingId,
    motionId,
    lightingId,
    source,
    style: state.settings.style,
    prompt,
    startFrame: startFrame || null,
    endFrame: endFrame || null,
    status: "pending",
    createdAt: new Date().toISOString(),
    characters: copiedChars,
    elements: copiedElements,
    noteKey: hasVideoApi() ? "" : "reqWaitingNote",
    note: "",
  };

  state.requests.unshift(req);
  persist();
  renderAll();
  if (hasVideoApi()) runVideoApiForRequest(req);
  return req;
}

async function runVideoApiForRequest(req) {
  if (!hasVideoApi()) {
    req.status = "pending";
    req.noteKey = "reqWaitingNote";
    req.note = "";
    persist();
    renderRequests();
    return;
  }

  req.status = "generating";
  req.noteKey = "";
  req.note = "";
  persist();
  renderRequests();

  try {
    const blob = await executeVideoGeneration(req, (progressText) => {
      req.note = progressText;
      renderRequests();
    });
    await attachClipBlobToRequest(req, blob, `anime-clip-${req.id}.mp4`);
  } catch (err) {
    req.status = "failed";
    req.noteKey = "";
    req.note = tr("errGenFailed", { msg: err.message });
    persist();
    renderRequests();
  }
}

async function attachClipBlobToRequest(req, blob, fileName) {
  if (!blob || (blob.type && !blob.type.startsWith("video/"))) {
    toast(tr("errBadVideo"));
    return;
  }
  const clip = {
    id: uid(),
    requestId: req.id,
    title: req.desc.slice(0, 90),
    fileName: fileName || `anime-clip-${req.id}.mp4`,
    duration: req.duration,
    aspect: req.aspect,
    style: req.style,
    characters: req.characters.map((c) => c.name),
    createdAt: new Date().toISOString(),
  };
  await idbPut(clip.id, blob);
  state.clips.unshift(clip);
  req.status = "done";
  req.noteKey = "";
  req.note = "";
  persist();
  renderAll();
  toast(tr("clipReadyToast"));
}

// ---------- منتقي الشخصيات ----------
function renderCharPicker(container, prefix, selectedIds = []) {
  if (!container) return;
  const set = new Set(selectedIds);
  if (!state.characters.length) {
    container.innerHTML = `<span class="hint-sm">${esc(tr("noCharsYet"))}</span>`;
    return;
  }
  container.innerHTML = state.characters
    .map(
      (c) => `
      <label class="char-pick">
        <input type="checkbox" class="${prefix}-char" value="${esc(c.id)}" ${set.has(c.id) ? "checked" : ""}>
        <img class="char-pick-thumb" src="${c.sheet}" alt="${esc(c.name)}">
        <span>${esc(c.name)}</span>
      </label>`
    )
    .join("");
}

function getPickedIds(prefix) {
  return $$(`.${prefix}-char:checked`).map((el) => el.value);
}

// ---------- عرض طاقم الشخصيات ----------
function renderRoster() {
  const el = $("#roster");
  if (!state.characters.length) {
    el.innerHTML = `
      <div class="empty-state">
        <h3>${esc(tr("emptyRosterTitle"))}</h3>
        <p>${esc(tr("emptyHint"))}</p>
      </div>`;
    return;
  }

  el.innerHTML = state.characters
    .map((c) => {
      const summary = [c.look || c.desc, c.traits, c.voice ? `🎙️ ${c.voice}` : ""].filter(Boolean).join(" · ");
      return `
        <article class="card">
          <img class="sheet-img" src="${c.sheet}" alt="${esc(c.name)}" data-zoom-char="${esc(c.id)}">
          <div>
            <h3>${esc(c.name)}</h3>
            ${summary ? `<p class="subtitle">${esc(summary)}</p>` : ""}
          </div>
          <div class="meta-row">
            <span class="badge done">🔒 ${esc(tr("consistencyLock"))}</span>
            <span class="badge">${esc(getStyleLabel(c.style, lang()))}</span>
          </div>
          <div class="action-bar compact">
            <button class="btn sm subtle" data-zoom-char="${esc(c.id)}" type="button">🔍 ${esc(tr("viewSheet"))}</button>
            <button class="btn sm" data-export-char="${esc(c.id)}" type="button">⬇️ ${esc(tr("exportChar"))}</button>
            <button class="btn sm danger" data-del-char="${esc(c.id)}" type="button">🗑️ ${esc(tr("deleteBtn"))}</button>
          </div>
        </article>`;
    })
    .join("");

  $$("[data-zoom-char]").forEach((node) => {
    node.onclick = () => {
      const c = state.characters.find((x) => x.id === node.dataset.zoomChar);
      if (c) openLightbox(c.sheet, c.name, [c.look || c.desc, c.traits, c.voice].filter(Boolean).join(" · "));
    };
  });

  $$("[data-export-char]").forEach((btn) => {
    btn.onclick = () => {
      const c = state.characters.find((x) => x.id === btn.dataset.exportChar);
      if (!c) return;
      downloadBlob(
        new Blob([JSON.stringify(c, null, 2)], { type: "application/json" }),
        `${c.name.replace(/\s+/g, "_")}.character.json`
      );
    };
  });

  $$("[data-del-char]").forEach((btn) => {
    btn.onclick = async () => {
      const c = state.characters.find((x) => x.id === btn.dataset.delChar);
      if (!c) return;
      const ok = await askConfirm(tr("confirmDeleteChar", { name: c.name }));
      if (!ok) return;
      state.characters = state.characters.filter((x) => x.id !== c.id);
      // إزالتها من اختيارات المعالج الحالية مع الحفاظ على النسخ المجمدة داخل الطلبات السابقة
      state.wizard.characterIds = (state.wizard.characterIds || []).filter((id) => id !== c.id);
      (state.wizard.scenes || []).forEach((s) => {
        s.characterIds = (s.characterIds || []).filter((id) => id !== c.id);
      });
      persist();
      renderAll();
      toast(tr("charDeleted"));
    };
  });
}

// ---------- عرض الطلبات ----------
function statusLabel(st) {
  if (st === "generating") return tr("statusGenerating");
  if (st === "done") return tr("statusDone");
  if (st === "failed") return tr("statusFailed");
  return tr("statusPending");
}

function renderRequests() {
  const el = $("#requestList");
  if (!state.requests.length) {
    el.innerHTML = `
      <div class="empty-state">
        <p>${esc(tr("emptyRequests"))}</p>
      </div>`;
    return;
  }

  el.innerHTML = state.requests
    .map((r) => {
      const sourceLabel = r.source === "studio" ? tr("reqSourceStudio") : tr("reqSourceQuick");
      const showRetry = r.status === "failed" || (r.status === "pending" && hasVideoApi());
      const noteText = r.noteKey ? tr(r.noteKey) : r.note;
      return `
        <article class="card">
          <div class="scene-card-head">
            <h3>${esc(r.desc.slice(0, 120))}${r.desc.length > 120 ? "…" : ""}</h3>
            <span class="badge ${esc(r.status)}">${esc(statusLabel(r.status))}</span>
          </div>
          <div class="meta-row">
            <span class="badge">${esc(sourceLabel)}</span>
            <span class="badge">${esc(getStyleLabel(r.style, lang()))}</span>
            <span class="badge">${r.duration}${esc(tr("secUnit"))} · ${esc(r.aspect)}</span>
            <span class="hint-sm">${new Date(r.createdAt).toLocaleString(lang() === "en" ? "en-US" : "ar")}</span>
          </div>
          ${r.status === "generating" ? `<div class="progress-wrap"><div class="progress-bar indeterminate"></div></div>` : ""}
          ${noteText ? `<p class="hint-sm">${esc(noteText)}</p>` : ""}

          ${
            r.characters.length
              ? `
            <div class="copied-section">
              <div class="copied-title">📋 ${esc(tr("copiedFilesHeading", { n: r.characters.length }))} — ${esc(tr("copiedInsideReq"))}</div>
              <div class="copied-files">
                ${r.characters
                  .map(
                    (c, idx) => `
                  <div class="copied-item">
                    <img src="${c.sheet}" alt="${esc(c.name)}" data-zoom-req="${esc(r.id)}" data-char-idx="${idx}">
                    <div class="copied-item-name" title="${esc(c.name)}">${esc(c.name)}</div>
                    <button class="btn sm subtle" type="button" data-dl-copied="${esc(r.id)}" data-char-idx="${idx}">⬇️ ${esc(tr("exportCopiedChar"))}</button>
                  </div>`
                  )
                  .join("")}
              </div>
            </div>`
              : ""
          }

          <details>
            <summary class="hint-sm" style="cursor:pointer;">${esc(tr("viewPrompt"))}</summary>
            <pre class="prompt-code" style="margin-top:8px;">${esc(r.prompt || r.desc)}</pre>
          </details>

          <div class="action-bar compact">
            <button class="btn sm primary" type="button" data-agy-req="${esc(r.id)}">🤖 ${esc(tr("sendToAgyReq"))}</button>
            <label class="btn sm file-btn">
              <span>🎞️ ${esc(tr("attachMp4"))}</span>
              <input type="file" accept="video/*" data-attach-req="${esc(r.id)}">
            </label>
            ${showRetry ? `<button class="btn sm" type="button" data-retry-req="${esc(r.id)}">🔄 ${esc(tr("retryGen"))}</button>` : ""}
            <button class="btn sm subtle" type="button" data-export-job="${esc(r.id)}">⬇️ ${esc(tr("exportJobJson"))}</button>
            <button class="btn sm subtle" type="button" data-copy-req-prompt="${esc(r.id)}">📋 ${esc(tr("copyPrompt"))}</button>
            <button class="btn sm danger" type="button" data-del-req="${esc(r.id)}">🗑️ ${esc(tr("deleteReq"))}</button>
          </div>
        </article>`;
    })
    .join("");

  $$("[data-zoom-req]").forEach((img) => {
    img.onclick = () => {
      const req = state.requests.find((r) => r.id === img.dataset.zoomReq);
      const ch = req?.characters?.[Number(img.dataset.charIdx)];
      if (ch) openLightbox(ch.sheet, `${ch.name} (${tr("copiedInsideReq")})`, [ch.look || ch.desc, ch.traits, ch.voice].filter(Boolean).join(" · "));
    };
  });

  $$("[data-dl-copied]").forEach((btn) => {
    btn.onclick = () => {
      const req = state.requests.find((r) => r.id === btn.dataset.dlCopied);
      const ch = req?.characters?.[Number(btn.dataset.charIdx)];
      if (!ch) return;
      downloadBlob(
        new Blob([JSON.stringify(ch, null, 2)], { type: "application/json" }),
        `${ch.name.replace(/\s+/g, "_")}.request-copy.character.json`
      );
    };
  });

  $$("[data-attach-req]").forEach((inp) => {
    inp.onchange = async () => {
      const file = inp.files?.[0];
      if (!file) return;
      const req = state.requests.find((r) => r.id === inp.dataset.attachReq);
      if (req) await attachClipBlobToRequest(req, file, file.name);
      inp.value = "";
    };
  });

  $$("[data-retry-req]").forEach((btn) => {
    btn.onclick = () => {
      const req = state.requests.find((r) => r.id === btn.dataset.retryReq);
      if (req) runVideoApiForRequest(req);
    };
  });

  $$("[data-agy-req]").forEach((btn) => {
    btn.onclick = async () => {
      const req = state.requests.find((r) => r.id === btn.dataset.agyReq);
      if (!req) return;
      const cmd = [
        "نفّذ طلب الفيديو التالي عبر Kling AI (kling-video-v4_5_preview) بحركة أنمي 2D وصوت حقيقي:",
        `- المدة: ${req.duration} ثوانٍ | الأبعاد: ${req.aspect} | الجودة: ${req.quality || "1080p"}`,
        `- الأسلوب: ${getStyleLabel(req.style, "ar")}`,
        req.characters?.length
          ? `- الشخصيات المثبّتة: ${req.characters.map((c) => `${c.name} (${c.look || c.desc})`).join(" | ")}`
          : "",
        "",
        req.prompt || req.desc,
      ]
        .filter(Boolean)
        .join("\n");
      try {
        await navigator.clipboard.writeText(cmd);
        toast(tr("agyCmdCopied"));
      } catch {
        toast(tr("promptCopied"));
      }
    };
  });

  $$("[data-export-job]").forEach((btn) => {
    btn.onclick = () => {
      const req = state.requests.find((r) => r.id === btn.dataset.exportJob);
      if (!req) return;
      downloadBlob(
        new Blob([JSON.stringify(req, null, 2)], { type: "application/json" }),
        `anime-job-${req.id}.json`
      );
    };
  });

  $$("[data-copy-req-prompt]").forEach((btn) => {
    btn.onclick = async () => {
      const req = state.requests.find((r) => r.id === btn.dataset.copyReqPrompt);
      if (!req) return;
      try {
        await navigator.clipboard.writeText(req.prompt || req.desc);
        toast(tr("promptCopied"));
      } catch {}
    };
  });

  $$("[data-del-req]").forEach((btn) => {
    btn.onclick = async () => {
      const ok = await askConfirm(tr("confirmDeleteReq"));
      if (!ok) return;
      state.requests = state.requests.filter((r) => r.id !== btn.dataset.delReq);
      persist();
      renderAll();
    };
  });
}

// ---------- عرض مقاطعي الجاهزة + التضمين التلقائي ----------
function revokeVideoUrls() {
  activeVideoUrls.forEach((u) => URL.revokeObjectURL(u));
  activeVideoUrls = [];
}

async function renderClips() {
  revokeVideoUrls();
  const el = $("#clipList");
  if (!state.clips.length) {
    el.innerHTML = `
      <div class="empty-state">
        <p>${esc(tr("emptyClips"))}</p>
      </div>`;
    renderAutoEmbed();
    return;
  }

  el.innerHTML = "";
  for (const clip of state.clips) {
    const blob = await idbGet(clip.id);
    const card = document.createElement("article");
    card.className = "card";
    const metaChars = clip.characters?.length
      ? `<p class="hint-sm">${esc(tr("clipChars"))}: ${clip.characters.map(esc).join("، ")}</p>`
      : "";
    card.innerHTML = `
      <div>
        <h3>${esc(clip.title)}</h3>
        ${metaChars}
      </div>
      <div class="meta-row">
        ${clip.style ? `<span class="badge">${esc(getStyleLabel(clip.style, lang()))}</span>` : ""}
        ${clip.duration ? `<span class="badge">${clip.duration}${esc(tr("secUnit"))} · ${esc(clip.aspect || "16:9")}</span>` : ""}
      </div>
      <div class="action-bar compact">
        <button class="btn sm primary" data-act="save" type="button">💾 ${esc(tr("saveDevice"))}</button>
        <button class="btn sm" data-act="share" type="button">📤 ${esc(tr("sharePublish"))}</button>
        <button class="btn sm danger" data-act="del" type="button">🗑️</button>
      </div>`;

    if (blob) {
      const v = document.createElement("video");
      v.className = "clip-video";
      v.controls = true;
      v.playsInline = true;
      const objUrl = URL.createObjectURL(blob);
      activeVideoUrls.push(objUrl);
      v.src = objUrl;
      card.prepend(v);
    } else {
      card.insertAdjacentHTML("afterbegin", `<p class="hint-sm">${esc(tr("clipMissingBlob"))}</p>`);
    }

    card.querySelector('[data-act="save"]').onclick = () => {
      if (!blob) return;
      downloadBlob(blob, clip.fileName || `clip-${clip.id}.mp4`);
      toast(tr("savedToast"));
    };

    card.querySelector('[data-act="share"]').onclick = async () => {
      if (!blob) return;
      const file = new File([blob], clip.fileName || `clip-${clip.id}.mp4`, { type: blob.type || "video/mp4" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: clip.title });
          return;
        } catch (e) {
          if (e?.name === "AbortError") return;
        }
      }
      downloadBlob(blob, clip.fileName || `clip-${clip.id}.mp4`);
      toast(tr("shareFallback"));
    };

    card.querySelector('[data-act="del"]').onclick = async () => {
      const ok = await askConfirm(tr("confirmDeleteClip"));
      if (!ok) return;
      await idbDel(clip.id);
      state.clips = state.clips.filter((c) => c.id !== clip.id);
      persist();
      renderAll();
    };

    el.appendChild(card);
  }
  renderAutoEmbed();
}

function renderAutoEmbed() {
  const targets = [$("#quickAutoEmbed"), $("#studioAutoEmbed")];
  if (!state.clips.length) {
    targets.forEach((t) => (t.innerHTML = ""));
    return;
  }
  if (!state.settings.autoEmbed) {
    targets.forEach((t) => {
      t.innerHTML = `<p class="hint-sm">${esc(tr("autoEmbedOffNote"))}</p>`;
    });
    return;
  }
  const html = `
    <div class="hint-sm">🎞️ <strong>${esc(tr("autoEmbedHeading"))}</strong></div>
    <div class="auto-embed-list">
      ${state.clips
        .slice(0, 6)
        .map(
          (c) => `
        <div class="embed-chip">
          <span>🎥 ${esc(c.title.slice(0, 44))}</span>
          <button class="btn sm subtle" type="button" data-open-clips="1">${esc(tr("autoEmbedPreviewBtn"))}</button>
        </div>`
        )
        .join("")}
    </div>`;
  targets.forEach((t) => {
    t.innerHTML = html;
    t.querySelectorAll("[data-open-clips]").forEach((btn) => {
      btn.onclick = () => switchTab("clips");
    });
  });
}

// ---------- نافذة الشخصية: ٤ أوراق مرجعية مرشحة ----------
let pendingPhoto = null;
let candidateSheets = [];
let chosenCandidate = -1;
let isGeneratingCandidates = false;

function openCharModal(photoDataUrl = null) {
  pendingPhoto = photoDataUrl;
  candidateSheets = [];
  chosenCandidate = -1;
  $("#candidates").innerHTML = "";
  $("#saveCandidate").classList.add("hidden");
  $("#charProgressWrap").classList.add("hidden");
  $("#charProgressBar").style.width = "0%";
  if (!photoDataUrl) {
    $("#charName").value = "";
    $("#charLook").value = "";
    $("#charTraits").value = "";
    $("#charVoice").value = "";
  }
  updateCharPhotoPreview();
  setStatus("#charStatus", photoDataUrl ? tr("photoSelected") : "", photoDataUrl ? "success" : "");
  $("#charModal").classList.remove("hidden");
  $("#charName").focus();
}

function updateCharPhotoPreview() {
  const prev = $("#charPhotoPreview");
  const clr = $("#clearCharPhoto");
  if (pendingPhoto) {
    prev.src = pendingPhoto;
    prev.classList.remove("hidden");
    clr.classList.remove("hidden");
  } else {
    prev.removeAttribute("src");
    prev.classList.add("hidden");
    clr.classList.add("hidden");
  }
}

$("#charModalClose").onclick = () => $("#charModal").classList.add("hidden");
$("#charModal").onclick = (e) => {
  if (e.target.id === "charModal") $("#charModal").classList.add("hidden");
};
$("#clearCharPhoto").onclick = () => {
  pendingPhoto = null;
  $("#charPhoto").value = "";
  updateCharPhotoPreview();
};
$("#addCharBtn").onclick = () => openCharModal();
$("#quickAddChar").onclick = () => openCharModal();

async function handlePhotoFileInput(file, insideModal = false) {
  if (!file) return;
  try {
    const dataUrl = await readPhotoAsDataUrl(file, {
      errBadPhoto: tr("errBadPhoto"),
      errReadPhoto: tr("errReadPhoto"),
      errOpenPhoto: tr("errOpenPhoto"),
    });
    if (insideModal) {
      pendingPhoto = dataUrl;
      updateCharPhotoPreview();
      setStatus("#charStatus", tr("photoSelected"), "success");
    } else {
      openCharModal(dataUrl);
    }
  } catch (err) {
    if (insideModal) setStatus("#charStatus", `⚠️ ${err.message}`, "error");
    else toast(`⚠️ ${err.message}`);
  }
}

$("#charPhoto").onchange = (e) => {
  handlePhotoFileInput(e.target.files?.[0], true);
  e.target.value = "";
};
for (const id of ["#quickPhoto", "#rosterPhoto"]) {
  $(id).onchange = (e) => {
    handlePhotoFileInput(e.target.files?.[0], false);
    e.target.value = "";
  };
}

function renderCandidates() {
  const wrap = $("#candidates");
  wrap.innerHTML = candidateSheets
    .map(
      (src, i) => `
      <div class="candidate ${i === chosenCandidate ? "selected" : ""}" data-cand-idx="${i}">
        <img src="${src}" alt="${esc(tr("candidateLabel"))} ${i + 1}">
        <div class="candidate-foot">
          <span><strong>${esc(tr("candidateLabel"))} ${i + 1}</strong> · ${
        i === chosenCandidate ? esc(tr("chosenBadge")) : esc(tr("candidateHint"))
      }</span>
          <button class="btn sm subtle" type="button" data-zoom-cand="${i}">🔍 ${esc(tr("zoomSheet"))}</button>
        </div>
      </div>`
    )
    .join("");

  $$("[data-cand-idx]").forEach((el) => {
    el.onclick = (e) => {
      if (e.target.closest("[data-zoom-cand]")) return;
      chosenCandidate = Number(el.dataset.candIdx);
      renderCandidates();
    };
  });

  $$("[data-zoom-cand]").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.zoomCand);
      if (candidateSheets[idx]) {
        openLightbox(
          candidateSheets[idx],
          `${$("#charName").value.trim() || ""} — ${tr("candidateLabel")} ${idx + 1}`
        );
      }
    };
  });
}

$("#genCandidates").onclick = async () => {
  if (isGeneratingCandidates) return;
  const name = $("#charName").value.trim();
  const look = $("#charLook").value.trim();
  const traits = $("#charTraits").value.trim();
  const voice = $("#charVoice").value.trim();
  const combinedDesc = [look, traits, voice].filter(Boolean).join(" — ");

  if (!name) {
    setStatus("#charStatus", tr("errCharName"), "error");
    $("#charName").focus();
    return;
  }
  if (!combinedDesc && !pendingPhoto) {
    setStatus("#charStatus", tr("errCharInput"), "error");
    $("#charLook").focus();
    return;
  }

  isGeneratingCandidates = true;
  const btn = $("#genCandidates");
  btn.disabled = true;
  $("#saveCandidate").classList.add("hidden");
  $("#charProgressWrap").classList.remove("hidden");
  $("#charProgressBar").style.width = "10%";
  setStatus("#charStatus", tr("generatingCandidates"));

  try {
    const { sheets, viaApi } = await generateFourCandidateSheets({
      name,
      desc: combinedDesc,
      photoDataUrl: pendingPhoto,
      styleId: state.settings.style,
      onProgress: (step, total) => {
        $("#charProgressBar").style.width = `${Math.round((step / total) * 100)}%`;
      },
    });
    candidateSheets = sheets;
    chosenCandidate = 0;
    renderCandidates();
    $("#saveCandidate").classList.remove("hidden");
    setStatus("#charStatus", viaApi ? tr("candidatesReadyApi") : tr("candidatesReadyLocal"), "success");
    $("#candidates").scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (err) {
    setStatus("#charStatus", tr("errGenFailed", { msg: err.message }), "error");
  } finally {
    isGeneratingCandidates = false;
    btn.disabled = false;
    setTimeout(() => $("#charProgressWrap").classList.add("hidden"), 450);
  }
};

$("#attachSheetFiles").onchange = async (e) => {
  const files = [...(e.target.files || [])].slice(0, 4);
  e.target.value = "";
  if (!files.length) return;
  try {
    const loaded = [];
    for (const f of files) {
      loaded.push(
        await readPhotoAsDataUrl(f, {
          errBadPhoto: tr("errBadPhoto"),
          errReadPhoto: tr("errReadPhoto"),
          errOpenPhoto: tr("errOpenPhoto"),
        })
      );
    }
    candidateSheets = loaded;
    chosenCandidate = 0;
    renderCandidates();
    $("#saveCandidate").classList.remove("hidden");
    setStatus("#charStatus", tr("attachedSheetsReady", { n: loaded.length }), "success");
    $("#candidates").scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (err) {
    setStatus("#charStatus", `⚠️ ${err.message}`, "error");
  }
};

$("#copySheetPromptBtn").onclick = async () => {
  const name = $("#charName").value.trim();
  const look = $("#charLook").value.trim();
  const traits = $("#charTraits").value.trim();
  const voice = $("#charVoice").value.trim();
  const prompt = buildCharacterSheetPrompt({
    name,
    desc: [look, traits, voice].filter(Boolean).join(" — "),
    styleId: state.settings.style,
    variantIdx: 0,
    hasPhoto: Boolean(pendingPhoto),
  });
  try {
    await navigator.clipboard.writeText(prompt);
    toast(tr("sheetPromptCopied"));
  } catch {
    setStatus("#charStatus", prompt);
  }
};

$("#sendCharToAgy").onclick = async () => {
  const name = $("#charName").value.trim();
  const look = $("#charLook").value.trim();
  const traits = $("#charTraits").value.trim();
  const voice = $("#charVoice").value.trim();
  const prompt = buildCharacterSheetPrompt({
    name,
    desc: [look, traits, voice].filter(Boolean).join(" — "),
    styleId: state.settings.style,
    variantIdx: 0,
    hasPhoto: Boolean(pendingPhoto),
  });
  const cmd = [
    `نفّذ توليد ٤ أوراق مرجعية أنمي 2D للشخصية «${name || "الشخصية"}» عبر Kling Image 4.0 (kling-image-v4_0) على خلفية بيضاء صافية بلا نص:`,
    pendingPhoto ? "(سأرفق صورة الشخصية المرجعية مع هذه الرسالة لتحويلها ١٠٠٪ إلى أنمي)" : "",
    "",
    prompt,
  ]
    .filter(Boolean)
    .join("\n");
  try {
    await navigator.clipboard.writeText(cmd);
    toast(tr("agyCmdCopied"));
    setStatus("#charStatus", tr("agyCmdCopied"), "success");
  } catch {
    setStatus("#charStatus", cmd);
  }
};

$("#openImageApiQuick").onclick = () => {
  openApiModal();
};

$("#saveCandidate").onclick = () => {
  const name = $("#charName").value.trim();
  if (!name) {
    setStatus("#charStatus", tr("errCharName"), "error");
    $("#charName").focus();
    return;
  }
  if (chosenCandidate < 0 || !candidateSheets[chosenCandidate]) return;
  const look = $("#charLook").value.trim();
  const traits = $("#charTraits").value.trim();
  const voice = $("#charVoice").value.trim();
  const newChar = {
    id: uid(),
    name,
    look,
    traits,
    voice,
    desc: [look, traits, voice].filter(Boolean).join(" — "),
    style: state.settings.style,
    sheet: candidateSheets[chosenCandidate],
    photo: pendingPhoto,
    lock: true,
    createdAt: new Date().toISOString(),
  };
  state.characters.push(newChar);
  persist();
  renderAll();
  $("#charModal").classList.add("hidden");
  toast(tr("charSaved"));
};

// ---------- استيراد وتصدير ومسح الكل ----------
async function importCharactersFromFile(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : [data];
    let added = 0;
    for (const c of list) {
      if (c && c.name && c.sheet) {
        state.characters.push({
          id: uid(),
          name: String(c.name),
          look: String(c.look || c.desc || ""),
          traits: String(c.traits || ""),
          voice: String(c.voice || ""),
          desc: String(c.desc || c.look || ""),
          style: getStyleById(c.style || state.settings.style).id,
          sheet: c.sheet,
          photo: c.photo || null,
          lock: true,
          createdAt: new Date().toISOString(),
        });
        added++;
      }
    }
    if (added) {
      persist();
      renderAll();
      toast(tr("importedCount", { n: added }));
    } else {
      toast(tr("importInvalid"));
    }
  } catch {
    toast(tr("importInvalid"));
  }
}

for (const id of ["#quickImport", "#rosterImport"]) {
  $(id).onchange = (e) => {
    if (e.target.files?.[0]) importCharactersFromFile(e.target.files[0]);
    e.target.value = "";
  };
}

$("#exportRoster").onclick = () => {
  if (!state.characters.length) {
    toast(tr("noCharsExport"));
    return;
  }
  downloadBlob(
    new Blob([JSON.stringify(state.characters, null, 2)], { type: "application/json" }),
    "anime-studio-characters.json"
  );
};

$("#deleteAllChars").onclick = async () => {
  if (!state.characters.length) return;
  const ok = await askConfirm(tr("confirmDeleteAll"));
  if (!ok) return;
  state.characters = [];
  state.wizard.characterIds = [];
  (state.wizard.scenes || []).forEach((s) => (s.characterIds = []));
  persist();
  renderAll();
  toast(tr("allCharsDeleted"));
};

// ---------- إطارات البداية والنهاية + إشارات @ ----------
function updateFramePreviews() {
  const sp = $("#quickStartPreview"), sc = $("#clearStartFrame");
  const ep = $("#quickEndPreview"), ec = $("#clearEndFrame");
  if (quickStartFrameData) {
    sp.src = quickStartFrameData;
    sp.classList.remove("hidden");
    sc.classList.remove("hidden");
  } else {
    sp.removeAttribute("src");
    sp.classList.add("hidden");
    sc.classList.add("hidden");
  }
  if (quickEndFrameData) {
    ep.src = quickEndFrameData;
    ep.classList.remove("hidden");
    ec.classList.remove("hidden");
  } else {
    ep.removeAttribute("src");
    ep.classList.add("hidden");
    ec.classList.add("hidden");
  }
}

$("#quickStartFrame").onchange = async (e) => {
  const f = e.target.files?.[0];
  e.target.value = "";
  if (!f) return;
  try {
    quickStartFrameData = await readPhotoAsDataUrl(f, {
      errBadPhoto: tr("errBadPhoto"),
      errReadPhoto: tr("errReadPhoto"),
      errOpenPhoto: tr("errOpenPhoto"),
    });
    updateFramePreviews();
  } catch (err) {
    toast(`⚠️ ${err.message}`);
  }
};
$("#clearStartFrame").onclick = () => {
  quickStartFrameData = null;
  updateFramePreviews();
};
$("#quickEndFrame").onchange = async (e) => {
  const f = e.target.files?.[0];
  e.target.value = "";
  if (!f) return;
  try {
    quickEndFrameData = await readPhotoAsDataUrl(f, {
      errBadPhoto: tr("errBadPhoto"),
      errReadPhoto: tr("errReadPhoto"),
      errOpenPhoto: tr("errOpenPhoto"),
    });
    updateFramePreviews();
  } catch (err) {
    toast(`⚠️ ${err.message}`);
  }
};
$("#clearEndFrame").onclick = () => {
  quickEndFrameData = null;
  updateFramePreviews();
};

function renderMentionChips() {
  const el = $("#quickMentionChips");
  if (!el) return;
  const items = [
    ...state.characters.map((c) => ({ kind: "char", id: c.id, name: c.name, icon: "👤" })),
    ...(state.elements || []).map((x) => ({
      kind: x.kind,
      id: x.id,
      name: x.name,
      icon: x.kind === "prop" ? "🗡️" : "🏞️",
    })),
  ];
  if (!items.length) {
    el.innerHTML = `<span class="hint-sm">${esc(tr("mentionEmpty"))}</span>`;
    return;
  }
  el.innerHTML = items
    .map(
      (it) =>
        `<button class="mention-chip" type="button" data-mention-name="${esc(it.name)}" data-mention-kind="${esc(
          it.kind
        )}" data-mention-id="${esc(it.id)}">${it.icon} @${esc(it.name)}</button>`
    )
    .join("");
  $$("[data-mention-name]").forEach((btn) => {
    btn.onclick = () => {
      const ta = $("#quickDesc");
      const token = `@${btn.dataset.mentionName} `;
      ta.value = (ta.value ? ta.value.trimEnd() + " " : "") + token;
      ta.focus();
      if (btn.dataset.mentionKind === "char") {
        const cb = $(`#quickChars input[value="${CSS.escape(btn.dataset.mentionId)}"]`);
        if (cb) cb.checked = true;
      }
    };
  });
}

// ---------- الوضع السريع ----------
$("#quickSubmit").onclick = () => {
  const descEl = $("#quickDesc");
  const desc = descEl.value.trim();
  if (!desc) {
    setStatus("#quickStatus", tr("errEmptyScene"), "error");
    descEl.focus();
    return;
  }

  const safeBox = $("#quickSafe");
  const safe = detectSafeRewrite(desc, lang());
  if (safe && !safeBox.dataset.bypass) {
    safeBox.innerHTML = `
      <strong>🛟 ${esc(tr("safeTitle"))}</strong>
      <p class="subtitle">${esc(tr("safeBody"))}</p>
      <p class="safe-preview">${esc(safe)}</p>
      <div class="action-bar compact">
        <button class="btn sm primary" id="quickSafeAccept" type="button">✅ ${esc(tr("safeAccept"))}</button>
        <button class="btn sm subtle" id="quickSafeKeep" type="button">${esc(tr("safeKeep"))}</button>
      </div>`;
    safeBox.classList.remove("hidden");
    setStatus("#quickStatus", tr("safeStatusPrompt"));
    $("#quickSafeAccept").onclick = () => {
      descEl.value = safe;
      safeBox.dataset.bypass = "1";
      safeBox.classList.add("hidden");
      $("#quickSubmit").click();
    };
    $("#quickSafeKeep").onclick = () => {
      safeBox.dataset.bypass = "1";
      safeBox.classList.add("hidden");
      $("#quickSubmit").click();
    };
    return;
  }

  delete safeBox.dataset.bypass;
  safeBox.classList.add("hidden");

  const versions = Math.max(1, Math.min(4, Number($("#quickVersions")?.value) || 1));
  for (let v = 0; v < versions; v++) {
    submitSceneRequest({
      desc: versions > 1 ? `${desc} (v${v + 1})` : desc,
      audio: $("#quickAudio").value.trim(),
      duration: Number($("#quickDuration").value) || 10,
      aspect: $("#quickAspect").value,
      quality: $("#quickQuality")?.value || "1080p",
      genreId: $("#quickGenre")?.value || "auto",
      colorMoodId: $("#quickColorMood")?.value || "auto",
      tempoId: $("#quickTempo")?.value || "auto",
      fpsId: $("#quickFps")?.value || "24",
      dialogueLangId: $("#quickDialogueLang")?.value || "ar",
      framingId: $("#quickFraming").value,
      motionId: $("#quickMotion").value,
      lightingId: $("#quickLighting").value,
      characterIds: getPickedIds("quick"),
      startFrame: quickStartFrameData,
      endFrame: quickEndFrameData,
      source: "quick",
    });
  }

  setStatus("#quickStatus", hasVideoApi() ? tr("reqSubmittedApi") : tr("reqSubmittedPending"), "success");
  toast(tr("reqAddedToast"));
};

// ---------- معالج الاستوديو: ٦ خطوات ----------
function renderWizard() {
  const wiz = state.wizard;
  const steps = tr("wizSteps");
  const l = lang();

  $("#wizardSteps").innerHTML = steps
    .map(
      (label, i) => `
      <li class="${i === wiz.step ? "current" : i < wiz.step ? "completed" : ""}" data-wiz-jump="${i}">
        <span class="step-num">${i + 1}</span>
        <span>${esc(label)}</span>
      </li>`
    )
    .join("");

  $$("[data-wiz-jump]").forEach((li) => {
    li.onclick = () => {
      const target = Number(li.dataset.wizJump);
      if (target <= wiz.step) {
        captureWizardStepData();
        wiz.step = target;
        persist();
        renderWizard();
      }
    };
  });

  const body = $("#wizardBody");
  $("#wizardSafe").classList.add("hidden");

  if (wiz.step === 0) {
    body.innerHTML = `
      <div class="form-stack">
        <div class="field-grid cols-2">
          <label class="field">
            <span>${esc(tr("storyTitleLabel"))}</span>
            <input id="wizTitle" type="text" placeholder="${esc(tr("storyTitlePh"))}" value="${esc(wiz.title || "")}">
          </label>
          <label class="field">
            <span>${esc(tr("storyAspectLabel"))}</span>
            <select id="wizAspect">
              ${["16:9", "9:16", "1:1"]
                .map((a) => `<option value="${a}" ${wiz.aspect === a ? "selected" : ""}>${a}</option>`)
                .join("")}
            </select>
          </label>
        </div>
        <div class="action-bar compact">
          <button id="wizDirectorBtn" class="btn sm subtle" type="button">✨ ${esc(tr("directorBrainstormBtn"))}</button>
          <label class="btn sm subtle file-btn">
            <span>📄 ${esc(tr("importScriptBtn"))}</span>
            <input id="wizScriptFile" type="file" accept=".txt,.md,.fountain,text/plain">
          </label>
        </div>
        <label class="field">
          <span>${esc(tr("storyTextLabel"))}</span>
          <textarea id="wizStory" rows="6" placeholder="${esc(tr("storyTextPh"))}">${esc(wiz.story || "")}</textarea>
        </label>
      </div>`;

    $("#wizScriptFile").onchange = async (e) => {
      const f = e.target.files?.[0];
      e.target.value = "";
      if (!f) return;
      const text = (await f.text()).trim();
      if (text) {
        $("#wizStory").value = text;
        if (!$("#wizTitle").value.trim()) $("#wizTitle").value = f.name.replace(/\.[^.]+$/, "");
        captureWizardStepData();
        persist();
      }
    };

    $("#wizDirectorBtn").onclick = async () => {
      const idea = $("#wizStory").value.trim() || $("#wizTitle").value.trim();
      if (!idea) {
        setStatus("#wizardStatus", tr("directorNeedIdea"), "error");
        $("#wizStory").focus();
        return;
      }
      const btn = $("#wizDirectorBtn");
      btn.disabled = true;
      setStatus("#wizardStatus", tr("directorRunning"));
      try {
        const res = await brainstormAnimeStory({ idea, styleId: state.settings.style, lang: lang() });
        $("#wizStory").value = res.text;
        captureWizardStepData();
        persist();
        setStatus("#wizardStatus", res.viaAi ? tr("directorDoneAi") : tr("directorDoneLocal"), "success");
      } catch (err) {
        setStatus("#wizardStatus", tr("errGenFailed", { msg: err.message }), "error");
      } finally {
        btn.disabled = false;
      }
    };
  } else if (wiz.step === 1) {
    if (!wiz.analysis) wiz.analysis = analyzeStory(wiz.story, state.settings.style, l);
    const a = wiz.analysis;
    body.innerHTML = `
      <div class="form-stack">
        <div class="sub-panel">
          <h4>${esc(tr("analysisSummary"))} — ${esc(getStyleLabel(state.settings.style, l))}</h4>
          <p class="hint-sm">${esc(tr("analysisNote"))}</p>
          <div class="field-grid cols-2">
            <label class="field">
              <span>${esc(tr("analysisTone"))}</span>
              <input id="anTone" type="text" value="${esc(a.tone)}">
            </label>
            <label class="field">
              <span>${esc(tr("analysisSetting"))}</span>
              <input id="anSetting" type="text" value="${esc(a.setting)}">
            </label>
            <label class="field">
              <span>${esc(tr("analysisLighting"))}</span>
              <input id="anLighting" type="text" value="${esc(a.lighting)}">
            </label>
            <label class="field">
              <span>${esc(tr("analysisAudio"))}</span>
              <input id="anAudio" type="text" value="${esc(a.audio)}">
            </label>
          </div>
          <label class="field">
            <span>${esc(tr("analysisRoles"))}</span>
            <input id="anRoles" type="text" value="${esc(a.roles)}">
          </label>
        </div>
      </div>`;
  } else if (wiz.step === 2) {
    body.innerHTML = `
      <div class="form-stack">
        <fieldset class="picker-box">
          <legend>${esc(tr("neededCharsLegend"))}</legend>
          <p class="hint-sm" style="margin-bottom:10px;">${esc(tr("neededCharsHint"))}</p>
          <div id="wizChars" class="char-picker"></div>
        </fieldset>
        <div class="action-bar compact">
          <button class="btn primary" id="wizAddChar" type="button">➕ ${esc(tr("addChar"))}</button>
          <label class="btn file-btn">
            <span>📷 ${esc(tr("photoChar"))}</span>
            <input id="wizPhotoChar" type="file" accept="image/*">
          </label>
          <label class="btn file-btn">
            <span>📂 ${esc(tr("importChar"))}</span>
            <input id="wizImportChar" type="file" accept="application/json,.json">
          </label>
        </div>
      </div>`;
    renderCharPicker($("#wizChars"), "wiz", wiz.characterIds || []);
    bindWizCharPicker();
    $("#wizAddChar").onclick = () => openCharModal();
    $("#wizPhotoChar").onchange = (e) => {
      handlePhotoFileInput(e.target.files?.[0], false);
      e.target.value = "";
    };
    $("#wizImportChar").onchange = (e) => {
      if (e.target.files?.[0]) importCharactersFromFile(e.target.files[0]);
      e.target.value = "";
    };
  } else if (wiz.step === 3) {
    if (!wiz.scenes || !wiz.scenes.length) {
      wiz.scenes = breakdownStoryToScenes(wiz.story, wiz.analysis, wiz.characterIds || []);
      persist();
    }
    body.innerHTML = `
      <div class="form-stack">
        <div class="scene-card-head">
          <h3>${esc(tr("sceneBreakdownTitle"))} (${wiz.scenes.length})</h3>
          <button class="btn sm primary" id="wizAddScene" type="button">➕ ${esc(tr("addSceneBtn"))}</button>
        </div>
        ${wiz.scenes
          .map(
            (sc, i) => `
          <div class="scene-card">
            <div class="scene-card-head">
              <strong>${esc(tr("sceneLabel"))} ${i + 1}</strong>
              ${
                wiz.scenes.length > 1
                  ? `<button class="btn sm danger" type="button" data-rm-scene="${i}">🗑️ ${esc(tr("removeSceneBtn"))}</button>`
                  : ""
              }
            </div>
            <label class="field">
              <textarea data-sc-desc="${i}" rows="2" placeholder="${esc(tr("sceneTextPh"))}">${esc(sc.desc)}</textarea>
            </label>
            <label class="field">
              <input type="text" data-sc-loc="${i}" placeholder="${esc(tr("sceneLocationPh"))}" value="${esc(sc.location || "")}">
            </label>
            ${
              state.characters.length
                ? `<div>
                    <span class="hint-sm">${esc(tr("sceneCharsLabel"))}:</span>
                    <div class="char-picker" style="margin-top:6px;">
                      ${state.characters
                        .map(
                          (c) => `
                        <label class="char-pick">
                          <input type="checkbox" data-sc-char="${i}" value="${esc(c.id)}" ${
                            (sc.characterIds || []).includes(c.id) ? "checked" : ""
                          }>
                          <img class="char-pick-thumb" src="${c.sheet}" alt="${esc(c.name)}">
                          <span>${esc(c.name)}</span>
                        </label>`
                        )
                        .join("")}
                    </div>
                  </div>`
                : ""
            }
          </div>`
          )
          .join("")}
      </div>`;

    $$("[data-sc-char]").forEach((cb) => {
      cb.onchange = () => {
        const idx = Number(cb.dataset.scChar);
        if (!wiz.scenes[idx]) return;
        wiz.scenes[idx].characterIds = $$(`[data-sc-char="${idx}"]:checked`).map((el) => el.value);
        wiz.scenes[idx].customChars = true;
        persist();
      };
    });

    $("#wizAddScene").onclick = () => {
      captureWizardStepData();
      wiz.scenes.push({
        id: uid(),
        desc: "",
        location: "",
        duration: 8,
        framing: "medium",
        motion: "gentle-push",
        lighting: wiz.analysis?.lightingId || "soft-studio",
        audio: "",
        characterIds: [...(wiz.characterIds || [])],
      });
      persist();
      renderWizard();
    };

    $$("[data-rm-scene]").forEach((btn) => {
      btn.onclick = () => {
        captureWizardStepData();
        wiz.scenes.splice(Number(btn.dataset.rmScene), 1);
        persist();
        renderWizard();
      };
    });
  } else if (wiz.step === 4) {
    const optHtml = (items, selected) =>
      items
        .map((it) => `<option value="${it.id}" ${it.id === selected ? "selected" : ""}>${esc(l === "en" ? it.en : it.ar)}</option>`)
        .join("");

    body.innerHTML = `
      <div class="form-stack">
        <h3>${esc(tr("shotEditTitle"))}</h3>
        ${wiz.scenes
          .map(
            (sc, i) => `
          <div class="scene-card">
            <div class="scene-card-head">
              <strong>${esc(tr("shotLabel"))} ${i + 1}: ${esc(sc.desc.slice(0, 75))}${sc.desc.length > 75 ? "…" : ""}</strong>
              <span class="badge">${sc.duration}${esc(tr("secUnit"))}</span>
            </div>
            <div class="field-grid cols-4">
              <label class="field">
                <span>${esc(tr("duration"))}</span>
                <input type="number" min="3" max="45" value="${sc.duration}" data-shot-dur="${i}">
              </label>
              <label class="field">
                <span>${esc(tr("cameraFraming"))}</span>
                <select data-shot-framing="${i}">${optHtml(CAMERA_FRAMINGS, sc.framing)}</select>
              </label>
              <label class="field">
                <span>${esc(tr("cameraMotion"))}</span>
                <select data-shot-motion="${i}">${optHtml(CAMERA_MOTIONS, sc.motion)}</select>
              </label>
              <label class="field">
                <span>${esc(tr("lightingMood"))}</span>
                <select data-shot-lighting="${i}">${optHtml(LIGHTING_MOODS, sc.lighting)}</select>
              </label>
            </div>
            <label class="field">
              <span>${esc(tr("audioDesc"))}</span>
              <input type="text" data-shot-audio="${i}" placeholder="${esc(tr("shotAudioPh"))}" value="${esc(sc.audio || "")}">
            </label>
          </div>`
          )
          .join("")}
      </div>`;
  } else if (wiz.step === 5) {
    const continuity = state.settings.autoEmbed ? state.clips.slice(0, 3) : [];
    body.innerHTML = `
      <div class="form-stack">
        <div>
          <h3>${esc(tr("promptsReviewTitle"))}</h3>
          <p class="subtitle">${esc(tr("promptsReviewHint"))}</p>
        </div>
        ${wiz.scenes
          .map((sc, i) => {
            const chars = snapshotCharacters(sc.characterIds || []);
            const prompt = buildVideoPrompt({
              desc: sc.desc,
              audio: sc.audio,
              location: sc.location,
              duration: sc.duration,
              aspect: wiz.aspect || "16:9",
              framingId: sc.framing,
              motionId: sc.motion,
              lightingId: sc.lighting,
              styleId: state.settings.style,
              characters: chars,
              analysis: wiz.analysis,
              continuityClips: continuity,
            });
            const safe = detectSafeRewrite(sc.desc, l);
            return `
              <div class="scene-card">
                <div class="scene-card-head">
                  <strong>${esc(tr("sceneLabel"))} ${i + 1} · ${sc.duration}${esc(tr("secUnit"))} · ${esc(wiz.aspect || "16:9")}</strong>
                  <div class="action-bar compact">
                    <button class="btn sm subtle" type="button" data-copy-wiz="${i}">📋 ${esc(tr("copyPrompt"))}</button>
                    <button class="btn sm primary" type="button" data-send-one="${i}">🚀 ${esc(tr("sendSingleScene"))}</button>
                  </div>
                </div>
                ${
                  safe
                    ? `<div class="safe-box">
                        <strong>🛟 ${esc(tr("safeTitle"))}</strong>
                        <p class="safe-preview">${esc(safe)}</p>
                        <div class="action-bar compact">
                          <button class="btn sm primary" type="button" data-apply-wiz-safe="${i}">✅ ${esc(tr("safeAccept"))}</button>
                        </div>
                      </div>`
                    : ""
                }
                <pre class="prompt-code" id="wizPrompt_${i}">${esc(prompt)}</pre>
              </div>`;
          })
          .join("")}
      </div>`;

    $$("[data-apply-wiz-safe]").forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.applyWizSafe);
        const safe = detectSafeRewrite(wiz.scenes[idx].desc, lang());
        if (safe) {
          wiz.scenes[idx].desc = safe;
          persist();
          renderWizard();
        }
      };
    });

    $$("[data-copy-wiz]").forEach((btn) => {
      btn.onclick = async () => {
        const txt = $(`#wizPrompt_${btn.dataset.copyWiz}`)?.textContent || "";
        try {
          await navigator.clipboard.writeText(txt);
          toast(tr("promptCopied"));
        } catch {}
      };
    });

    $$("[data-send-one]").forEach((btn) => {
      btn.onclick = () => {
        const sc = wiz.scenes[Number(btn.dataset.sendOne)];
        if (!sc) return;
        submitSceneRequest({
          desc: sc.desc,
          audio: sc.audio,
          location: sc.location,
          duration: sc.duration,
          aspect: wiz.aspect || "16:9",
          framingId: sc.framing,
          motionId: sc.motion,
          lightingId: sc.lighting,
          characterIds: sc.characterIds || [],
          source: "studio",
          analysis: wiz.analysis,
        });
        setStatus("#wizardStatus", hasVideoApi() ? tr("reqSubmittedApi") : tr("reqSubmittedPending"), "success");
        toast(tr("reqAddedToast"));
      };
    });
  }

  const backBtn = $("#wizardBack");
  const nextBtn = $("#wizardNext");
  const backArrow = l === "en" ? "←" : "→";
  const nextArrow = l === "en" ? "→" : "←";
  backBtn.disabled = wiz.step === 0;
  backBtn.innerHTML = `<span aria-hidden="true">${backArrow}</span><span>${esc(tr("back"))}</span>`;
  if (wiz.step === 5) {
    nextBtn.innerHTML = `<span>🚀 ${esc(tr("sendAllScenes"))}</span>`;
  } else {
    nextBtn.innerHTML = `<span>${esc(tr("next"))}</span><span aria-hidden="true">${nextArrow}</span>`;
  }
}

function bindWizCharPicker() {
  const wiz = state.wizard;
  $$("#wizChars .wiz-char").forEach((cb) => {
    cb.onchange = () => {
      wiz.characterIds = getPickedIds("wiz");
      if (wiz.scenes?.length) {
        wiz.scenes.forEach((sc) => {
          if (!sc.customChars) sc.characterIds = [...wiz.characterIds];
        });
      }
      persist();
    };
  });
}

function captureWizardStepData() {
  const wiz = state.wizard;
  if (wiz.step === 0) {
    const titleEl = $("#wizTitle");
    const storyEl = $("#wizStory");
    const aspectEl = $("#wizAspect");
    if (titleEl) wiz.title = titleEl.value.trim();
    if (aspectEl) wiz.aspect = aspectEl.value;
    if (storyEl) {
      const nextStory = storyEl.value.trim();
      if (nextStory !== wiz.story) {
        wiz.story = nextStory;
        wiz.analysis = null;
        wiz.scenes = [];
      }
    }
  } else if (wiz.step === 1 && wiz.analysis) {
    wiz.analysis.tone = $("#anTone")?.value.trim() || wiz.analysis.tone;
    wiz.analysis.setting = $("#anSetting")?.value.trim() || wiz.analysis.setting;
    wiz.analysis.lighting = $("#anLighting")?.value.trim() || wiz.analysis.lighting;
    wiz.analysis.audio = $("#anAudio")?.value.trim() || wiz.analysis.audio;
    wiz.analysis.roles = $("#anRoles")?.value.trim() || wiz.analysis.roles;
  } else if (wiz.step === 2) {
    wiz.characterIds = getPickedIds("wiz");
    if (wiz.scenes?.length) {
      wiz.scenes.forEach((sc) => {
        if (!sc.customChars) sc.characterIds = [...wiz.characterIds];
      });
    }
  } else if (wiz.step === 3) {
    wiz.scenes.forEach((sc, i) => {
      const d = $(`[data-sc-desc="${i}"]`);
      const loc = $(`[data-sc-loc="${i}"]`);
      if (d) sc.desc = d.value.trim();
      if (loc) sc.location = loc.value.trim();
      const picked = $$(`[data-sc-char="${i}"]:checked`).map((el) => el.value);
      if (state.characters.length) sc.characterIds = picked;
    });
  } else if (wiz.step === 4) {
    wiz.scenes.forEach((sc, i) => {
      sc.duration = Math.max(3, Math.min(45, Number($(`[data-shot-dur="${i}"]`)?.value) || 8));
      sc.framing = $(`[data-shot-framing="${i}"]`)?.value || sc.framing;
      sc.motion = $(`[data-shot-motion="${i}"]`)?.value || sc.motion;
      sc.lighting = $(`[data-shot-lighting="${i}"]`)?.value || sc.lighting;
      sc.audio = $(`[data-shot-audio="${i}"]`)?.value.trim() || "";
    });
  }
}

$("#wizardBack").onclick = () => {
  if (state.wizard.step > 0) {
    captureWizardStepData();
    state.wizard.step--;
    persist();
    setStatus("#wizardStatus", "");
    renderWizard();
  }
};

$("#wizardNext").onclick = () => {
  const wiz = state.wizard;
  captureWizardStepData();
  setStatus("#wizardStatus", "");

  if (wiz.step === 0) {
    if (!wiz.story) {
      setStatus("#wizardStatus", tr("errWriteStory"), "error");
      $("#wizStory")?.focus();
      return;
    }
    if (!wiz.analysis) wiz.analysis = analyzeStory(wiz.story, state.settings.style, lang());
  }

  if (wiz.step === 3) {
    wiz.scenes = wiz.scenes.filter((s) => s.desc.trim());
    if (!wiz.scenes.length) {
      setStatus("#wizardStatus", tr("errNeedScenes"), "error");
      return;
    }
  }

  if (wiz.step === 5) {
    // فحص الصياغة الآمنة لكل المشاهد قبل الإرسال الجماعي
    const safeBox = $("#wizardSafe");
    const riskyIdx = wiz.scenes.findIndex((s) => detectSafeRewrite(s.desc, lang()));
    if (riskyIdx >= 0 && !safeBox.dataset.bypass) {
      const safeTxt = detectSafeRewrite(wiz.scenes[riskyIdx].desc, lang());
      safeBox.innerHTML = `
        <strong>🛟 ${esc(tr("safeTitle"))} (${esc(tr("sceneLabel"))} ${riskyIdx + 1})</strong>
        <p class="subtitle">${esc(tr("safeBody"))}</p>
        <p class="safe-preview">${esc(safeTxt)}</p>
        <div class="action-bar compact">
          <button class="btn sm primary" id="wizSafeAccept" type="button">✅ ${esc(tr("safeAccept"))}</button>
          <button class="btn sm subtle" id="wizSafeKeep" type="button">${esc(tr("safeKeep"))}</button>
        </div>`;
      safeBox.classList.remove("hidden");
      setStatus("#wizardStatus", tr("safeStatusPrompt"));
      $("#wizSafeAccept").onclick = () => {
        wiz.scenes[riskyIdx].desc = safeTxt;
        safeBox.classList.add("hidden");
        persist();
        renderWizard();
        $("#wizardNext").click();
      };
      $("#wizSafeKeep").onclick = () => {
        safeBox.dataset.bypass = "1";
        safeBox.classList.add("hidden");
        $("#wizardNext").click();
      };
      return;
    }

    delete safeBox.dataset.bypass;
    safeBox.classList.add("hidden");

    const count = wiz.scenes.length;
    wiz.scenes.forEach((sc) => {
      submitSceneRequest({
        desc: sc.desc,
        audio: sc.audio,
        location: sc.location,
        duration: sc.duration,
        aspect: wiz.aspect || "16:9",
        framingId: sc.framing,
        motionId: sc.motion,
        lightingId: sc.lighting,
        characterIds: sc.characterIds || wiz.characterIds || [],
        source: "studio",
        analysis: wiz.analysis,
      });
    });

    wiz.step = 0;
    persist();
    renderWizard();
    setStatus(
      "#wizardStatus",
      `${count} — ${hasVideoApi() ? tr("reqSubmittedApi") : tr("reqSubmittedPending")}`,
      "success"
    );
    toast(tr("reqAddedToast"));
    return;
  }

  wiz.step++;
  persist();
  renderWizard();
};

$("#wizardReset").onclick = () => {
  state.wizard = createEmptyState().wizard;
  persist();
  setStatus("#wizardStatus", "");
  renderWizard();
};

// ---------- نافذة مرجع الأسلوب و١٣ أسلوباً ----------
function renderStyleModal() {
  const l = lang();
  const activeId = getStyleById(state.settings.style).id;
  const def = STYLES[0];
  $("#styleHeroTitle").textContent = l === "en" ? def.en : def.ar;
  $("#styleGallery").innerHTML = STYLES.map((s) => {
    const isActive = s.id === activeId;
    return `
      <div class="style-card ${isActive ? "active" : ""}">
        <div class="scene-card-head">
          <strong>${esc(l === "en" ? s.en : s.ar)}</strong>
          ${isActive ? `<span class="badge done">${esc(tr("activeStyleBadge"))}</span>` : ""}
        </div>
        <div class="swatches">
          ${s.swatches.map((hex) => `<span class="swatch" style="background:${hex}"></span>`).join("")}
        </div>
        <p class="hint-sm">${esc(l === "en" ? s.descEn : s.descAr)}</p>
        ${
          !isActive
            ? `<button class="btn sm subtle" type="button" data-pick-style="${s.id}">${esc(tr("selectStyleBtn"))}</button>`
            : ""
        }
      </div>`;
  }).join("");

  $$("[data-pick-style]").forEach((btn) => {
    btn.onclick = () => {
      state.settings.style = btn.dataset.pickStyle;
      persist();
      populateSelectOptions();
      renderStyleModal();
      renderWizard();
      $("#styleModal").classList.add("hidden");
    };
  });
}

$("#openStyleModal").onclick = () => {
  renderStyleModal();
  $("#styleModal").classList.remove("hidden");
};
$("#styleModalClose").onclick = () => $("#styleModal").classList.add("hidden");
$("#styleModal").onclick = (e) => {
  if (e.target.id === "styleModal") $("#styleModal").classList.add("hidden");
};

// ---------- مكتبة العالم: الأماكن والإكسسوارات (Locations & Props) ----------
function switchCharSubtab(mode) {
  const isEl = mode === "elements";
  $("#subtabCharsBtn").classList.toggle("active", !isEl);
  $("#subtabElementsBtn").classList.toggle("active", isEl);
  $("#subpanelChars").classList.toggle("hidden", isEl);
  $("#subpanelElements").classList.toggle("hidden", !isEl);
}
$("#subtabCharsBtn").onclick = () => switchCharSubtab("chars");
$("#subtabElementsBtn").onclick = () => switchCharSubtab("elements");

function openElementModal(kind = "location") {
  $("#elKind").value = kind;
  $("#elName").value = "";
  $("#elDesc").value = "";
  setStatus("#elStatus", "");
  $("#elModal").classList.remove("hidden");
  $("#elName").focus();
}
$("#addLocationBtn").onclick = () => openElementModal("location");
$("#addPropBtn").onclick = () => openElementModal("prop");
$("#elModalClose").onclick = () => $("#elModal").classList.add("hidden");
$("#elModal").onclick = (e) => {
  if (e.target.id === "elModal") $("#elModal").classList.add("hidden");
};

$("#elSaveBtn").onclick = async () => {
  const kind = $("#elKind").value;
  const name = $("#elName").value.trim();
  const desc = $("#elDesc").value.trim();
  if (!name) {
    setStatus("#elStatus", tr("errCharName"), "error");
    $("#elName").focus();
    return;
  }
  const btn = $("#elSaveBtn");
  btn.disabled = true;
  setStatus("#elStatus", tr("generatingCandidates"));
  try {
    const { image } = await generateWorldElementArt({ kind, name, desc, styleId: state.settings.style });
    if (!Array.isArray(state.elements)) state.elements = [];
    state.elements.unshift({
      id: uid(),
      kind,
      name,
      desc,
      style: state.settings.style,
      image,
      createdAt: new Date().toISOString(),
    });
    persist();
    renderAll();
    $("#elModal").classList.add("hidden");
    toast(tr("elSavedToast"));
  } catch (err) {
    setStatus("#elStatus", tr("errGenFailed", { msg: err.message }), "error");
  } finally {
    btn.disabled = false;
  }
};

function renderElements() {
  const grid = $("#elementsGrid");
  if (!grid) return;
  const list = state.elements || [];
  if (!list.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3>${esc(tr("emptyElementsTitle"))}</h3>
        <p>${esc(tr("emptyElementsHint"))}</p>
      </div>`;
    return;
  }
  grid.innerHTML = list
    .map(
      (el) => `
      <article class="card">
        <img class="sheet-img" src="${el.image}" alt="${esc(el.name)}" data-zoom-el="${esc(el.id)}">
        <div>
          <h3>${el.kind === "prop" ? "🗡️" : "🏞️"} @${esc(el.name)}</h3>
          ${el.desc ? `<p class="subtitle">${esc(el.desc)}</p>` : ""}
        </div>
        <div class="meta-row">
          <span class="badge">${esc(el.kind === "prop" ? tr("elKindProp") : tr("elKindLocation"))}</span>
          <span class="badge">${esc(getStyleLabel(el.style, lang()))}</span>
        </div>
        <div class="action-bar compact">
          <button class="btn sm subtle" data-zoom-el="${esc(el.id)}" type="button">🔍 ${esc(tr("viewSheet"))}</button>
          <button class="btn sm danger" data-del-el="${esc(el.id)}" type="button">🗑️ ${esc(tr("deleteBtn"))}</button>
        </div>
      </article>`
    )
    .join("");

  $$("[data-zoom-el]").forEach((node) => {
    node.onclick = () => {
      const el = (state.elements || []).find((x) => x.id === node.dataset.zoomEl);
      if (el) openLightbox(el.image, `@${el.name}`, el.desc);
    };
  });
  $$("[data-del-el]").forEach((btn) => {
    btn.onclick = async () => {
      const el = (state.elements || []).find((x) => x.id === btn.dataset.delEl);
      if (!el) return;
      const ok = await askConfirm(tr("confirmDeleteEl", { name: el.name }));
      if (!ok) return;
      state.elements = (state.elements || []).filter((x) => x.id !== el.id);
      persist();
      renderAll();
      toast(tr("elDeletedToast"));
    };
  });
}

// ---------- نافذة إعدادات الـAPI ----------
function syncImageProviderFields() {
  const prov = $("#apiImageProvider").value;
  const endpointField = $("#apiImageEndpointField");
  const hint = $("#apiImageProviderHint");
  const modelInp = $("#apiImageModel");
  endpointField.classList.toggle("hidden", prov !== "custom");
  hint.classList.toggle("hidden", prov !== "gemini");
  const knownDefaults = ["", "gemini-2.5-flash-image", "gpt-image-1", "fal-ai/nano-banana-pro/edit"];
  if (knownDefaults.includes(modelInp.value.trim())) {
    if (prov === "gemini") modelInp.value = "gemini-2.5-flash-image";
    else if (prov === "openai") modelInp.value = "gpt-image-1";
    else if (prov === "fal") modelInp.value = "fal-ai/nano-banana-pro/edit";
  }
}

function syncVideoProviderFields() {
  const prov = $("#apiVideoProvider").value;
  const share = $("#apiVideoShareKey").checked;
  $("#apiVideoEndpointField").classList.toggle("hidden", prov !== "custom");
  $("#apiVideoProviderHint").classList.toggle("hidden", prov !== "gemini-veo");
  $("#apiVideoKeyField").classList.toggle("hidden", share && prov !== "custom");
  const modelInp = $("#apiVideoModel");
  const knownDefaults = ["", "veo-2.0-generate-001", "fal-ai/kling-video/v2.1/master/text-to-video"];
  if (knownDefaults.includes(modelInp.value.trim())) {
    if (prov === "gemini-veo") modelInp.value = "veo-2.0-generate-001";
    else if (prov === "fal-kling") modelInp.value = "fal-ai/kling-video/v2.1/master/text-to-video";
  }
}

function openApiModal() {
  const cfg = getEffectiveConfig();
  $("#apiImageProvider").value = cfg.imageApi.provider || "gemini";
  $("#apiImageEndpoint").value = cfg.imageApi.endpoint;
  $("#apiImageKey").value = cfg.imageApi.apiKey;
  $("#apiImageModel").value = cfg.imageApi.model;
  $("#apiVideoProvider").value = cfg.videoApi.provider || "gemini-veo";
  $("#apiVideoShareKey").checked = cfg.videoApi.shareImageKey !== false;
  $("#apiVideoEndpoint").value = cfg.videoApi.endpoint;
  $("#apiVideoKey").value = cfg.videoApi.rawApiKey || "";
  $("#apiVideoModel").value = cfg.videoApi.model;
  syncImageProviderFields();
  syncVideoProviderFields();
  $("#storageUsageText").textContent = `${tr("storageInfo")}: ~${estimateLocalStorageKB()} KB`;
  $("#apiModal").classList.remove("hidden");
}

$("#apiImageProvider").onchange = syncImageProviderFields;
$("#apiVideoProvider").onchange = syncVideoProviderFields;
$("#apiVideoShareKey").onchange = syncVideoProviderFields;
$("#openApiModal").onclick = openApiModal;
$("#apiModalClose").onclick = () => $("#apiModal").classList.add("hidden");
$("#apiModal").onclick = (e) => {
  if (e.target.id === "apiModal") $("#apiModal").classList.add("hidden");
};
$("#saveApiBtn").onclick = () => {
  saveRuntimeOverrides({
    videoApi: {
      provider: $("#apiVideoProvider").value,
      shareImageKey: $("#apiVideoShareKey").checked,
      endpoint: $("#apiVideoEndpoint").value,
      apiKey: $("#apiVideoKey").value,
      model: $("#apiVideoModel").value,
    },
    imageApi: {
      provider: $("#apiImageProvider").value,
      endpoint: $("#apiImageEndpoint").value,
      apiKey: $("#apiImageKey").value,
      model: $("#apiImageModel").value,
    },
  });
  updateApiIndicator();
  renderRequests();
  $("#apiModal").classList.add("hidden");
  toast(tr("apiSavedToast"));
};
$("#clearApiBtn").onclick = () => {
  clearRuntimeOverrides();
  updateApiIndicator();
  renderRequests();
  openApiModal();
  toast(tr("apiClearedToast"));
};

// ---------- الترويسة والتبويبات واللغة ----------
function switchTab(tabName) {
  $$(".tab").forEach((t) => {
    const active = t.dataset.tab === tabName;
    t.classList.toggle("active", active);
    t.setAttribute("aria-selected", active ? "true" : "false");
  });
  $$(".panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabName}`));
}

$$(".tab").forEach((tab) => {
  tab.onclick = () => switchTab(tab.dataset.tab);
});

$("#styleSelect").onchange = () => {
  state.settings.style = $("#styleSelect").value;
  persist();
  renderWizard();
};

const autoToggle = $("#autoEmbedToggle");
autoToggle.checked = state.settings.autoEmbed !== false;
autoToggle.onchange = () => {
  state.settings.autoEmbed = autoToggle.checked;
  persist();
  renderAutoEmbed();
};

function applyLanguage() {
  const en = lang() === "en";
  document.documentElement.lang = en ? "en" : "ar";
  document.documentElement.dir = en ? "ltr" : "rtl";

  $$("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    const translated = tr(key);
    if (typeof translated === "string") el.textContent = translated;
  });

  $$("[data-i18n-ph]").forEach((el) => {
    const key = el.dataset.i18nPh;
    const translated = tr(key);
    if (typeof translated === "string") el.setAttribute("placeholder", translated);
  });

  $("#langToggle").textContent = tr("langToggle");
  populateSelectOptions();
  updateApiIndicator();
  renderWizard();
  renderAll();
}

$("#langToggle").onclick = () => {
  state.settings.lang = lang() === "en" ? "ar" : "en";
  persist();
  applyLanguage();
};

// إغلاق النوافذ بزر Escape
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    ["#charModal", "#elModal", "#styleModal", "#apiModal", "#lightboxModal"].forEach((id) =>
      $(id).classList.add("hidden")
    );
  }
});

function renderAll() {
  const checkedQuick = getPickedIds("quick");
  renderCharPicker($("#quickChars"), "quick", checkedQuick);
  renderMentionChips();
  if (state.wizard.step === 2) {
    renderCharPicker($("#wizChars"), "wiz", state.wizard.characterIds || []);
    bindWizCharPicker();
  }
  renderRoster();
  renderElements();
  renderRequests();
  renderClips();
  updateTabCounters();
}

applyLanguage();
