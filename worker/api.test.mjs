import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import {
  OPERACION_DDL,
  ensureOperacionSchema,
  getOperacion,
  initOperacion,
  postOperacion,
} from './api.js';

const OPS_TOKEN = 'token-de-prueba-123';

/**
 * Env una base de node:sqlite al contrato de D1 usado por worker/api.js
 * (prepare().bind().run() / .all() / .first()).
 */
function createFakeDb(sql) {
  return {
    prepare(query) {
      const statement = sql.prepare(query);
      let values = [];
      const api = {
        bind(...args) {
          values = args;
          return api;
        },
        run: async () => {
          const result = statement.run(...values);
          return { meta: { changes: Number(result.changes), lastInsertRowid: result.lastInsertRowid } };
        },
        all: async () => ({ results: statement.all(...values) }),
        first: async () => statement.get(...values) ?? null,
      };
      return api;
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sql.exec('COMMIT');
        return results;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

function createTestDb() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../d1/001_catalogo.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../d1/003_operacion.sql', import.meta.url), 'utf8'));
  return { sql, db: createFakeDb(sql) };
}

const estadoInicial = {
  version: 4,
  config: { open: true, ivaPct: 16, bcvRateCents: 5250, kitchenAlertMin: 15, kitchenWarnMin: 10, currencyView: 'USD' },
  shift: { id: 1, status: 'abierto', openedAt: 1, openedBy: 'test', openingUsdCents: 0, openingBsCents: 0, history: [] },
  accounts: [],
  rounds: [],
  payments: [],
  cashMoves: [],
  unavailableIds: [],
  priceOverrides: {},
  audit: [],
  seenKeys: [],
  nextRoundNumber: 1,
  vips: [],
  employees: [],
  session: null,
  lastSyncedAt: 1,
};

test('el esquema de código coincide con d1/003_operacion.sql', () => {
  const archivo = readFileSync(new URL('../d1/003_operacion.sql', import.meta.url), 'utf8').trim();
  assert.equal(OPERACION_DDL, archivo);
});

test('init crea la tabla operacion y es idempotente; get devuelve null sin filas', async () => {
  const { db, sql } = createTestDb();
  try {
    await initOperacion(db);
    await initOperacion(db); // no debe fallar
    assert.equal(await getOperacion(db), null);
    const row = sql.prepare('SELECT name FROM sqlite_master WHERE type = ? AND name = ?').get('table', 'operacion');
    assert.ok(row, 'la tabla operacion debería existir');
  } finally {
    sql.close();
  }
});

test('ensureOperacionSchema no vuelve a ejecutar el DDL en llamadas siguientes', async () => {
  const { db, sql } = createTestDb();
  try {
    await ensureOperacionSchema(db);
    await ensureOperacionSchema(db);
    assert.equal(await getOperacion(db), null);
  } finally {
    sql.close();
  }
});

test('POST con baseRevision 0 inserta la revisión 1 y GET la devuelve', async () => {
  const { db, sql } = createTestDb();
  try {
    const inicial = { ...estadoInicial, config: { ...estadoInicial.config, open: true } };
    const res = await postOperacion(db, { state: inicial, baseRevision: 0 }, OPS_TOKEN, OPS_TOKEN);
    assert.equal(res.status, 200);
    assert.equal(res.body.revision, 1);
    assert.deepEqual(res.body.state, inicial);

    const guardada = await getOperacion(db);
    assert.deepEqual(guardada, { revision: 1, state: inicial });

    const res2 = await postOperacion(db, { state: { ...inicial, config: { ...inicial.config, open: false } }, baseRevision: 1 }, OPS_TOKEN, OPS_TOKEN);
    assert.equal(res2.status, 200);
    assert.equal(res2.body.revision, 2);
    assert.equal(res2.body.state.config.open, false);
    assert.equal((await getOperacion(db)).revision, 2);
  } finally {
    sql.close();
  }
});

test('POST sin token o con token incorrecto devuelve 401 (incluso sobre base vacía)', async () => {
  const { db, sql } = createTestDb();
  try {
    const sinToken = await postOperacion(db, { state: estadoInicial, baseRevision: 0 }, '', OPS_TOKEN);
    assert.equal(sinToken.status, 401);
    assert.deepEqual(sinToken.body, { error: 'unauthorized' });

    const tokenMal = await postOperacion(db, { state: estadoInicial, baseRevision: 0 }, 'otro', OPS_TOKEN);
    assert.equal(tokenMal.status, 401);

    const sinSecret = await postOperacion(db, { state: estadoInicial, baseRevision: 0 }, OPS_TOKEN, undefined);
    assert.equal(sinSecret.status, 401);

    assert.equal(await getOperacion(db), null, 'un 401 no debe crear la fila');
  } finally {
    sql.close();
  }
});

test('POST con baseRevision vieja devuelve 409 con la revisión y el estado actuales', async () => {
  const { db, sql } = createTestDb();
  try {
    await postOperacion(db, { state: estadoInicial, baseRevision: 0 }, OPS_TOKEN, OPS_TOKEN);
    const reemplazo = { ...estadoInicial, config: { ...estadoInicial.config, open: false } };
    const res = await postOperacion(db, { state: reemplazo, baseRevision: 0 }, OPS_TOKEN, OPS_TOKEN);
    assert.equal(res.status, 409);
    assert.equal(res.body.error, 'conflict');
    assert.equal(res.body.revision, 1);
    assert.deepEqual(res.body.state, estadoInicial);
    // El estado no se sobrescribió
    assert.equal((await getOperacion(db)).state.config.open, true);
  } finally {
    sql.close();
  }
});

test('POST sin fila y baseRevision distinta de 0 devuelve 409 con revisión 0', async () => {
  const { db, sql } = createTestDb();
  try {
    const res = await postOperacion(db, { state: estadoInicial, baseRevision: 7 }, OPS_TOKEN, OPS_TOKEN);
    assert.equal(res.status, 409);
    assert.equal(res.body.revision, 0);
    assert.equal(res.body.state, null);
    assert.equal(await getOperacion(db), null);
  } finally {
    sql.close();
  }
});

test('POST con payload inválido devuelve 400 sin escribir', async () => {
  const { db, sql } = createTestDb();
  try {
    const sinState = await postOperacion(db, { baseRevision: 0 }, OPS_TOKEN, OPS_TOKEN);
    assert.equal(sinState.status, 400);

    const baseInvalida = await postOperacion(db, { state: estadoInicial, baseRevision: -1 }, OPS_TOKEN, OPS_TOKEN);
    assert.equal(baseInvalida.status, 400);

    const baseFloat = await postOperacion(db, { state: estadoInicial, baseRevision: 1.5 }, OPS_TOKEN, OPS_TOKEN);
    assert.equal(baseFloat.status, 400);

    assert.equal(await getOperacion(db), null);
  } finally {
    sql.close();
  }
});