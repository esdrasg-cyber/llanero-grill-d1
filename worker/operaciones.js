// Operaciones de persistencia utilizadas por el Worker.
export async function listarOperacion(db) {
  const [cuentas, rondas, lineas, pagos] = await db.batch([
    db.prepare('SELECT * FROM cuentas ORDER BY abierta_en DESC'),
    db.prepare('SELECT * FROM rondas ORDER BY numero DESC'),
    db.prepare('SELECT * FROM lineas'),
    db.prepare('SELECT * FROM pagos ORDER BY creado_en DESC'),
  ]);
  return { cuentas: cuentas.results, rondas: rondas.results, lineas: lineas.results, pagos: pagos.results };
}

export async function guardarRonda(db, cuenta, ronda) {
  const statements = [];
  if (cuenta) {
    statements.push(db.prepare('INSERT INTO cuentas (id,canal,mesa,estado,propina_centavos,abierta_en) VALUES (?,?,?,?,?,?)')
      .bind(cuenta.id, cuenta.channel, cuenta.table ?? null, cuenta.status, cuenta.tipCents, cuenta.openedAt));
  }
  statements.push(db.prepare('INSERT INTO rondas (id,cuenta_id,numero,clave,creada_en,datos) VALUES (?,?,?,?,?,?)')
    .bind(ronda.id, ronda.accountId, ronda.number, ronda.idempotencyKey, ronda.createdAt, JSON.stringify(ronda)));
  for (const linea of ronda.lines) {
    statements.push(db.prepare('INSERT INTO lineas (id,ronda_id,producto_id,cantidad,unitario_centavos,estado,datos) VALUES (?,?,?,?,?,?,?)')
      .bind(linea.id, ronda.id, linea.itemId, linea.qty, linea.unitCents, linea.state, JSON.stringify(linea)));
  }
  return db.batch(statements);
}

export async function cambiarEstadoLinea(db, id, anterior, siguiente, datos) {
  const result = await db.prepare('UPDATE lineas SET estado = ?, datos = ? WHERE id = ? AND estado = ?')
    .bind(siguiente, JSON.stringify(datos), id, anterior).run();
  return result.meta.changes === 1;
}

export async function guardarPago(db, pago) {
  return db.prepare('INSERT INTO pagos (id,cuenta_id,clave,centavos_usd,datos,creado_en) VALUES (?,?,?,?,?,?)')
    .bind(pago.id, pago.accountId, pago.idempotencyKey, pago.amountUsdCents, JSON.stringify(pago), pago.createdAt).run();
}
