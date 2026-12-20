CREATE TABLE IF NOT EXISTS artworks (
  id TEXT PRIMARY KEY, room TEXT NOT NULL, image_key TEXT NOT NULL,
  title_de TEXT, title_en TEXT, title_fr TEXT,
  story_de TEXT, story_en TEXT, story_fr TEXT,
  place_de TEXT, place_en TEXT, place_fr TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, artwork_id TEXT NOT NULL, blueprint_id INTEGER, variant_id INTEGER,
  size_label TEXT, country TEXT, total_eur REAL, paypal_order_id TEXT, capture_id TEXT,
  printify_order_id TEXT, status TEXT DEFAULT 'created', payload TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
CREATE INDEX IF NOT EXISTS idx_orders_pp ON orders(paypal_order_id);
