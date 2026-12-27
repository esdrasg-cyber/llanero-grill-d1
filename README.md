# Llanero Grill · Propuesta Unificada V4 ("Brasa Editorial")

Aplicación web unificada y funcional en **React 19 + TypeScript + Vite** que consolida lo mejor de los intentos previos (`pilotov1` + reglas de negocio de `Llanero-V2` + esquema SQL normalizado para `Supabase`), sin tocar ninguna de tus carpetas anteriores.

## Cómo ejecutarla en tu PC

> **Nota Windows:** si PowerShell bloquea `npm.ps1`, usa `npm.cmd`.

```powershell
cd E:\AI-CENTRAL\llanero-grill\llanero-app
npm.cmd run dev        # desarrollo en http://127.0.0.1:5173
npm.cmd run build      # typecheck + build de producción en dist/
npm.cmd run preview    # vista previa en http://127.0.0.1:4173
```

## Qué incluye y qué corrige

| Área | Mejora implementada |
|---|---|
| **Diseño visual** | Sistema *Brasa Editorial*: Obsidiana carbón (`#0E0C0B`) para héroe y KDS + Marfil cálido (`#F7F4EF`) para operación de día. Rojo (`#C8232C`) reservado **solo** para retrasos/agotados; botones primarios en carbón; Dorado (`#E89B25`) para selección/tiempos. Tipografía `Barlow Display` + `Manrope` con `tabular-nums`. Cero emojis en navegación y sin duplicar el nombre del logo. |
| **Carta pública / QR (`#/`)** | Hero fotográfico a sangre, buscador tolerante a tildes (`Ctrl+K`), cambio rápido USD ↔ Bs (BCV), platos estrella 16:10, lista compacta para adicionales/bebidas, bottom-sheet para sopa y extras múltiples, carrito persistente en `localStorage`, idempotencia anti-duplicados y seguimiento en vivo. |
| **Salón (`#/salon`)** | Mapa táctil de 21 mesas por estado (Libre / En brasa / Listo / Por cobrar), confirmación de entrega en un toque, **PIN QR temporal de 6 dígitos (5 min)**, traslado de mesa y acceso directo a nueva ronda o cobro. |
| **Cocina KDS (`#/cocina`)** | Pantalla oscura de alto contraste, **cero precios visibles**, reloj `MM:SS` en vivo con alerta ámbar (10 min) y pulso rojo (15 min), filtros por estación con contadores, avance por línea (entrega parcial) y aviso sonoro opcional. |
| **Caja (`#/caja`)** | Terminal dual-moneda (USD + Bs a tasa BCV congelada por cobro), pagos mixtos/parciales en los 6 métodos (Pago Móvil, Punto, Efectivo Bs, Zelle, Cashea, Efectivo $), propina separada del IVA, cálculo de vuelto, movimientos de caja y **arqueo guiado con justificación obligatoria si hay diferencia**. |
| **Panel (`#/panel`)** | Bento ejecutivo con KPIs clickeables, cobros por hora, mezcla por método, ranking de platos, parámetros en vivo, exportación CSV de VIPs, **auditoría de los 5 ítems sospechosos de `menu.json`** (Punta trasera `$180/$200`, Arepa mixta duplicada, Tequeyoyo) con ajuste en vivo, y registro inmutable de auditoría. |
| **Tiempo real local** | Sincronización instantánea entre pestañas con `BroadcastChannel` + `localStorage`: abre `#/cocina` en una pestaña y envía un pedido desde `#/` en otra para verlo aparecer al instante. |
| **Supabase listo** | En [`supabase/`](./supabase) están `001_schema.sql` y `002_rpc.sql` (esquema normalizado `visita → cuenta → ronda → linea → turno → pago → auditoría`, idempotencia única en BD, RLS estricto). Configura `.env.local` desde `.env.example` cuando quieras conectarlo. |

