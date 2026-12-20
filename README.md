# Cookie&History Destroyer

<p align="center">
  <img src="docs/banner.png" alt="Cookie&History Destroyer" width="100%" />
</p>

<p align="center">
  <strong>Limpia historial, cookies y datos del sitio… sin perder lo que te importa.</strong><br />
  Extensión para navegadores Blink con listas blancas por dominio, intervalos personalizables e interfaz en español e inglés.
</p>

<p align="center">
  <a href="https://github.com/Rob1ts/cookie-history-destroyer/releases"><img alt="Release" src="https://img.shields.io/github/v/release/Rob1ts/cookie-history-destroyer?style=flat-square&color=8b5cff" /></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-8b5cff?style=flat-square" />
  <img alt="Chromium Blink" src="https://img.shields.io/badge/Chromium-Blink-2fe3ae?style=flat-square" />
  <img alt="Interfaz en español e inglés" src="https://img.shields.io/badge/UI-Espa%C3%B1ol%20%7C%20English-6d3df5?style=flat-square" />
  <img alt="Datos 100% locales" src="https://img.shields.io/badge/Datos-100%25%20locales-16a34a?style=flat-square" />
</p>

<p align="center">
  <img src="docs/popup-history.png" width="330" alt="Pestaña Historial del popup" />
  <img src="docs/popup-cookies.png" width="330" alt="Pestaña Cookies del popup" />
</p>

<p align="center">
  <sub>Interfaz del popup: historial, cookies y datos del sitio, con lista blanca por dominio.</sub>
</p>

## Qué hace

Cookie&History Destroyer borra el historial, las cookies y —si lo activas— el resto de datos del sitio cada cierto tiempo, **respetando los dominios que protejas**.

- **Historial y cookies por separado**, con intervalos independientes de 1 minuto a 7 días.
- **Lista blanca por dominio**: una regla protege `ejemplo.com` y todos sus subdominios.
- **Protección del sitio actual** desde el popup, en un clic y con estado visible.
- **Listas personalizadas** editables con chips.
- **Borrado opcional de otros datos**: almacenamiento local, IndexedDB, caché, CacheStorage, filesystems y service workers.
- **Bilingüe** español/inglés y tema oscuro/claro, con el idioma y el tema recordados.
- **Todo local**: ajustes y estadísticas en `chrome.storage.local`, sin servidores ni telemetría.

## Instalación

### Desde el release

