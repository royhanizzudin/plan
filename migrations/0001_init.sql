CREATE TABLE IF NOT EXISTS schedules (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  date_pattern TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  location TEXT,
  notes TEXT,
  color TEXT NOT NULL,
  is_private INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS schedule_dates (
  id TEXT PRIMARY KEY,
  schedule_id TEXT NOT NULL,
  day_of_month INTEGER NOT NULL,
  is_completed INTEGER NOT NULL DEFAULT 0,
  UNIQUE(schedule_id, day_of_month),
  FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_schedules_year_month
  ON schedules(year, month);

CREATE INDEX IF NOT EXISTS idx_schedule_dates_schedule_id
  ON schedule_dates(schedule_id);