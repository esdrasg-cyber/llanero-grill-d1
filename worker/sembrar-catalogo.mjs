import { MENU } from '../src/data/menu.ts';

const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;
for (const item of MENU) {
  console.log(`INSERT INTO productos (id,nombre,centavos,disponible) VALUES (${item.id},${literal(item.name)},${item.cents},1) ON CONFLICT(id) DO NOTHING;`);
}
