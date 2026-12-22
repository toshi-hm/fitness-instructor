CREATE TABLE workouts (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  start_time TEXT,
  minutes INTEGER NOT NULL,
  kcal INTEGER,
  exercises TEXT NOT NULL DEFAULT '[]',
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed', 'planned', 'done', 'skipped')),
  effort INTEGER CHECK (effort BETWEEN 1 AND 3),
  note TEXT,
  on_calendar INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX workouts_date ON workouts (date);

-- housekeeper の menu_recipes.id ごとの、食べた量と 1 人前の栄養推定
CREATE TABLE meals (
  recipe_id TEXT PRIMARY KEY,
  portion REAL,
  kcal INTEGER,
  protein_g REAL
);

CREATE TABLE health (
  date TEXT PRIMARY KEY,
  weight_kg REAL,
  sleep_hours REAL,
  condition INTEGER CHECK (condition BETWEEN 1 AND 5),
  note TEXT
);

-- 'profile'（目標・制約）と 'google_refresh_token'
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
