CREATE TABLE IF NOT EXISTS cuentas (
  id TEXT PRIMARY KEY,
  canal TEXT NOT NULL CHECK (canal IN ('local','llevar','delivery')),
  mesa INTEGER,
  estado TEXT NOT NULL CHECK (estado IN ('abierta','cerrada')),
  propina_centavos INTEGER NOT NULL DEFAULT 0,
  abierta_en INTEGER NOT NULL,
  cerrada_en INTEGER
);
CREATE TABLE IF NOT EXISTS rondas (
  id TEXT PRIMARY KEY,
  cuenta_id TEXT NOT NULL REFERENCES cuentas(id),
  numero INTEGER NOT NULL UNIQUE,
  clave TEXT NOT NULL UNIQUE,
  creada_en INTEGER NOT NULL,
  datos TEXT NOT NULL CHECK (json_valid(datos))
);
CREATE TABLE IF NOT EXISTS lineas (
  id TEXT PRIMARY KEY,
  ronda_id TEXT NOT NULL REFERENCES rondas(id),
  producto_id INTEGER NOT NULL REFERENCES productos(id),
  cantidad INTEGER NOT NULL CHECK (cantidad > 0),
  unitario_centavos INTEGER NOT NULL CHECK (unitario_centavos >= 0),
  estado TEXT NOT NULL CHECK (estado IN ('pendiente','preparando','listo','entregado')),
  datos TEXT NOT NULL CHECK (json_valid(datos))
);
CREATE INDEX IF NOT EXISTS lineas_ronda ON lineas(ronda_id);
CREATE TABLE IF NOT EXISTS pagos (
  id TEXT PRIMARY KEY,
  cuenta_id TEXT NOT NULL REFERENCES cuentas(id),
  clave TEXT NOT NULL UNIQUE,
  centavos_usd INTEGER NOT NULL CHECK (centavos_usd > 0),
  datos TEXT NOT NULL CHECK (json_valid(datos)),
  creado_en INTEGER NOT NULL
);
