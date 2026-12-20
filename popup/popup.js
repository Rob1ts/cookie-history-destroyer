import { getSettings, saveSettings, getStats, clampInterval } from '../shared/storage.js';
import { normalizeRule, hostMatchesRule } from '../shared/matching.js';
import { translate } from '../shared/i18n.js';

const TARGETS = ['history', 'cookies'];

const state = {
  settings: null,
  stats: {},
  alarms: {},
  tab: null,
  host: '',
  canProtect: false,
};

const els = {
  languageToggle: document.getElementById('language-toggle'),
  themeToggle: document.getElementById('theme-toggle'),
  siteFavicon: document.getElementById('site-favicon'),
  siteFallback: document.getElementById('site-fallback'),
  siteHost: document.getElementById('site-host'),
  siteHint: document.getElementById('site-hint'),
  protect: {
    history: document.getElementById('protect-history'),
    cookies: document.getElementById('protect-cookies'),
  },
  siteDataSwitch: document.getElementById('site-data-switch'),
  toast: document.getElementById('toast'),
};

let toastTimer = 0;
const runTimers = new Map();

const t = (key, vars) => translate(state.settings?.language, key, vars);

init();

async function init() {
  state.settings = await getSettings();
  applyLanguage();

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    state.tab = tab || null;
  } catch {
    state.tab = null;
  }

  if (state.tab?.url) {
    try {
      const url = new URL(state.tab.url);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        state.host = url.hostname;
        state.canProtect = true;
      }
    } catch {
      // URL no parseable → sin protección.
    }
  }

  bindEvents();
  renderSite();
  for (const target of TARGETS) renderTarget(target);
  await refreshMeta();

  chrome.storage.onChanged.addListener(onStorageChanged);
  window.setInterval(renderMeta, 20000);
}

/* ------------------------------------------------------------------ */
/* Persistencia                                                        */
/* ------------------------------------------------------------------ */

async function persist() {
  await saveSettings(state.settings);
}

async function reschedule() {
  try {
    await chrome.runtime.sendMessage({ type: 'reschedule' });
  } catch {
    // El service worker puede tardar en despertar; la próxima acción lo reintenta.
  }
}

/* ------------------------------------------------------------------ */
/* Idioma y tema                                                       */
/* ------------------------------------------------------------------ */

function applyLanguage() {
  const language = state.settings.language;
  document.documentElement.lang = language;

  for (const element of document.querySelectorAll('[data-i18n]')) {
    element.textContent = t(element.dataset.i18n);
  }
  for (const element of document.querySelectorAll('[data-i18n-placeholder]')) {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  }
  for (const element of document.querySelectorAll('[data-i18n-aria]')) {
    element.setAttribute('aria-label', t(element.dataset.i18nAria));
  }
  for (const element of document.querySelectorAll('[data-i18n-title]')) {
    element.title = t(element.dataset.i18nTitle);
  }

  els.languageToggle.textContent = language.toUpperCase();
  const languageAction = language === 'es' ? 'switchToEnglish' : 'switchToSpanish';
  els.languageToggle.title = t(languageAction);
  els.languageToggle.setAttribute('aria-label', t(languageAction));

  applyTheme();
}

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme;
  els.themeToggle.setAttribute(
    'aria-label',
    t(state.settings.theme === 'light' ? 'themeToDark' : 'themeToLight'),
  );
}

async function switchLanguage() {
  resetArmedRuns();
  state.settings.language = state.settings.language === 'es' ? 'en' : 'es';
  await persist();
  applyLanguage();
  renderSite();
  for (const target of TARGETS) renderTarget(target);
}

/* ------------------------------------------------------------------ */
/* Sitio actual                                                        */
/* ------------------------------------------------------------------ */

