CREATE TABLE IF NOT EXISTS artworks (
  id TEXT PRIMARY KEY, room TEXT NOT NULL, image_key TEXT NOT NULL,
  title_de TEXT, title_en TEXT, title_fr TEXT,
  story_de TEXT, story_en TEXT, story_fr TEXT,
  place_de TEXT, place_en TEXT, place_fr TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, artwork_id TEXT NOT NULL, blueprint_id INTEGER, variant_id INTEGER,
  size_label TEXT, country TEXT, total_paid_eur REAL, paypal_order_id TEXT, capture_id TEXT,
  printify_order_id TEXT, fulfillment_status TEXT DEFAULT 'created', error TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS rate_limits (bucket_key TEXT PRIMARY KEY, request_count INTEGER NOT NULL, window_start TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS printify_cache (cache_key TEXT PRIMARY KEY, payload_json TEXT NOT NULL, expires_at TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_orders_pp ON orders(paypal_order_id);