1. Descarga `cookie-history-destroyer-1.0.0.zip` desde [Releases](https://github.com/Rob1ts/cookie-history-destroyer/releases) y descomprímelo.
2. Abre `brave://extensions`, `chrome://extensions`, `helium://extensions` o el equivalente de tu navegador.
3. Activa el **modo de desarrollador**.
4. Pulsa **Cargar descomprimida** y selecciona la carpeta descomprimida.

> Es una extensión sin build: el ZIP del release contiene exactamente los archivos que el navegador necesita.

### Desde el código

```bash
git clone https://github.com/Rob1ts/cookie-history-destroyer.git
```

Carga la carpeta del repositorio como extensión descomprimida. No hay dependencias ni paso de compilación.

## Cómo se usa

1. Entra en una web que quieras conservar y abre el popup.
2. Pulsa **Historial** o **Cookies** en «Sitio actual» para protegerla. Repite para quitar la protección.
3. Activa **Limpieza automática** en cada pestaña y elige el intervalo, o usa **Ahora** (pide confirmación) para limpiar al momento.
4. Si quieres borrar también almacenamiento y caché, activa **Borrar también otros datos** en la pestaña Cookies.

La limpieza automática viene **desactivada** por defecto.

## Cómo funciona

| Pieza | API |
| --- | --- |
| Historial | `chrome.history` — recorre todo el historial por páginas y borra las URLs fuera de la lista blanca. |
| Cookies | `chrome.cookies` — cookies normales y **particionadas (CHIPS)** vía `partitionKey`. |
| Otros datos | `chrome.browsingData` con `excludeOrigins` para excluir los dominios protegidos. |
| Programación | `chrome.alarms` desde el service worker de Manifest V3. |
| Ajustes | `chrome.storage.local`. |

Cada ejecución repasa *todo* el historial y *todas* las cookies, no solo lo nuevo desde la última vez.

### Lista blanca

- **Historial**: se conservan las URLs cuyo hostname coincide con la regla o es un subdominio.
- **Cookies**: se compara en ambos sentidos, así que proteger `mail.ejemplo.com` también conserva la cookie de dominio padre `.ejemplo.com` que usa ese sitio.
- **Almacenamiento**: la exclusión es por origen exacto (`https://dominio`). Si proteges un subdominio concreto, añade su regla o mantenlo abierto durante la limpieza: los orígenes de pestañas abiertas que coinciden con la lista blanca también se excluyen.

## Permisos y privacidad

| Permiso | Para qué |
| --- | --- |
| `history` | Leer y borrar el historial. |
| `cookies` + `<all_urls>` | Leer y borrar cookies de cualquier sitio. |
| `browsingData` | Borrar almacenamiento, caché y service workers cuando se activa la opción. |
| `storage` | Guardar ajustes, listas y estadísticas localmente. |
| `alarms` | Programar las limpiezas periódicas. |
| `tabs` | Saber qué sitio está abierto para el botón de lista blanca. |

No hay conexiones de red: la extensión funciona por completo en local. Puedes revisar [background.js](background.js) y [popup/popup.js](popup/popup.js).

## Avisos

- Activar la limpieza de cookies **cerrará la sesión** en los sitios no protegidos. Con «Borrar también otros datos» también se pierden datos guardados por las webs.
- Borrar es **irreversible**.
- Las pestañas abiertas pueden recrear cookies justo después de borrarlas.
- `chrome://settings/content/all` (`helium://settings/content/all`) agrupa cookies **y otros datos** del sitio: que una web siga apareciendo no significa que conserve cookies.
- Chrome decide el momento exacto de las alarmas: si el navegador estaba cerrado, la limpieza puede retrasarse.
- Solo afecta al perfil donde está instalada; en incógnito hay que habilitarla explícitamente.
- Borra cookies y datos de sitio, no contraseñas guardadas, marcadores ni descargas.

## Desarrollo

Sin build ni dependencias: HTML, CSS y JavaScript moderno sobre las APIs de extensiones.

```
cookie-history-destroyer/
├── manifest.json          Manifest V3
├── background.js          Service worker: alarmas, limpieza y mensajes
├── shared/
│   ├── matching.js        Normalización y comparación de dominios
│   ├── i18n.js            Traducciones español/inglés
│   └── storage.js         Ajustes por defecto y acceso a chrome.storage
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── icons/                 Iconos PNG
├── docs/                  Banner y capturas
└── tools/
    └── make-icons.ps1     Regenera los iconos con System.Drawing
```

- Regenerar iconos: `pwsh -File tools/make-icons.ps1`.
- Tras cambiar código: recarga la extensión desde la página de extensiones del navegador.
- Probado en **Helium** (Chromium) y pensado para Chrome, Edge, Brave, Opera, Vivaldi y Arc.

<details>
<summary><strong>🇬🇧 English summary</strong></summary>

**Cookie&History Destroyer** is a Manifest V3 extension for Chromium-based browsers. It periodically deletes browsing history, cookies (including partitioned CHIPS cookies) and, optionally, other site data while keeping whitelisted domains intact. It has independent intervals, one-click per-site protection, editable whitelists, and a bilingual Spanish/English UI with dark and light themes. Everything stays in your browser.

Load the ZIP from the [latest release](https://github.com/Rob1ts/cookie-history-destroyer/releases) via `chrome://extensions` → Developer mode → Load unpacked.

</details>

## Licencia

Este proyecto se distribuye bajo la **GNU General Public License v3.0** (GPL-3.0). Consulta el archivo [LICENSE](LICENSE) para el texto completo. Puedes reutilizar, modificar y redistribuir el código siempre que las obras derivadas se distribuyan bajo la misma licencia.

This project is licensed under the **GNU General Public License v3.0** (GPL-3.0). See [LICENSE](LICENSE) for the full text.