function renderSite() {
  const host = state.host;
  els.siteHost.textContent = host || (state.tab ? t('internalPage') : t('noActiveTab'));

  if (host && state.tab?.favIconUrl) {
    if (els.siteFavicon.src !== state.tab.favIconUrl) els.siteFavicon.src = state.tab.favIconUrl;
    els.siteFavicon.hidden = false;
    els.siteFallback.hidden = true;
  } else {
    els.siteFavicon.hidden = true;
    els.siteFavicon.removeAttribute('src');
    els.siteFallback.hidden = false;
  }

  const protectedTargets = [];
  for (const target of TARGETS) {
    const button = els.protect[target];
    const on = host ? hostMatchesRule(host, state.settings[target].whitelist) : false;
    if (on) protectedTargets.push(target);

    button.classList.toggle('is-on', on);
    button.setAttribute('aria-pressed', String(on));
    button.disabled = !state.canProtect;
    button.title = !state.canProtect
      ? t('openWebPageTitle')
      : on
        ? t('removeFromWhitelist')
        : t('addToWhitelist');
  }

  if (!state.canProtect) {
    els.siteHint.textContent = t('openWebPageHint');
  } else if (protectedTargets.length === TARGETS.length) {
    els.siteHint.textContent = t('protectedBothHint');
  } else if (protectedTargets.length === 1) {
    const target = protectedTargets[0] === 'history' ? 'historyName' : 'cookiesName';
    els.siteHint.textContent = t('protectedOneHint', { target: t(target) });
  } else {
    els.siteHint.textContent = t('protectHint');
  }
}

async function toggleSiteProtection(target) {
  if (!state.canProtect || !state.host) return;

  const whitelist = state.settings[target].whitelist;
  const matching = whitelist.filter((rule) => hostMatchesRule(state.host, [rule]));

  if (matching.length) {
    const exact = matching.find((rule) => rule === state.host);
    const chosen = exact || [...matching].sort((a, b) => b.length - a.length)[0];
    state.settings[target].whitelist = whitelist.filter((rule) => rule !== chosen);
    await persist();
    renderTarget(target);
    renderSite();
    showToast(t('ruleRemoved', { rule: chosen }));
  } else {
    state.settings[target].whitelist.push(state.host);
    await persist();
    renderTarget(target);
    renderSite();
    showToast(t('domainAdded', { rule: state.host }));
  }
}

/* ------------------------------------------------------------------ */
/* Paneles de historial y cookies                                      */
/* ------------------------------------------------------------------ */

function renderTarget(target) {
  const config = state.settings[target];

  const switchEl = document.querySelector(`[data-switch="${target}"]`);
  switchEl.setAttribute('aria-checked', String(config.enabled));

  if (target === 'cookies') {
    els.siteDataSwitch.setAttribute('aria-checked', String(config.clearSiteData));
  }

  document.getElementById(`${target}-interval`).value = String(config.intervalMinutes);

  for (const preset of document.querySelectorAll(`[data-presets="${target}"] button`)) {
    preset.classList.toggle('is-active', Number(preset.dataset.minutes) === config.intervalMinutes);
  }

  document.querySelector(`[data-count="${target}"]`).textContent = String(config.whitelist.length);

  const chips = document.querySelector(`[data-chips="${target}"]`);
  chips.replaceChildren();

  if (!config.whitelist.length) {
    const empty = document.createElement('li');
    empty.className = 'chips-empty';
    empty.textContent = t('noProtectedDomains');
    chips.append(empty);
  } else {
    for (const rule of config.whitelist) {
      const item = document.createElement('li');
      item.className = 'chip';

      const text = document.createElement('span');
      text.textContent = rule;

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'chip-remove';
      remove.dataset.remove = target;
      remove.dataset.rule = rule;
      remove.setAttribute('aria-label', t('removeRuleAria', { rule }));
      remove.textContent = '×';

      item.append(text, remove);
      chips.append(item);
    }
  }

  renderMetaFor(target);
}

async function commitInterval(target, rawValue) {
  const value = Number(rawValue);
  const input = document.getElementById(`${target}-interval`);

  if (!Number.isFinite(value) || value < 1) {
    input.value = String(state.settings[target].intervalMinutes);
    return;
  }

  const minutes = clampInterval(value);
  state.settings[target].intervalMinutes = minutes;
  await persist();
  await reschedule();
  renderTarget(target);
  showToast(t('cleanupEvery', { interval: formatMinutes(minutes) }));
}

function formatMinutes(minutes) {
  if (minutes % 1440 === 0) return `${minutes / 1440} d`;
  if (minutes % 60 === 0) return `${minutes / 60} h`;
  return `${minutes} min`;
}

