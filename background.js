import { getSettings } from './shared/storage.js';
import { hostMatchesRule, cookieMatchesRule } from './shared/matching.js';

const ALARMS = {
  history: 'chd:history',
  cookies: 'chd:cookies',
};

const LEGACY_ALARMS = ['purga:history', 'purga:cookies'];

const HISTORY_PAGE = 100000;
const DELETE_CHUNK = 25;

/* ------------------------------------------------------------------ */
/* Alarmas                                                             */
/* ------------------------------------------------------------------ */

async function syncAlarms() {
  const settings = await getSettings();
  for (const legacy of LEGACY_ALARMS) await chrome.alarms.clear(legacy);
  await syncAlarm(ALARMS.history, settings.history);
  await syncAlarm(ALARMS.cookies, settings.cookies);
}

async function syncAlarm(name, target) {
  if (!target.enabled) {
    await chrome.alarms.clear(name);
    return;
  }

  const period = Math.max(1, Math.round(target.intervalMinutes));
  const existing = await chrome.alarms.get(name);
  if (existing && Math.round(existing.periodInMinutes) === period) return;

  await chrome.alarms.create(name, { delayInMinutes: period, periodInMinutes: period });
}

chrome.runtime.onInstalled.addListener(() => {
  void syncAlarms();
});

chrome.runtime.onStartup.addListener(() => {
  void syncAlarms();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARMS.history) void runCleanup('history');
  else if (alarm.name === ALARMS.cookies) void runCleanup('cookies');
});

/* ------------------------------------------------------------------ */
/* Limpieza                                                            */
/* ------------------------------------------------------------------ */

async function runCleanup(target) {
  try {
    const deleted = target === 'history' ? await cleanHistory() : await cleanCookies();
    await recordRun(target, deleted, null);
  } catch (error) {
    await recordRun(target, 0, String(error?.message || error));
  }
}

async function recordRun(target, deleted, error) {
  const { stats = {} } = await chrome.storage.local.get('stats');
  stats[target] = { at: Date.now(), deleted, error: error || null };
  await chrome.storage.local.set({ stats });
}

/** Recorre todo el historial por páginas (la API limita cada búsqueda). */
async function collectHistory() {
  const items = new Map();
  let endTime = Date.now();

  for (let page = 0; page < 100; page += 1) {
    const batch = await chrome.history.search({
      text: '',
      startTime: 0,
      endTime,
      maxResults: HISTORY_PAGE,
    });

    for (const item of batch) {
      if (item.url) items.set(item.url, item);
    }
    if (batch.length < HISTORY_PAGE) break;

    const oldest = Math.min(...batch.map((item) => item.lastVisitTime || 0));
    if (!oldest || oldest >= endTime) break;
    endTime = oldest - 1;
  }

  return [...items.values()];
}

async function cleanHistory() {
  const settings = await getSettings();
  const rules = settings.history.whitelist;
  const items = await collectHistory();

  const toDelete = [];
  for (const item of items) {
    let hostname = '';
    try {
      hostname = new URL(item.url).hostname;
    } catch {
      // URL rara (chrome://, datos corruptos…): se borra igualmente.
    }
    if (hostname && hostMatchesRule(hostname, rules)) continue;
    toDelete.push(item.url);
  }

  let deleted = 0;
  for (let i = 0; i < toDelete.length; i += DELETE_CHUNK) {
    const chunk = toDelete.slice(i, i + DELETE_CHUNK);
    const results = await Promise.allSettled(chunk.map((url) => chrome.history.deleteUrl({ url })));
    deleted += results.filter((result) => result.status === 'fulfilled').length;
  }
  return deleted;
}

