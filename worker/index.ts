import { Hono, type MiddlewareHandler } from 'hono';
import {
  buildClearCookieHeader,
  buildSessionCookieHeader,
  createSessionToken,
  extractSessionCookie,
  verifyAdminPassword,
  verifySessionToken,
} from './auth';
import {
  createSchedule,
  deleteSchedule,
  listSchedulesByMonth,
  toggleScheduleDate,
  updateSchedule,
} from './db/schedules';
import {
  validateLoginPayload,
  validateSchedulePayload,
  validateYearMonth,
} from '../shared/validate';
import { formatDaysToPattern } from '../shared/datePattern';

interface Env {
  DB: D1Database;
  ADMIN_PASSWORD: string;
}

interface Variables {
  isOwner: boolean;
}

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

app.use('/api/*', async (c, next) => {
  const token = extractSessionCookie(c.req.header('Cookie'));
  const secret = c.env.ADMIN_PASSWORD ?? '';
  const isOwner = token ? await verifySessionToken(token, secret) : false;
  c.set('isOwner', isOwner);
  await next();
});

const requireOwner: MiddlewareHandler<{ Bindings: Env; Variables: Variables }> = async (
  c,
  next
) => {
  if (!c.get('isOwner')) {
    return c.json({ error: 'Akses ditolak. Silakan login sebagai pemilik.' }, 401);
  }
  await next();
};

app.get('/api/auth/me', (c) => c.json({ isOwner: c.get('isOwner') }));

app.post('/api/auth/login', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Body JSON tidak valid.' }, 400);
  }

  const validated = validateLoginPayload(body);
  if (!validated.ok || !validated.data) {
    return c.json({ error: 'Password wajib diisi.', errors: validated.errors }, 400);
  }

  const adminPassword = c.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    return c.json({ error: 'ADMIN_PASSWORD belum dikonfigurasi di server.' }, 500);
  }

  const matched = await verifyAdminPassword(validated.data.password, adminPassword);
  if (!matched) {
    return c.json({ error: 'Password salah.' }, 401);
  }

  const token = await createSessionToken(adminPassword);
  const isHttps = new URL(c.req.url).protocol === 'https:';
  c.header('Set-Cookie', buildSessionCookieHeader(token, isHttps));

  return c.json({ isOwner: true });
});

app.post('/api/auth/logout', (c) => {
  const isHttps = new URL(c.req.url).protocol === 'https:';
  c.header('Set-Cookie', buildClearCookieHeader(isHttps));
  return c.json({ isOwner: false });
});

app.get('/api/schedules', async (c) => {
  const validated = validateYearMonth(c.req.query('year'), c.req.query('month'));
  if (!validated.ok || !validated.data) {
    return c.json(
      { error: 'Parameter year dan month tidak valid.', errors: validated.errors },
      400
    );
  }

  const schedules = await listSchedulesByMonth(
    c.env.DB,
    validated.data.year,
    validated.data.month,
    c.get('isOwner')
  );

  return c.json({ schedules });
});

app.post('/api/schedules', requireOwner, async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Body JSON tidak valid.' }, 400);
  }

  const validated = validateSchedulePayload(body);
  if (!validated.ok || !validated.data) {
    return c.json({ error: 'Validasi gagal.', errors: validated.errors }, 400);
  }

  const schedule = await createSchedule(
    c.env.DB,
    { ...validated.data, date_pattern: formatDaysToPattern(validated.data.parsedDays) },
    validated.data.parsedDays
  );

  return c.json({ schedule }, 201);
});

app.put('/api/schedules/:id', requireOwner, async (c) => {
  const id = c.req.param('id');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Body JSON tidak valid.' }, 400);
  }

  const validated = validateSchedulePayload(body);
  if (!validated.ok || !validated.data) {
    return c.json({ error: 'Validasi gagal.', errors: validated.errors }, 400);
  }

  const updated = await updateSchedule(
    c.env.DB,
    id,
    { ...validated.data, date_pattern: formatDaysToPattern(validated.data.parsedDays) },
    validated.data.parsedDays
  );

  if (!updated) {
    return c.json({ error: 'Jadwal tidak ditemukan.' }, 404);
  }

  return c.json({ schedule: updated });
});

app.delete('/api/schedules/:id', requireOwner, async (c) => {
  const deleted = await deleteSchedule(c.env.DB, c.req.param('id'));
  if (!deleted) {
    return c.json({ error: 'Jadwal tidak ditemukan.' }, 404);
  }
  return c.json({ ok: true });
});

app.patch('/api/schedules/:id/dates/:day/toggle', requireOwner, async (c) => {
  const day = Number(c.req.param('day'));
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    return c.json({ error: 'Nomor tanggal tidak valid.' }, 400);
  }

  const updatedDate = await toggleScheduleDate(c.env.DB, c.req.param('id'), day);
  if (!updatedDate) {
    return c.json({ error: 'Tanggal jadwal tidak ditemukan.' }, 404);
  }

  return c.json({ date: updatedDate });
});

app.notFound((c) => c.json({ error: 'Endpoint API tidak ditemukan.' }, 404));

export default app;