async function toggleEnabled(target) {
  const config = state.settings[target];
  config.enabled = !config.enabled;
  await persist();
  await reschedule();
  renderTarget(target);

  if (target === 'history') {
    showToast(t(config.enabled ? 'historyEnabled' : 'historyDisabled'));
  } else {
    showToast(t(config.enabled ? 'cookiesEnabled' : 'cookiesDisabled'));
  }
}

async function toggleSiteData() {
  const config = state.settings.cookies;
  config.clearSiteData = !config.clearSiteData;
  await persist();
  renderTarget('cookies');
  showToast(t(config.clearSiteData ? 'siteDataEnabled' : 'siteDataDisabled'));
}

async function addRule(target, form) {
  const input = form.querySelector('input');
  const rule = normalizeRule(input.value);

  if (!rule) {
    markInvalid(input);
    showToast(t('invalidDomain'));
    return;
  }

  const whitelist = state.settings[target].whitelist;
  if (whitelist.includes(rule)) {
    markInvalid(input);
    showToast(t('domainAlready'));
    return;
  }

  whitelist.push(rule);
  await persist();
  input.value = '';
  renderTarget(target);
  renderSite();
  showToast(t('domainAdded', { rule }));
}

function markInvalid(input) {
  input.classList.remove('is-invalid');
  // Fuerza a reiniciar la animación si se repite el error.
  void input.offsetWidth;
  input.classList.add('is-invalid');
  input.focus();
}

async function removeRule(target, rule) {
  state.settings[target].whitelist = state.settings[target].whitelist.filter((item) => item !== rule);
  await persist();
  renderTarget(target);
  renderSite();
  showToast(t('ruleRemoved', { rule }));
}

/* ------------------------------------------------------------------ */
/* Ejecutar ahora                                                      */
/* ------------------------------------------------------------------ */

function resetArmedRuns() {
  for (const button of document.querySelectorAll('.quick-run')) {
    const timer = runTimers.get(button);
    if (timer) window.clearTimeout(timer);
    runTimers.delete(button);
    button.dataset.armed = '0';
    button.classList.remove('is-armed');
  }
}

function armRun(button) {
  const label = button.querySelector('.run-label');

  if (button.dataset.armed === '1') {
    window.clearTimeout(runTimers.get(button));
    runTimers.delete(button);
    button.dataset.armed = '0';
    button.classList.remove('is-armed');
    label.textContent = t('now');
    return true;
  }

  button.dataset.armed = '1';
  button.classList.add('is-armed');
  label.textContent = t('runConfirm');

  const timer = window.setTimeout(() => {
    button.dataset.armed = '0';
    button.classList.remove('is-armed');
    label.textContent = t('now');
  }, 4000);

  runTimers.set(button, timer);
  return false;
}

async function runNow(button, target) {
  const label = button.querySelector('.run-label');

  button.disabled = true;
  button.classList.add('is-busy');
  label.textContent = t('running');

  try {
    const response = await chrome.runtime.sendMessage({ type: 'runNow', target });
    if (response?.ok) {
      showToast(t('cleanupDone', { deleted: deletedLabel(target, response.deleted) }));
    } else {
      showToast(response?.error || t('cleanupFailed'));
    }
  } catch {
    showToast(t('cleanupFailed'));
  } finally {
    button.disabled = false;
    button.classList.remove('is-busy');
    label.textContent = t('now');
    await refreshMeta();
  }
}

/* ------------------------------------------------------------------ */
/* Metadatos (última y próxima ejecución)                              */
/* ------------------------------------------------------------------ */

async function refreshMeta() {
  const [stats, alarms] = await Promise.all([getStats(), chrome.alarms.getAll()]);
  state.stats = stats;
  state.alarms = Object.fromEntries(alarms.map((alarm) => [alarm.name, alarm]));
  renderMeta();
}

function renderMeta() {
  for (const target of TARGETS) renderMetaFor(target);
}

