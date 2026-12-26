import type {
  ApiErrorBody,
  ScheduleDateItem,
  SchedulePayload,
  ScheduleRecord,
} from './types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`Respons server bukan JSON (HTTP ${res.status}).`);
    }
  }

  if (!res.ok) {
    const errBody = (data ?? {}) as ApiErrorBody;
    const message =
      errBody.errors && errBody.errors.length > 0
        ? errBody.errors.join(' ')
        : errBody.error || `Request gagal (HTTP ${res.status}).`;
    throw new Error(message);
  }

  return data as T;
}

export function getAuthMe(): Promise<{ isOwner: boolean }> {
  return requestJson<{ isOwner: boolean }>('/api/auth/me');
}

export function loginOwner(password: string): Promise<{ isOwner: boolean }> {
  return requestJson<{ isOwner: boolean }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export function logoutOwner(): Promise<{ isOwner: boolean }> {
  return requestJson<{ isOwner: boolean }>('/api/auth/logout', {
    method: 'POST',
  });
}

export function getSchedules(
  year: number,
  month: number
): Promise<{ schedules: ScheduleRecord[] }> {
  const params = new URLSearchParams({
    year: String(year),
    month: String(month),
  });
  return requestJson<{ schedules: ScheduleRecord[] }>(`/api/schedules?${params}`);
}

export function createScheduleApi(
  payload: SchedulePayload
): Promise<{ schedule: ScheduleRecord }> {
  return requestJson<{ schedule: ScheduleRecord }>('/api/schedules', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateScheduleApi(
  id: string,
  payload: SchedulePayload
): Promise<{ schedule: ScheduleRecord }> {
  return requestJson<{ schedule: ScheduleRecord }>(
    `/api/schedules/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
}

export function deleteScheduleApi(id: string): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/schedules/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function toggleScheduleDateApi(
  id: string,
  day: number
): Promise<{ date: ScheduleDateItem }> {
  return requestJson<{ date: ScheduleDateItem }>(
    `/api/schedules/${encodeURIComponent(id)}/dates/${day}/toggle`,
    {
      method: 'PATCH',
    }
  );
}