async function cleanCookies() {
  const settings = await getSettings();
  const rules = settings.cookies.whitelist;
  const cookies = await collectCookies();

  const toDelete = cookies.filter((cookie) => !cookieMatchesRule(cookie.domain, rules));

  let deleted = 0;
  for (let i = 0; i < toDelete.length; i += DELETE_CHUNK) {
    const chunk = toDelete.slice(i, i + DELETE_CHUNK);
    const results = await Promise.allSettled(chunk.map((cookie) => removeCookie(cookie)));
    // cookies.remove resuelve con null si la cookie ya no existía.
    deleted += results.filter((result) => result.status === 'fulfilled' && result.value !== null).length;
  }

  if (settings.cookies.clearSiteData) {
    try {
      await clearOtherSiteData(rules);
    } catch (error) {
      console.warn('No se pudieron borrar otros datos del sitio:', error);
    }
  }

  return deleted;
}

/**
 * Borra almacenamiento, caché y service workers de los orígenes no protegidos.
 * browsingData excluye las cookies del dominio registrable completo; para el
 * resto de almacenamiento la exclusión es por origen exacto, así que además se
 * protegen los orígenes de las pestañas abiertas que caigan bajo una regla.
 */
async function clearOtherSiteData(rules) {
  const origins = new Set();
  for (const rule of rules) {
    origins.add(`http://${rule}`);
    origins.add(`https://${rule}`);
  }

  try {
    for (const tab of await chrome.tabs.query({})) {
      if (!tab.url) continue;
      try {
        const url = new URL(tab.url);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
        if (hostMatchesRule(url.hostname, rules)) origins.add(url.origin);
      } catch {
        // Pestaña sin URL válida.
      }
    }
  } catch {
    // Sin permiso para leer pestañas; se usan solo las reglas.
  }

  const options = { originTypes: { unprotectedWeb: true } };
  if (origins.size) options.excludeOrigins = [...origins];

  await chrome.browsingData.remove(options, {
    cache: true,
    cacheStorage: true,
    fileSystems: true,
    indexedDB: true,
    localStorage: true,
    serviceWorkers: true,
  });
}

/**
 * chrome.cookies.getAll({}) solo devuelve cookies no particionadas.
 * Las cookies particionadas (CHIPS) se piden aparte con un partitionKey.
 */
async function collectCookies() {
  const cookies = await chrome.cookies.getAll({});

  try {
    cookies.push(...(await chrome.cookies.getAll({ partitionKey: {} })));
  } catch {
    // Versiones antiguas del navegador sin soporte de cookies particionadas.
  }

  const unique = new Map();
  for (const cookie of cookies) {
    const key = [
      cookie.storeId,
      cookie.domain,
      cookie.path,
      cookie.name,
      cookie.partitionKey?.topLevelSite || '',
      cookie.partitionKey?.hasCrossSiteAncestor ? '1' : '0',
    ].join('|');
    unique.set(key, cookie);
  }
  return [...unique.values()];
}

function removeCookie(cookie) {
  const domain = cookie.domain.replace(/^\./, '');
  const details = {
    url: `${cookie.secure ? 'https' : 'http'}://${domain}${cookie.path || '/'}`,
    name: cookie.name,
    storeId: cookie.storeId,
  };
  if (cookie.partitionKey) {
    // Hay que pasar la clave completa; con solo topLevelSite no se borra.
    details.partitionKey = cookie.partitionKey;
  }
  return chrome.cookies.remove(details);
}

/* ------------------------------------------------------------------ */
/* Mensajes desde el popup                                             */
/* ------------------------------------------------------------------ */

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then(sendResponse)
    .catch((error) => sendResponse({ ok: false, error: String(error?.message || error) }));
  return true;
});

async function handleMessage(message) {
  if (!message || typeof message !== 'object') return { ok: false, error: 'mensaje no válido' };

  switch (message.type) {
    case 'reschedule':
      await syncAlarms();
      return { ok: true };

    case 'runNow': {
      const target = message.target === 'cookies' ? 'cookies' : 'history';
      const deleted = target === 'history' ? await cleanHistory() : await cleanCookies();
      await recordRun(target, deleted, null);
      return { ok: true, target, deleted };
    }

    case 'clearStats':
      await chrome.storage.local.remove('stats');
      return { ok: true };

    default:
      return { ok: false, error: 'tipo de mensaje desconocido' };
  }
}
