// untuk jadwal bulanan, detail tanggal, toggle status selesai, serta penyembunyian notes saat mode publik
export interface ScheduleDateItem {
  id: string;
  schedule_id: string;
  day_of_month: number;
  is_completed: number;
}

export interface ScheduleRecord {
  id: string;
  title: string;
  category: string;
  year: number;
  month: number;
  date_pattern: string;
  start_time: string;
  end_time: string;
  location: string | null;
  notes: string | null;
  color: string;
  is_private: number;
  dates: ScheduleDateItem[];
}

export interface ScheduleWriteInput {
  title: string;
  category: string;
  year: number;
  month: number;
  date_pattern: string;
  start_time: string;
  end_time: string;
  location?: string | null;
  notes?: string | null;
  color: string;
  is_private: boolean;
}

interface RawScheduleRow {
  id: string;
  title: string;
  category: string;
  year: number;
  month: number;
  date_pattern: string;
  start_time: string;
  end_time: string;
  location: string | null;
  notes: string | null;
  color: string;
  is_private: number;
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

async function fetchDatesForSchedules(
  db: D1Database,
  scheduleIds: string[]
): Promise> {
  const map = new Map<string, ScheduleDateItem[]>();
  if (scheduleIds.length === 0) return map;

  const placeholders = scheduleIds.map(() => '?').join(', ');
  const result = await db
    .prepare(
      `SELECT id, schedule_id, day_of_month, is_completed
       FROM schedule_dates
       WHERE schedule_id IN (${placeholders})
       ORDER BY day_of_month ASC`
    )
    .bind(...scheduleIds)
    .all<ScheduleDateItem>();

  for (const row of result.results ?? []) {
    const list = map.get(row.schedule_id) ?? [];
    list.push(row);
    map.set(row.schedule_id, list);
  }
  return map;
}

export async function listSchedulesByMonth(
  db: D1Database,
  year: number,
  month: number,
  isOwner: boolean
): Promise<ScheduleRecord[]> {
  const sql = isOwner
    ? `SELECT id, title, category, year, month, date_pattern, start_time, end_time, location, notes, color, is_private
       FROM schedules
       WHERE year = ? AND month = ?
       ORDER BY start_time ASC, title ASC`
    : `SELECT id, title, category, year, month, date_pattern, start_time, end_time, location, NULL AS notes, color, is_private
       FROM schedules
       WHERE year = ? AND month = ? AND is_private = 0
       ORDER BY start_time ASC, title ASC`;

  const rows = await db.prepare(sql).bind(year, month).all<RawScheduleRow>();
  const schedules = rows.results ?? [];
  const datesMap = await fetchDatesForSchedules(
    db,
    schedules.map((s) => s.id)
  );

  return schedules.map((row) => ({
    ...row,
    dates: datesMap.get(row.id) ?? [],
  }));
}

export async function createSchedule(
  db: D1Database,
  input: ScheduleWriteInput,
  days: number[]
): Promise<ScheduleRecord> {
  const id = generateId('sch');
  const uniqueDays = Array.from(new Set(days)).sort((a, b) => a - b);

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO schedules
         (id, title, category, year, month, date_pattern, start_time, end_time, location, notes, color, is_private)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        input.title,
        input.category,
        input.year,
        input.month,
        input.date_pattern,
        input.start_time,
        input.end_time,
        input.location ?? null,
        input.notes ?? null,
        input.color,
        input.is_private ? 1 : 0
      ),
  ];

  const createdDates: ScheduleDateItem[] = uniqueDays.map((day) => {
    const dateId = generateId('dt');
    statements.push(
      db
        .prepare(
          `INSERT INTO schedule_dates (id, schedule_id, day_of_month, is_completed)
           VALUES (?, ?, ?, 0)`
        )
        .bind(dateId, id, day)
    );
    return {
      id: dateId,
      schedule_id: id,
      day_of_month: day,
      is_completed: 0,
    };
  });

  await db.batch(statements);

  return {
    id,
    title: input.title,
    category: input.category,
    year: input.year,
    month: input.month,
    date_pattern: input.date_pattern,
    start_time: input.start_time,
    end_time: input.end_time,
    location: input.location ?? null,
    notes: input.notes ?? null,
    color: input.color,
    is_private: input.is_private ? 1 : 0,
    dates: createdDates,
  };
}

export async function updateSchedule(
  db: D1Database,
  id: string,
  input: ScheduleWriteInput,
  days: number[]
): Promise<ScheduleRecord | null> {
  const existing = await db
    .prepare('SELECT id FROM schedules WHERE id = ?')
    .bind(id)
    .first<{ id: string }>();
  if (!existing) return null;

  const uniqueDays = Array.from(new Set(days)).sort((a, b) => a - b);

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE schedules
         SET title = ?, category = ?, year = ?, month = ?, date_pattern = ?,
             start_time = ?, end_time = ?, location = ?, notes = ?, color = ?, is_private = ?
         WHERE id = ?`
      )
      .bind(
        input.title,
        input.category,
        input.year,
        input.month,
        input.date_pattern,
        input.start_time,
        input.end_time,
        input.location ?? null,
        input.notes ?? null,
        input.color,
        input.is_private ? 1 : 0,
        id
      ),
    db.prepare('DELETE FROM schedule_dates WHERE schedule_id = ?').bind(id),
  ];

  const updatedDates: ScheduleDateItem[] = uniqueDays.map((day) => {
    const dateId = generateId('dt');
    statements.push(
      db
        .prepare(
          `INSERT INTO schedule_dates (id, schedule_id, day_of_month, is_completed)
           VALUES (?, ?, ?, 0)`
        )
        .bind(dateId, id, day)
    );
    return {
      id: dateId,
      schedule_id: id,
      day_of_month: day,
      is_completed: 0,
    };
  });

  await db.batch(statements);

  return {
    id,
    title: input.title,
    category: input.category,
    year: input.year,
    month: input.month,
    date_pattern: input.date_pattern,
    start_time: input.start_time,
    end_time: input.end_time,
    location: input.location ?? null,
    notes: input.notes ?? null,
    color: input.color,
    is_private: input.is_private ? 1 : 0,
    dates: updatedDates,
  };
}

export async function deleteSchedule(db: D1Database, id: string): Promise<boolean> {
  const res = await db.prepare('DELETE FROM schedules WHERE id = ?').bind(id).run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function toggleScheduleDate(
  db: D1Database,
  scheduleId: string,
  dayOfMonth: number
): Promise<ScheduleDateItem | null> {
  const current = await db
    .prepare(
      `SELECT id, schedule_id, day_of_month, is_completed
       FROM schedule_dates
       WHERE schedule_id = ? AND day_of_month = ?`
    )
    .bind(scheduleId, dayOfMonth)
    .first<ScheduleDateItem>();

  if (!current) return null;

  const nextCompleted = current.is_completed === 1 ? 0 : 1;
  await db
    .prepare('UPDATE schedule_dates SET is_completed = ? WHERE id = ?')
    .bind(nextCompleted, current.id)
    .run();

  return {
    ...current,
    is_completed: nextCompleted,
  };
}