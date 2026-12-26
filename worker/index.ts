import { Hono } from 'hono'
import {
    bulidCLearCookieHeader,
    buildSessionCookiesHeader,
    createSessionToken,
    extractSessionCookies,
    veerifyAdminpassword,
    verifySessionToken,
} from './auth';
import {
    createSchedule,
    deleteSchedule,
    listSchedulesByMonth,
    toogleScheduleDate,
    updateSchedule,
} from './db/schedules';
import{
    validateLoginPayLoad,
    validateSchedulePayload,
    validateYearMonth,
} from '../shared/validate';
import { formatDaysToPattern } from '../shared/datePattern';

interface Env {
    DB: D1Database;
    ADMIN_PASSWORD: string;
}

interface Variable {
    isOwner: boolean;
}

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

// middleware untuk memeriksa apakah pengguna sudah login sebagai pemilik (owner)

app.use('./api/*', async (c, next) => {
    const token = extractSessionCookie(c.req.headers('cookie'));
    const secret = c.env.ADMIN_PASSWORD;
    const isOwner = token ? await verifySessionToken(token, secret) :false;
    c.set('isOwner', isOwner);
    await next();
});

// middleware untuk memeriksa apakah pengguna adalah pemilik (owner)

const reqiureOwner = async (
    c: Parameters<Parameters<typeof ap.use>[1]>[0],
    next: () => Promise<void>
) => {
    if (!c.get('isOwner')) {
    return c.json({ error: 'Akses di tolak. Silahkan Login sebagai pemilik.' }, 401 ):
    }
    await next()
};

// akhir auth

app.get('/api/auth/me', (c) => {
    return c.json({ isOwner: c.get('isOwner') });
});

app.post('/api/auth/login', async (c) => {
    let  body: unknown;
    try {
        body = await c.req.json();
    } catch {
        return c.json({error: 'Password wajin di isi.'}, 400);
    }
    const validated = validateLoginPayLoad(body);
    if (!validated.ok || !validated.data) {
        return c.json({ error: 'password wajib di isi.', errors: validated.errors }, 400);
    }

    const adminPassword = c.env.ADMIN_PASSWORD;
    if (!adminPassword) {
        return c.json({error: 'ADMIN_PASSWORD belum di konfigurasi di server.'}, 500);
    }

    const matched = await verifyAdminpassword(validated.data.password, adminPassword);
    if (!matched) {
        return c.json({error: 'password salah.'}, 401);
    }

    const token = await createSessionToken(adminPassword);
    const isHttps = new URL(c.req.url).protocol === 'https:';
    c.header('Set-Cookie', buildSessionCookiesHeader(token, isHttps));
    return c.json({isOwner: false});
});

// akhir jadwal

app.get('/api/schedules', async (c) => {
  const yearParam = c.req.query('year');
  const monthParam = c.req.query('month');

  const validated = validateYearMonth(yearParam, monthParam);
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
    return c.json(
      { error: 'Validasi gagal.', errors: validated.errors },
      400
    );
  }

  const normalizedPattern = formatDaysToPattern(validated.data.parsedDays);
  const schedule = await createSchedule(
    c.env.DB,
    {
      ...validated.data,
      date_pattern: normalizedPattern,
    },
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
    return c.json(
      { error: 'Validasi gagal.', errors: validated.errors },
      400
    );
  }

  const normalizedPattern = formatDaysToPattern(validated.data.parsedDays);
  const updated = await updateSchedule(
    c.env.DB,
    id,
    {
      ...validated.data,
      date_pattern: normalizedPattern,
    },
    validated.data.parsedDays
  );

  if (!updated) {
    return c.json({ error: 'Jadwal tidak ditemukan.' }, 404);
  }

  return c.json({ schedule: updated });
});

app.delete('/api/schedules/:id', requireOwner, async (c) => {
  const id = c.req.param('id');
  const deleted = await deleteSchedule(c.env.DB, id);
  if (!deleted) {
    return c.json({ error: 'Jadwal tidak ditemukan.' }, 404);
  }
  return c.json({ ok: true });
});

app.patch('/api/schedules/:id/dates/:day/toggle', requireOwner, async (c) => {
  const id = c.req.param('id');
  const day = Number(c.req.param('day'));

  if (!Number.isInteger(day) || day < 1 || day > 31) {
    return c.json({ error: 'Nomor tanggal tidak valid.' }, 400);
  }

  const updatedDate = await toggleScheduleDate(c.env.DB, id, day);
  if (!updatedDate) {
    return c.json({ error: 'Tanggal jadwal tidak ditemukan.' }, 404);
  }

  return c.json({ date: updatedDate });
});

app.notFound((c) => c.json({ error: 'Endpoint API tidak ditemukan.' }, 404));

export default app;