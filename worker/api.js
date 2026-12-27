// Operaciones de la tabla única `operacion`, que guarda el AppState completo
// de la aplicación (JSON en `datos`) junto con su número de revisión.
//
// Contrato:
//   getOperacion(db)                 -> { revision, state } | null
//   postOperacion(db, payload, token, expectedToken)
//       -> { status: 200, body: { revision, state } }
//       -> { status: 401, body: { error: 'unauthorized' } }
//       -> { status: 409, body: { error: 'conflict', revision, state } }
//
// La escritura usa compare-and-swap sobre la revisión (UPDATE ... WHERE revision = ?),
// así que dos dispositivos que escriban a la vez no pisan la misma base.

export const OPERACION_DDL = `
CREATE TABLE IF NOT EXISTS operacion (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  datos TEXT NOT NULL,
  revision INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);`.trim();

const TOKEN_HEADER = 'x-ops-token';

export async function initOperacion(db) {
  await db.prepare(OPERACION_DDL).run();
}

const initializedDbs = new WeakSet();

export async function ensureOperacionSchema(db) {
  if (initializedDbs.has(db)) return;
  await initOperacion(db);
  initializedDbs.add(db);
}

function safeParseDatos(datos) {
  try {
    return JSON.parse(datos);
  } catch {
    return null;
  }
}

export async function getOperacion(db) {
  const row = await db.prepare('SELECT revision, datos FROM operacion WHERE id = 1').first();
  if (!row) return null;
  return { revision: row.revision, state: JSON.parse(row.datos) };
}

export async function postOperacion(db, { state, baseRevision }, token, expectedToken) {
  // 1) Autenticación: el token del header contra el secret del Worker.
  //    Comparación simple: aceptable para el piloto, no protege contra timing attacks.
  if (!expectedToken || token !== expectedToken) {
    return { status: 401, body: { error: 'unauthorized' } };
  }

  // 2) Validación mínima del payload (el shape completo lo valida el cliente).
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return { status: 400, body: { error: 'invalid_state' } };
  }
  if (!Number.isInteger(baseRevision) || baseRevision < 0) {
    return { status: 400, body: { error: 'invalid_base_revision' } };
  }

  const row = await db.prepare('SELECT revision, datos FROM operacion WHERE id = 1').first();

  // 3) Primera escritura: solo se acepta desde la revisión 0 (semilla).
  if (!row) {
    if (baseRevision !== 0) {
      return { status: 409, body: { error: 'conflict', revision: 0, state: null } };
    }
    const now = Date.now();
    try {
      await db.prepare('INSERT INTO operacion (id, datos, revision, updated_at) VALUES (1, ?, 1, ?)')
        .bind(JSON.stringify(state), now)
        .run();
      return { status: 200, body: { revision: 1, state } };
    } catch {
      // Otro dispositivo insertó primero: convierto el conflicto en 409.
      const current = await db.prepare('SELECT revision, datos FROM operacion WHERE id = 1').first();
      if (current) {
        return { status: 409, body: { error: 'conflict', revision: current.revision, state: safeParseDatos(current.datos) } };
      }
      throw new Error('No se pudo crear la operación');
    }
  }

  // 4) Escritura normal: solo si la base sigue en la revisión que el cliente tiene.
  if (baseRevision !== row.revision) {
    return { status: 409, body: { error: 'conflict', revision: row.revision, state: safeParseDatos(row.datos) } };
  }

  const now = Date.now();
  const result = await db.prepare(
    'UPDATE operacion SET datos = ?, revision = revision + 1, updated_at = ? WHERE id = 1 AND revision = ?',
  ).bind(JSON.stringify(state), now, row.revision).run();

  if (Number(result.meta?.changes ?? 0) === 0) {
    // Pérdida de carrera entre la lectura y el UPDATE: releer y reportar.
    const current = await db.prepare('SELECT revision, datos FROM operacion WHERE id = 1').first();
    return {
      status: 409,
      body: { error: 'conflict', revision: current?.revision ?? 0, state: current ? safeParseDatos(current.datos) : null },
    };
  }

  return { status: 200, body: { revision: row.revision + 1, state } };
}

export { TOKEN_HEADER };