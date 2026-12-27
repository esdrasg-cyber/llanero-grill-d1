CREATE TABLE IF NOT EXISTS productos (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  centavos INTEGER NOT NULL CHECK (centavos >= 0),
  disponible INTEGER NOT NULL DEFAULT 1 CHECK (disponible IN (0, 1))
);
