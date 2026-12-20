/** Ajustes y estadísticas persistidos en chrome.storage.local. */

export const DEFAULT_SETTINGS = {
  history: { enabled: false, intervalMinutes: 60, whitelist: [] },
  cookies: { enabled: false, intervalMinutes: 60, whitelist: [], clearSiteData: false },
  theme: 'dark',
  language: 'es',
};

export const MIN_INTERVAL = 1;
export const MAX_INTERVAL = 10080; // 7 días

function mergeTarget(base, saved) {
  if (!saved || typeof saved !== 'object') return { ...base, whitelist: [] };

  const interval = Number(saved.intervalMinutes);
  const whitelist = Array.isArray(saved.whitelist)
    ? [...new Set(saved.whitelist.map((rule) => String(rule).toLowerCase()).filter(Boolean))]
    : [];

  return {
    enabled: saved.enabled === true,
    intervalMinutes:
      Number.isFinite(interval) && interval >= MIN_INTERVAL
        ? Math.min(Math.round(interval), MAX_INTERVAL)
        : base.intervalMinutes,
    whitelist,
  };
}

export function mergeSettings(saved) {
  if (!saved || typeof saved !== 'object') {
    return structuredClone(DEFAULT_SETTINGS);
  }
  const cookies = mergeTarget(DEFAULT_SETTINGS.cookies, saved.cookies);
  cookies.clearSiteData = saved.cookies?.clearSiteData === true;
  return {
    history: mergeTarget(DEFAULT_SETTINGS.history, saved.history),
    cookies,
    theme: saved.theme === 'light' ? 'light' : 'dark',
    language: saved.language === 'en' ? 'en' : 'es',
  };
}

export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return mergeSettings(settings);
}

export async function saveSettings(settings) {
  await chrome.storage.local.set({ settings });
}

export async function getStats() {
  const { stats } = await chrome.storage.local.get('stats');
  return stats && typeof stats === 'object' ? stats : {};
}

export function clampInterval(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return DEFAULT_SETTINGS.history.intervalMinutes;
  return Math.min(MAX_INTERVAL, Math.max(MIN_INTERVAL, Math.round(number)));
}