## Avisos importantes antes de producción
- Las 87 imágenes en `public/imagenes/` siguen siendo referencias externas sin licencia verificada. Reemplazar por fotos propias.
- Validar los precios reales de **Punta trasera (#38 y #39)**, el duplicado de **Arepa Mixta (#20 y #57)**, el nombre **Tequeyoyo (#36)** y confirmar si **Pizzas** forman parte del menú actual.
- El selector de perfil de la cabecera (Admin / Mesonero / Cocina / Caja / Cliente) es solo para simulación local; en producción se reemplaza por **Supabase Auth**.

---

## Modo D1 (Worker + Cloudflare D1) — esta copia

Esta copia agrega un modo operativo compartido. El Worker (`worker/entry.js`) sirve la SPA desde `dist/` y expone las API; el estado completo de la operación vive en la tabla D1 `operacion` (una sola fila, revisión monotónica). El modo localStorage + BroadcastChannel queda intacto: se activa solo cuando `VITE_D1_ENABLED` no es `true`.

### Archivos nuevos / cambiados

| Archivo | Qué hace |
|---|---|
| `worker/entry.js` | Rutas `/api/health`, `/api/catalogo`, `/api/operacion` (GET/POST) y `/api/ops-verify` (auxiliar). Fallback a assets de `dist/`. |
| `worker/api.js` | `initOperacion`, `getOperacion`, `postOperacion` con compare-and-swap sobre `revision`. |
| `worker/api.test.mjs` | Tests con `node:sqlite` y un `env.DB` fake (init, get, post OK, 401, 409, 400). |
| `d1/003_operacion.sql` | Tabla `operacion` (id=1, datos JSON, revision, updated_at). |
| `wrangler.toml` | Worker + assets (`dist`) + binding D1 local (`llanero-grill-local`). |
| `src/state/remote.ts` | Cliente fetch: `getOps`, `postOps`, `verifyOps`, clave en `sessionStorage`. |
| `src/views/OpsGate.tsx` | Pantalla de clave de operador, error y carga. |
| `src/state/store.tsx` | Modo remoto: arranque, cola de escrituras, 409/refetch, dirty, polling 5 s, logout. |
| `src/App.tsx` | Gate en lugar de Login en remoto; banner "D1 conectado"; sin localStorage en remoto. |
| `.env.d1`, script `build:d1` | Build con `VITE_D1_ENABLED=true`. |
| `package.json` | Scripts `dev:d1` (`wrangler dev --local`) y `build:d1`; devDependency `wrangler`. |

### Contrato API (mismo origen)

| Método / ruta | Respuesta |
|---|---|
| `GET /api/health` | `200 { "ok": true, "mode": "d1" }` |
| `GET /api/catalogo` | `200` array de `{ id, nombre, centavos, disponible }` desde `productos` |
| `GET /api/operacion` | `200 { revision, state }` si existe la fila; `404 { error: "not_found" }` si no |
| `POST /api/operacion` | Header `x-ops-token`; body `{ state, baseRevision }` |
| `POST /api/ops-verify` | Auxiliar del gate: valida la clave sin escribir. `200 { ok: true, mode: "d1" }` / `401` |

Comportamiento de `POST /api/operacion`:

- Sin token o token distinto al secret `OPS_TOKEN` → `401 { error: "unauthorized" }` (no escribe).
- Sin fila y `baseRevision === 0` → inserta con `revision = 1` y devuelve `{ revision: 1, state }`.
- Con fila y `baseRevision === revision` → guarda y devuelve `{ revision: nueva, state }` (revisión + 1).
- Con fila y `baseRevision !== revision` → `409 { error: "conflict", revision, state }` con el estado actual.
- Sin fila y `baseRevision !== 0` → `409 { error: "conflict", revision: 0, state: null }`.
- Body/`baseRevision` inválidos → `400`. Todas las respuestas llevan `Cache-Control: no-store`.

El estado `AppState` se guarda tal cual (incluye `employees` con las passwords de demostración); no se cambia el shape.

### Desarrollo local (Worker + D1 local)

Requisitos: Node 20+ (usa `node:sqlite` en las pruebas) y `wrangler` (ya es devDependency).

```bash
cd llanero-app-d1
npm install

# 1. Build del bundle en modo D1 (VITE_D1_ENABLED=true via .env.d1)
npm run build:d1

# 2. Esquema D1 local + catálogo (primera vez o BD nueva)
npx wrangler d1 execute llanero-grill-local --local --file=d1/001_catalogo.sql
npx wrangler d1 execute llanero-grill-local --local --file=d1/002_operacion.sql
npx wrangler d1 execute llanero-grill-local --local --file=d1/003_operacion.sql
node worker/sembrar-catalogo.mjs > seed-catalogo.sql
npx wrangler d1 execute llanero-grill-local --local --file=seed-catalogo.sql
rm seed-catalogo.sql

# 3. Worker local en http://127.0.0.1:8787 (serves dist/ y las API)
npm run dev:d1
```

Notas Windows: desde `cmd`/PowerShell los comandos funcionan tal cual. Si usas Git Bash, `wrangler --file` no traduce rutas `/c/...`; usá rutas nativas `C:/...` o rutas relativas desde la carpeta del proyecto.

Smoke test con curl (usá la clave de `.dev.vars`, solo local):

```bash
TOK=$(grep '^OPS_TOKEN=' .dev.vars | cut -d= -f2)

curl -s http://127.0.0.1:8787/api/health
# {"ok":true,"mode":"d1"}

curl -s http://127.0.0.1:8787/api/catalogo | head -c 200
# [{"id":1,"nombre":"Pollo Asado","centavos":2500,"disponible":1}, ...]

curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8787/api/operacion
# 404  (primera vez, sin fila)

# init: POST con la operación completa y baseRevision 0
curl -s -X POST http://127.0.0.1:8787/api/operacion \
  -H 'content-type: application/json' \
  -H "x-ops-token: $TOK" \
  --data-binary @req-init.json
# {"revision":1,"state":{...}}

# update: mismo body con baseRevision 1
# -> {"revision":2,"state":{...}}

# reintento con baseRevision 0 (vieja)
# -> 409 {"error":"conflict","revision":2,"state":{...}}

# sin token / token malo
# -> 401 {"error":"unauthorized"}
```

`req-init.json` es cualquier `AppState` real del frontend (el gate la obtiene de `buildSeed()` o del servidor). Para probar a mano podés usar un JSON `{ "state": { ...AppState... }, "baseRevision": 0 }`.

### Pruebas

```bash
npm run build      # tsc --noEmit + vite build (modo local)
npm run build:d1   # idem, con el bundle en modo D1
node --test worker # operaciones.test.mjs (1) + api.test.mjs (8)
```

Resultado en esta entrega: build OK y 9/9 tests passing (incluidos los 8 nuevos de la API D1).

### Validación en esta entrega (local, sin deploy)

- Builds: `npm run build` OK (`dist/assets/index-DtDVrww5.js`, 365.67 kB / gzip 109.20; CSS 29.39 kB); `npm run build:d1` OK (`dist/assets/index-ColXMy6h.js`, 358.38 kB / gzip 107.44; CSS 29.39 kB).
- `node --test worker`: 9/9 pass (1 test de `operaciones.test.mjs` + 8 de `worker/api.test.mjs`), ~716 ms.
- E2E con `wrangler dev --local` (BD local, 86 productos, tabla `operacion` vacía al inicio):
  - Gate: clave incorrecta -> error/401; clave correcta -> entra, banner "D1 conectado", token en `sessionStorage`; `localStorage` sin estado (se limpió antes del test y no se volvió a escribir).
  - Escritura UI: toggle "Local Abierto/Cerrado" en Panel -> POST -> revisión +1 (3 -> 4).
  - Polling: POST externo con la revisión actual (4 -> 5) -> la pestaña lo reflejó al re-fetchear (botón pasó a "Local Abierto").
  - Pago: Caja, Mesa 08, efectivo $46,40 -> pago registrado, cuenta "cerrada", auditoría "Cuenta saldada | Mesa 08 · Efectivo $ · $46,40" (rev 2 tras el seed).
  - Cierre de turno: Caja > "Cerrar turno / Arqueo", contado 0/0 + justificación -> turno "cerrado", historial y auditoría (rev 6 en esa corrida).
  - Ronda/pedido: Carta, abrir carrito y "Enviar..." -> nueva ronda en D1 (rev 3, 13 rondas). Nota: el botón de la Carta creó la ronda como *delivery* aunque su texto decía "Enviar a Mesa 01"; el flujo de creación/sincronización funcionó. El comportamiento de canal de la Carta es pre-existente y no se modificó.
- Nota de entorno: en esta máquina `wrangler dev --local` en 8787 servía assets/estado stale (proxy/proc previo); la validación E2E se hizo en 8788 con la misma build y BD. Los comandos documentados usan el puerto por defecto; si un proceso viejo ocupa 8787, matarlo/relanzar o usar `--port 8788`.
- Al final se borró la fila `operacion` (GET /api/operacion -> 404) para que el primer login siga `buildSeed()`; el catálogo (86) y el esquema quedan cargados.

### Despliegue (no ejecutado en esta entrega)

```bash
wrangler login
wrangler d1 create llanero-grill
# copiá el database_id real a wrangler.toml (sustituye el placeholder)
wrangler d1 execute llanero-grill --remote --file=d1/001_catalogo.sql
wrangler d1 execute llanero-grill --remote --file=d1/002_operacion.sql
wrangler d1 execute llanero-grill --remote --file=d1/003_operacion.sql
node worker/sembrar-catalogo.mjs > seed-catalogo.sql
wrangler d1 execute llanero-grill --remote --file=seed-catalogo.sql
rm seed-catalogo.sql

wrangler secret put OPS_TOKEN   # pedir la clave; no commitear
npm run build:d1
wrangler deploy
```

Con `run_worker_first = true` en `[assets]`, el Worker atiende `/api/*` y sirve `dist/` para el resto.

### Seguridad y limitaciones (piloto)

- **Comparación simple de token**: se acepta igualdad textual con `OPS_TOKEN` para el piloto; no es timing-safe. Para producción, comparar con `crypto.subtle.timingSafeEqual` y rotar la clave.
- **`GET /api/operacion` no exige token** (según el contrato entregado). Eso significa que quien pueda leer el Worker obtiene el `AppState`, incluido el array `employees` con passwords de demostración. Antes de exponerlo públicamente: exigir el token en GET (ajustando el contrato), no guardar passwords en el estado o poner un WAF/regla de borde.
- **Sin autenticación por usuario, pagos reales ni despliegues** en esta entrega. El gate es una clave compartida de operador.
- **Polling de 5 s** solo con el documento visible y sin cambios pendientes; no hay WebSockets/SSE. Al volver a foco se refetchea.
- **409**: se descartan las acciones locales pendientes y se recarga el estado del servidor (mensaje "Otro dispositivo modificó la operación; se recargó el estado"), según el contrato.
- **Error de red**: la acción queda en cola y el estado local se conserva (`syncPending`); se reintenta el próximo envío. Al logout se cancela la cola y se borra el token de `sessionStorage`.
- **Token**: guardado en `sessionStorage` (por pestaña, sin persistencia al cerrar). No expira ni rota; logout lo borra.
- **`/api/ops-verify`** es un endpoint auxiliar para validar la clave sin escribir; no forma parte del contrato mínimo.
- **Ruta QR pública (`#/qr/N`)**: en este entregable no se conecta a D1 (requiere definir escritura autenticada por mesa o un endpoint público de lectura/escritura). En modo D1 se muestra un aviso en lugar de datos semilla. El modo local no cambia.
- La BD local vive en `.wrangler/state/` (fuera del repo) y se puede borrar para resetear. `.dev.vars` contiene solo la clave local y está en `.gitignore`.
- No se desplegó nada en Cloudflare y no se modificó `llanero-app` (la copia original).
