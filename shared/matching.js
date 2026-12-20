/**
 * Utilidades de normalización y comparación de dominios.
 * Una regla protege al dominio indicado y a todos sus subdominios.
 */

/**
 * Convierte lo que escriba el usuario (URL, host, dominio con www, *.dominio…)
 * en un dominio limpio en minúsculas. Devuelve '' si no es válido.
 */
export function normalizeRule(input) {
  let value = String(input ?? '').trim().toLowerCase();
  if (!value) return '';

  value = value.replace(/^\*\./, '');
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//.test(value) ? value : `https://${value}`;

  try {
    value = new URL(withScheme).hostname;
  } catch {
    value = value
      .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
      .split(/[/?#]/)[0]
      .replace(/:\d+$/, '');
  }

  value = value.replace(/^\.+/, '').replace(/\.+$/, '');

  if (!value || value.includes(' ') || !/^[a-z0-9.-]+$/.test(value)) return '';
  return value;
}

/** ¿El hostname cae dentro de alguna regla (él mismo o un subdominio)? */
export function hostMatchesRule(hostname, rules = []) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!host) return false;

  return rules.some((rule) => {
    const r = String(rule || '').toLowerCase();
    return r && (host === r || host.endsWith(`.${r}`));
  });
}

/**
 * ¿La cookie pertenece a algún dominio protegido?
 * Se compara en ambos sentidos: una regla sobre mail.ejemplo.com también
 * protege la cookie de dominio padre .ejemplo.com que usa ese sitio.
 */
export function cookieMatchesRule(cookieDomain, rules = []) {
  const domain = String(cookieDomain || '').toLowerCase().replace(/^\./, '').replace(/\.$/, '');
  if (!domain) return false;

  return rules.some((rule) => {
    const r = String(rule || '').toLowerCase();
    if (!r) return false;
    return domain === r || domain.endsWith(`.${r}`) || r.endsWith(`.${domain}`);
  });
}
