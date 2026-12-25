// إدارة التخزين المحلي: localStorage للحالة وIndexedDB لملفات المقاطع
import { STYLES } from "./i18n.js?v=5";

const STATE_KEY = "animeStudioAntigravity.v1";
const DB_NAME = "anime-studio-clips";
const STORE_NAME = "clips";

export function createEmptyState() {
  return {
    characters: [],
    elements: [], // أماكن وإكسسوارات (Locations & Props) يدرجها المشغّل فقط
    requests: [],
    clips: [],
    wizard: {
      step: 0,
      title: "",
      story: "",
      aspect: "16:9",
      analysis: null,
      characterIds: [],
      scenes: [],
    },
    settings: {
      lang: "ar",
      style: STYLES[0].id,
      autoEmbed: true,
    },
  };
}

export function loadState() {
  const base = createEmptyState();
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    return {
      ...base,
      ...parsed,
      characters: Array.isArray(parsed.characters) ? parsed.characters : [],
      elements: Array.isArray(parsed.elements) ? parsed.elements : [],
      requests: Array.isArray(parsed.requests) ? parsed.requests : [],
      clips: Array.isArray(parsed.clips) ? parsed.clips : [],
      wizard: { ...base.wizard, ...(parsed.wizard || {}) },
      settings: { ...base.settings, ...(parsed.settings || {}) },
    };
  } catch {
    return base;
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err };
  }
}

export function estimateLocalStorageKB() {
  try {
    let bytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const v = localStorage.getItem(k) || "";
      bytes += (k.length + v.length) * 2;
    }
    return Math.round(bytes / 1024);
  } catch {
    return 0;
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbPut(id, blob) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbGet(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function idbDel(id) {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