function renderMetaFor(target) {
  const meta = document.querySelector(`[data-meta="${target}"]`);
  const last = meta.querySelector('[data-last]');
  const next = meta.querySelector('[data-next]');

  const stat = state.stats[target];
  if (stat) {
    last.textContent = stat.error
      ? t('lastError', { time: relativeTime(stat.at) })
      : t('lastRun', { time: relativeTime(stat.at), deleted: deletedLabel(target, stat.deleted) });
  } else {
    last.textContent = t('noRuns');
  }

  const alarm = state.alarms[`chd:${target}`];
  if (!state.settings[target].enabled) {
    next.textContent = t('autoOff');
  } else if (alarm?.scheduledTime) {
    next.textContent = t('nextRun', { time: relativeTime(alarm.scheduledTime) });
  } else {
    next.textContent = t('nextPending');
  }
}

function deletedLabel(target, count) {
  const total = Number(count) || 0;
  const one = total === 1;

  if (target === 'history') {
    return t(one ? 'deletedHistoryOne' : 'deletedHistoryMany', { count: total });
  }
  return t(one ? 'deletedCookiesOne' : 'deletedCookiesMany', { count: total });
}

function relativeTime(timestamp) {
  const delta = Date.now() - Number(timestamp || 0);
  const future = delta < 0;
  const minutes = Math.round(Math.abs(delta) / 60000);

  let value;
  if (minutes < 1) value = t('lessThanMin');
  else if (minutes < 60) value = `${minutes} min`;
  else if (minutes < 1440) value = `${Math.round(minutes / 60)} h`;
  else value = `${Math.round(minutes / 1440)} d`;

  return future ? t('in', { value }) : t('ago', { value });
}

/* ------------------------------------------------------------------ */
/* Eventos                                                             */
/* ------------------------------------------------------------------ */

function bindEvents() {
  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => activateTab(tab.dataset.tab));
  }

  document.querySelector('.tabs').addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const tabs = [...document.querySelectorAll('.tab')];
    const index = tabs.findIndex((tab) => tab.classList.contains('is-active'));
    const next = (index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
    tabs[next].focus();
    activateTab(tabs[next].dataset.tab);
  });

  els.languageToggle.addEventListener('click', () => switchLanguage());

  els.themeToggle.addEventListener('click', async () => {
    state.settings.theme = state.settings.theme === 'light' ? 'dark' : 'light';
    applyTheme();
    await persist();
  });

  els.siteFavicon.addEventListener('error', () => {
    els.siteFavicon.hidden = true;
    els.siteFallback.hidden = false;
  });

  els.siteDataSwitch.addEventListener('click', () => toggleSiteData());

  for (const target of TARGETS) {
    els.protect[target].addEventListener('click', () => toggleSiteProtection(target));

    document
      .querySelector(`[data-switch="${target}"]`)
      .addEventListener('click', () => toggleEnabled(target));

    document.getElementById(`${target}-interval`).addEventListener('change', (event) => {
      commitInterval(target, event.target.value);
    });

    document.querySelector(`[data-presets="${target}"]`).addEventListener('click', (event) => {
      const preset = event.target.closest('button[data-minutes]');
      if (preset) commitInterval(target, preset.dataset.minutes);
    });

    document.querySelector(`[data-add="${target}"]`).addEventListener('submit', (event) => {
      event.preventDefault();
      addRule(target, event.target);
    });

    document.querySelector(`[data-run="${target}"]`).addEventListener('click', (event) => {
      const button = event.currentTarget;
      if (armRun(button)) runNow(button, target);
    });
  }

  document.addEventListener('click', (event) => {
    const remove = event.target.closest('.chip-remove');
    if (remove) removeRule(remove.dataset.remove, remove.dataset.rule);
  });
}

function activateTab(target) {
  for (const tab of document.querySelectorAll('.tab')) {
    const active = tab.dataset.tab === target;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  for (const panel of document.querySelectorAll('.panel')) {
    panel.classList.toggle('is-active', panel.dataset.panel === target);
  }
}

function onStorageChanged(changes, area) {
  if (area !== 'local' || !changes.stats) return;
  state.stats = changes.stats.newValue || {};
  renderMeta();
}

/* ------------------------------------------------------------------ */
/* Aviso                                                               */
/* ------------------------------------------------------------------ */

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => els.toast.classList.remove('is-visible'), 2600);
}
