import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { guardarRonda, cambiarEstadoLinea, guardarPago, listarOperacion } from './operaciones.js';

test('pedido, avance de cocina y pago se conservan en SQLite', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    sql.exec(readFileSync(new URL('../d1/001_catalogo.sql', import.meta.url), 'utf8'));
    sql.exec(readFileSync(new URL('../d1/002_operacion.sql', import.meta.url), 'utf8'));
    sql.prepare('INSERT INTO productos (id,nombre,centavos) VALUES (?,?,?)').run(1, 'Pollo', 2500);
    const db = {
      prepare(query) {
        const statement = sql.prepare(query);
        const wrapper = (args) => ({
          bind: (...values) => wrapper(values),
          run: async () => query.startsWith('SELECT')
            ? { results: statement.all(...args) }
            : { meta: { changes: Number(statement.run(...args).changes) } },
          all: async () => ({ results: statement.all(...args) }),
        });
        return wrapper([]);
      },
      async batch(statements) {
        sql.exec('BEGIN');
        try {
          const results = [];
          for (const statement of statements) {
            results.push(await statement.run());
          }
          sql.exec('COMMIT');
          return results;
        } catch (error) {
          sql.exec('ROLLBACK');
          throw error;
        }
      },
    };
    const cuenta = { id: 'c1', channel: 'local', table: 1, status: 'abierta', tipCents: 0, openedAt: 1 };
    const linea = { id: 'l1', itemId: 1, qty: 1, unitCents: 2500, state: 'pendiente' };
    const ronda = { id: 'r1', accountId: 'c1', number: 1, idempotencyKey: 'k1', createdAt: 1, lines: [linea] };
    await guardarRonda(db, cuenta, ronda);
    assert.equal(await cambiarEstadoLinea(db, 'l1', 'pendiente', 'listo', { ...linea, state: 'listo' }), true);
    assert.equal(await cambiarEstadoLinea(db, 'l1', 'pendiente', 'listo', linea), false);
    await guardarPago(db, { id: 'p1', accountId: 'c1', idempotencyKey: 'pkey', amountUsdCents: 2500, createdAt: 2 });
    const result = await listarOperacion(db);
    assert.equal(result.rondas.length, 1);
    assert.equal(result.lineas[0].estado, 'listo');
    assert.equal(result.pagos[0].centavos_usd, 2500);
  } finally {
    sql.close();
  }
});
