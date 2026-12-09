-- Версия 1: базовая схема. Новые изменения — отдельными файлами db/migrations/002_*.sql
-- Цены — в копейках (integer).

CREATE TABLE IF NOT EXISTS categories (
  id          serial PRIMARY KEY,
  slug        text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  section     text NOT NULL CHECK (section IN ('confectionery', 'kitchen')),
  name        text NOT NULL,
  description text NOT NULL DEFAULT '',
  sort        integer NOT NULL DEFAULT 0,
  is_visible  boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id              serial PRIMARY KEY,
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  category_id     integer NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name            text NOT NULL,
  description     text NOT NULL DEFAULT '',
  composition     text NOT NULL DEFAULT '',
  weight          text NOT NULL DEFAULT '',
  price           integer NOT NULL CHECK (price >= 0),
  images          jsonb NOT NULL DEFAULT '[]'::jsonb,
  options         jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_available    boolean NOT NULL DEFAULT true,
  is_visible      boolean NOT NULL DEFAULT true,
  is_hit          boolean NOT NULL DEFAULT false,
  lead_time_hours integer NOT NULL DEFAULT 0 CHECK (lead_time_hours >= 0),
  sort            integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_category_sort_idx ON products (category_id, sort);

-- Одна строка настроек
CREATE TABLE IF NOT EXISTS settings (
  id         integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  data       jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO settings (id, data) VALUES (1, '{}'::jsonb) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS leads (
  id          serial PRIMARY KEY,
  items       jsonb NOT NULL,              -- снимок позиций: название, опции, цена, количество
  total       integer NOT NULL,            -- копейки
  customer    jsonb NOT NULL,              -- имя, телефон, доставка, адрес, дата, комментарий
  channel     text NOT NULL CHECK (channel IN ('whatsapp', 'telegram', 'max', 'phone')),
  status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'done')),
  message     text NOT NULL DEFAULT '',    -- текст, который ушёл в мессенджер
  ip          inet,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leads_status_created_idx ON leads (status, created_at DESC);
