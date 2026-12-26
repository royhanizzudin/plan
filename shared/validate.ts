//Validasi manual untuk login, parameter year/month, dan payload jadwal.
import { parseDatePattern } from './datePattern';

export interface ValidationResult<T> {
  ok: boolean;
  data?: T;
  errors?: string[];
}

export interface ValidatedSchedulePayload {
  title: string;
  category: string;
  year: number;
  month: number;
  date_pattern: string;
  parsedDays: number[];
  start_time: string;
  end_time: string;
  location: string | null;
  notes: string | null;
  color: string;
  is_private: boolean;
}

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export function validateLoginPayload(body: unknown): ValidationResult<{ password: string }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, errors: ['Payload harus berupa objek JSON.'] };
  }
  const password = (body as { password?: unknown }).password;
  if (typeof password !== 'string' || password.trim().length === 0) {
    return { ok: false, errors: ['Password wajib diisi.'] };
  }
  return { ok: true, data: { password } };
}

export function validateYearMonth(
  yearRaw: string | undefined,
  monthRaw: string | undefined
): ValidationResult<{ year: number; month: number }> {
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const errors: string[] = [];

  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    errors.push('year harus bilangan bulat antara 2000 dan 2100.');
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    errors.push('month harus bilangan bulat antara 1 dan 12.');
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, data: { year, month } };
}

export function validateSchedulePayload(
  body: unknown
): ValidationResult<ValidatedSchedulePayload> {
  if (!body || typeof body !== 'object') {
    return { ok: false, errors: ['Payload harus berupa objek JSON.'] };
  }

  const b = body as Record<string, unknown>;
  const errors: string[] = [];

  const title = typeof b.title === 'string' ? b.title.trim() : '';
  if (!title) errors.push('Judul jadwal wajib diisi.');

  const category = typeof b.category === 'string' ? b.category.trim() : 'Umum';
  if (!category) errors.push('Kategori wajib diisi.');

  const year = Number(b.year);
  const month = Number(b.month);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    errors.push('Tahun tidak valid.');
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    errors.push('Bulan tidak valid.');
  }

  const daysInMonth =
    Number.isInteger(year) && Number.isInteger(month)
      ? new Date(year, month, 0).getDate()
      : 31;

  const datePattern = typeof b.date_pattern === 'string' ? b.date_pattern.trim() : '';
  const parsedDays = datePattern ? parseDatePattern(datePattern, daysInMonth) : [];
  if (parsedDays.length === 0) {
    errors.push('Pola tanggal tidak valid atau di luar rentang bulan.');
  }

  const startTime = typeof b.start_time === 'string' ? b.start_time.trim() : '';
  const endTime = typeof b.end_time === 'string' ? b.end_time.trim() : '';
  if (!TIME_REGEX.test(startTime)) errors.push('Format start_time harus HH:MM.');
  if (!TIME_REGEX.test(endTime)) errors.push('Format end_time harus HH:MM.');

  const color = typeof b.color === 'string' ? b.color.trim() : '#2563eb';
  if (!HEX_COLOR_REGEX.test(color)) errors.push('Format warna harus HEX (#RRGGBB).');

  const location =
    typeof b.location === 'string' && b.location.trim().length > 0
      ? b.location.trim()
      : null;
  const notes =
    typeof b.notes === 'string' && b.notes.trim().length > 0 ? b.notes.trim() : null;
  const isPrivate = Boolean(b.is_private);

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    data: {
      title,
      category,
      year,
      month,
      date_pattern: datePattern,
      parsedDays,
      start_time: startTime,
      end_time: endTime,
      location,
      notes,
      color,
      is_private: isPrivate,
    },
  };
}