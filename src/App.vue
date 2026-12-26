<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { formatDaysToPattern, parseDatePattern } from '@shared/datePattern';
import {
  createScheduleApi,
  deleteScheduleApi,
  getAuthMe,
  getSchedules,
  loginOwner,
  logoutOwner,
  toggleScheduleDateApi,
  updateScheduleApi,
} from './api';
import type { SchedulePayload, ScheduleRecord } from './types';

interface DayEntry {
  schedule: ScheduleRecord;
  day: number;
  isCompleted: boolean;
}

interface CalendarCell {
  key: string;
  day: number | null;
  isToday: boolean;
  entries: DayEntry[];
}

const DAY_NAMES = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const CATEGORY_PRESETS = ['Kuliah', 'Tugas', 'Rapat', 'Pribadi', 'Umum'];
const COLOR_PRESETS = [
  '#2563eb',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
];

const now = new Date();
const todayYear = now.getFullYear();
const todayMonth = now.getMonth() + 1;
const todayDay = now.getDate();

const year = ref(todayYear);
const month = ref(todayMonth);
const isOwner = ref(false);
const schedules = ref<ScheduleRecord[]>([]);
const isLoading = ref(false);
const globalError = ref('');
const viewMode = ref<'calendar' | 'list'>('calendar');
const togglingKey = ref<string | null>(null);

const showLoginModal = ref(false);
const loginPassword = ref('');
const loginError = ref('');
const isLoggingIn = ref(false);

const selectedScheduleId = ref<string | null>(null);
const confirmDeleteId = ref<string | null>(null);
const isDeleting = ref(false);

const showFormModal = ref(false);
const editingId = ref<string | null>(null);
const isSaving = ref(false);
const formError = ref('');
const form = reactive<SchedulePayload>({
  title: '',
  category: 'Kuliah',
  year: todayYear,
  month: todayMonth,
  date_pattern: String(todayDay),
  start_time: '08:00',
  end_time: '10:00',
  location: '',
  notes: '',
  color: '#2563eb',
  is_private: false,
});

let fetchSeq = 0;

const monthLabel = computed(() => `${MONTH_NAMES[month.value - 1]} ${year.value}`);

const selectedSchedule = computed(
  () => schedules.value.find((item) => item.id === selectedScheduleId.value) ?? null
);

const daysInFormMonth = computed(() => new Date(form.year, form.month, 0).getDate());

const parsedFormDays = computed(() =>
  parseDatePattern(form.date_pattern, daysInFormMonth.value)
);

const entriesByDay = computed<Record<number, DayEntry[]>>(() => {
  const grouped: Record<number, DayEntry[]> = {};
  for (const schedule of schedules.value) {
    for (const dateItem of schedule.dates) {
      const list = grouped[dateItem.day_of_month] ?? [];
      list.push({
        schedule,
        day: dateItem.day_of_month,
        isCompleted: dateItem.is_completed === 1,
      });
      grouped[dateItem.day_of_month] = list;
    }
  }
  for (const key of Object.keys(grouped)) {
    const list = grouped[Number(key)];
    if (!list) continue;
    list.sort((a, b) => {
      const timeDiff = a.schedule.start_time.localeCompare(b.schedule.start_time);
      return timeDiff !== 0 ? timeDiff : a.schedule.title.localeCompare(b.schedule.title);
    });
  }
  return grouped;
});

const calendarCells = computed<CalendarCell[]>(() => {
  const firstDayJs = new Date(year.value, month.value - 1, 1).getDay();
  const leadingBlanks = (firstDayJs + 6) % 7;
  const totalDays = new Date(year.value, month.value, 0).getDate();
  const cells: CalendarCell[] = [];

  for (let i = 0; i < leadingBlanks; i++) {
    cells.push({
      key: `blank-start-${i}`,
      day: null,
      isToday: false,
      entries: [],
    });
  }

  for (let day = 1; day <= totalDays; day++) {
    const isToday =
      year.value === todayYear && month.value === todayMonth && day === todayDay;
    cells.push({
      key: `day-${year.value}-${month.value}-${day}`,
      day,
      isToday,
      entries: entriesByDay.value[day] ?? [],
    });
  }

  const trailingBlanks = (7 - (cells.length % 7)) % 7;
  for (let i = 0; i < trailingBlanks; i++) {
    cells.push({
      key: `blank-end-${i}`,
      day: null,
      isToday: false,
      entries: [],
    });
  }

  return cells;
});

const sortedSchedules = computed(() =>
  [...schedules.value].sort((a, b) => {
    const firstA = a.dates[0]?.day_of_month ?? 99;
    const firstB = b.dates[0]?.day_of_month ?? 99;
    if (firstA !== firstB) return firstA - firstB;
    const timeDiff = a.start_time.localeCompare(b.start_time);
    return timeDiff !== 0 ? timeDiff : a.title.localeCompare(b.title);
  })
);

const stats = computed(() => {
  let totalSessions = 0;
  let completedSessions = 0;
  for (const schedule of schedules.value) {
    totalSessions += schedule.dates.length;
    for (const d of schedule.dates) {
      if (d.is_completed === 1) completedSessions++;
    }
  }
  return {
    totalSchedules: schedules.value.length,
    totalSessions,
    completedSessions,
  };
});

async function loadSchedules() {
  const seq = ++fetchSeq;
  isLoading.value = true;
  globalError.value = '';
  try {
    const data = await getSchedules(year.value, month.value);
    if (seq === fetchSeq) {
      schedules.value = data.schedules;
    }
  } catch (err) {
    if (seq === fetchSeq) {
      globalError.value = err instanceof Error ? err.message : 'Gagal memuat jadwal.';
    }
  } finally {
    if (seq === fetchSeq) {
      isLoading.value = false;
    }
  }
}

async function initApp() {
  isLoading.value = true;
  globalError.value = '';
  try {
    const [me, list] = await Promise.all([
      getAuthMe(),
      getSchedules(year.value, month.value),
    ]);
    isOwner.value = me.isOwner;
    schedules.value = list.schedules;
  } catch (err) {
    globalError.value = err instanceof Error ? err.message : 'Gagal memuat data awal.';
  } finally {
    isLoading.value = false;
  }
}

function shiftMonth(delta: number) {
  let nextMonth = month.value + delta;
  let nextYear = year.value;
  if (nextMonth < 1) {
    nextMonth = 12;
    nextYear -= 1;
  } else if (nextMonth > 12) {
    nextMonth = 1;
    nextYear += 1;
  }
  year.value = nextYear;
  month.value = nextMonth;
  selectedScheduleId.value = null;
  void loadSchedules();
}

function goToToday() {
  year.value = todayYear;
  month.value = todayMonth;
  selectedScheduleId.value = null;
  void loadSchedules();
}

function openLoginModal() {
  loginPassword.value = '';
  loginError.value = '';
  showLoginModal.value = true;
}

async function handleLogin() {
  loginError.value = '';
  if (!loginPassword.value.trim()) {
    loginError.value = 'Password wajib diisi.';
    return;
  }
  isLoggingIn.value = true;
  try {
    const res = await loginOwner(loginPassword.value);
    isOwner.value = res.isOwner;
    showLoginModal.value = false;
    loginPassword.value = '';
    await loadSchedules();
  } catch (err) {
    loginError.value = err instanceof Error ? err.message : 'Login gagal.';
  } finally {
    isLoggingIn.value = false;
  }
}

async function handleLogout() {
  globalError.value = '';
  try {
    await logoutOwner();
    isOwner.value = false;
    showFormModal.value = false;
    confirmDeleteId.value = null;
    await loadSchedules();
  } catch (err) {
    globalError.value = err instanceof Error ? err.message : 'Logout gagal.';
  }
}

function openDetail(scheduleId: string) {
  selectedScheduleId.value = scheduleId;
  confirmDeleteId.value = null;
}

function closeDetail() {
  selectedScheduleId.value = null;
  confirmDeleteId.value = null;
}

function openCreateModal(day?: number) {
  if (!isOwner.value) return;
  editingId.value = null;
  formError.value = '';
  form.title = '';
  form.category = 'Kuliah';
  form.year = year.value;
  form.month = month.value;
  form.date_pattern = String(day ?? todayDay);
  form.start_time = '08:00';
  form.end_time = '10:00';
  form.location = '';
  form.notes = '';
  form.color = '#2563eb';
  form.is_private = false;
  showFormModal.value = true;
}

function openEditModal(schedule: ScheduleRecord) {
  if (!isOwner.value) return;
  editingId.value = schedule.id;
  formError.value = '';
  form.title = schedule.title;
  form.category = schedule.category;
  form.year = schedule.year;
  form.month = schedule.month;
  form.date_pattern = schedule.date_pattern;
  form.start_time = schedule.start_time;
  form.end_time = schedule.end_time;
  form.location = schedule.location ?? '';
  form.notes = schedule.notes ?? '';
  form.color = schedule.color;
  form.is_private = schedule.is_private === 1;
  selectedScheduleId.value = null;
  showFormModal.value = true;
}

function toggleFormDay(day: number) {
  const selected = new Set(parsedFormDays.value);
  if (selected.has(day)) {
    selected.delete(day);
  } else {
    selected.add(day);
  }
  form.date_pattern = formatDaysToPattern(Array.from(selected));
}

async function handleSaveSchedule() {
  formError.value = '';
  if (!form.title.trim()) {
    formError.value = 'Judul jadwal wajib diisi.';
    return;
  }
  if (parsedFormDays.value.length === 0) {
    formError.value = 'Pilih minimal 1 tanggal yang valid di bulan ini.';
    return;
  }

  const payload: SchedulePayload = {
    title: form.title.trim(),
    category: form.category.trim() || 'Umum',
    year: Number(form.year),
    month: Number(form.month),
    date_pattern: formatDaysToPattern(parsedFormDays.value),
    start_time: form.start_time,
    end_time: form.end_time,
    location: form.location && form.location.trim() ? form.location.trim() : null,
    notes: form.notes && form.notes.trim() ? form.notes.trim() : null,
    color: form.color,
    is_private: form.is_private,
  };

  isSaving.value = true;
  try {
    const result = editingId.value
      ? await updateScheduleApi(editingId.value, payload)
      : await createScheduleApi(payload);
    showFormModal.value = false;
    year.value = result.schedule.year;
    month.value = result.schedule.month;
    await loadSchedules();
  } catch (err) {
    formError.value = err instanceof Error ? err.message : 'Gagal menyimpan jadwal.';
  } finally {
    isSaving.value = false;
  }
}

async function handleDeleteSchedule(id: string) {
  isDeleting.value = true;
  globalError.value = '';
  try {
    await deleteScheduleApi(id);
    schedules.value = schedules.value.filter((item) => item.id !== id);
    selectedScheduleId.value = null;
    confirmDeleteId.value = null;
  } catch (err) {
    globalError.value = err instanceof Error ? err.message : 'Gagal menghapus jadwal.';
  } finally {
    isDeleting.value = false;
  }
}

async function toggleDay(scheduleId: string, day: number) {
  if (!isOwner.value) return;
  const key = `${scheduleId}:${day}`;
  if (togglingKey.value === key) return;
  togglingKey.value = key;
  globalError.value = '';
  try {
    const res = await toggleScheduleDateApi(scheduleId, day);
    const target = schedules.value.find((item) => item.id === scheduleId);
    const dateItem = target?.dates.find((d) => d.day_of_month === day);
    if (dateItem) {
      dateItem.is_completed = res.date.is_completed;
    }
  } catch (err) {
    globalError.value =
      err instanceof Error ? err.message : 'Gagal mengubah status tanggal.';
  } finally {
    togglingKey.value = null;
  }
}

function completedCount(schedule: ScheduleRecord): number {
  return schedule.dates.filter((d) => d.is_completed === 1).length;
}

onMounted(() => {
  void initApp();
});
</script>

<template>
  <div class="min-h-screen w-full bg-slate-950 text-slate-100">
    <div class="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header class="flex flex-col gap-4 border-b border-slate-800 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-center gap-3">
          <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 font-bold text-white shadow-lg shadow-blue-950/50">
            P
          </div>
          <div>
            <div class="flex items-center gap-2">
              <h1 class="text-xl font-bold tracking-tight text-white">Planner</h1>
              <span
                class="rounded-full px-2.5 py-0.5 text-xs font-medium"
                :class="
                  isOwner
                    ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                    : 'bg-slate-800 text-slate-300 ring-1 ring-slate-700'
                "
              >
                {{ isOwner ? 'Mode Pemilik' : 'Mode Publik' }}
              </span>
            </div>
            <p class="text-xs text-slate-400">
              {{ stats.totalSchedules }} jadwal · {{ stats.completedSessions }}/{{ stats.totalSessions }} sesi selesai
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            v-if="isOwner"
            type="button"
            class="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-blue-500"
            @click="openCreateModal()"
          >
            + Tambah Jadwal
          </button>
          <button
            v-if="!isOwner"
            type="button"
            class="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
            @click="openLoginModal"
          >
            Login Pemilik
          </button>
          <button
            v-else
            type="button"
            class="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800"
            @click="handleLogout"
          >
            Logout
          </button>
        </div>
      </header>

      <div
        v-if="globalError"
        class="mt-4 flex items-center justify-between rounded-lg border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-sm text-rose-200"
      >
        <span>{{ globalError }}</span>
        <button
          type="button"
          class="text-xs font-medium text-rose-300 underline hover:text-rose-100"
          @click="globalError = ''"
        >
          Tutup
        </button>
      </div>

      <section class="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-800"
            aria-label="Bulan sebelumnya"
            @click="shiftMonth(-1)"
          >
            &larr;
          </button>
          <h2 class="min-w-[160px] text-center text-lg font-semibold text-white">
            {{ monthLabel }}
          </h2>
          <button
            type="button"
            class="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-800"
            aria-label="Bulan berikutnya"
            @click="shiftMonth(1)"
          >
            &rarr;
          </button>
          <button
            type="button"
            class="ml-1 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            @click="goToToday"
          >
            Hari Ini
          </button>
        </div>

        <div class="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1">
          <button
            type="button"
            class="rounded-md px-3 py-1.5 text-xs font-medium transition"
            :class="
              viewMode === 'calendar'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            "
            @click="viewMode = 'calendar'"
          >
            Kalender
          </button>
          <button
            type="button"
            class="rounded-md px-3 py-1.5 text-xs font-medium transition"
            :class="
              viewMode === 'list'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            "
            @click="viewMode = 'list'"
          >
            Daftar
          </button>
        </div>
      </section>

      <div v-if="isLoading" class="mt-8 text-center text-sm text-slate-400">
        Memuat jadwal {{ monthLabel }}...
      </div>

      <section v-else-if="viewMode === 'calendar'" class="mt-5 overflow-x-auto">
        <div class="min-w-[640px] rounded-xl border border-slate-800 bg-slate-900/60">
          <div class="grid grid-cols-7 border-b border-slate-800">
            <div
              v-for="dayName in DAY_NAMES"
              :key="dayName"
              class="px-2 py-2.5 text-center text-xs font-semibold uppercase tracking-wider text-slate-400"
            >
              {{ dayName }}
            </div>
          </div>

          <div class="grid grid-cols-7">
            <div
              v-for="cell in calendarCells"
              :key="cell.key"
              class="min-h-[112px] border-b border-r border-slate-800/80 p-2 align-top last:border-r-0"
              :class="[
                cell.day === null ? 'bg-slate-950/60' : 'bg-slate-900/40',
                cell.isToday ? 'ring-1 ring-inset ring-blue-500/60' : '',
              ]"
            >
              <template v-if="cell.day !== null">
                <div class="mb-1.5 flex items-center justify-between">
                  <span
                    class="inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold"
                    :class="
                      cell.isToday
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300'
                    "
                  >
                    {{ cell.day }}
                  </span>
                  <button
                    v-if="isOwner"
                    type="button"
                    class="rounded px-1 text-xs text-slate-500 hover:bg-slate-800 hover:text-slate-200"
                    title="Tambah jadwal pada tanggal ini"
                    @click="openCreateModal(cell.day)"
                  >
                    +
                  </button>
                </div>

                <div class="flex flex-col gap-1">
                  <div
                    v-for="entry in cell.entries"
                    :key="`${entry.schedule.id}-${entry.day}`"
                    class="group flex items-start gap-1.5 rounded-md border border-slate-800/70 bg-slate-950/80 px-1.5 py-1 text-left text-[11px] leading-tight transition hover:border-slate-600"
                    :style="{ borderLeftWidth: '3px', borderLeftColor: entry.schedule.color }"
                  >
                    <button
                      v-if="isOwner"
                      type="button"
                      class="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px] transition"
                      :class="
                        entry.isCompleted
                          ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                          : 'border-slate-600 text-transparent hover:border-slate-400'
                      "
                      :disabled="togglingKey === `${entry.schedule.id}:${entry.day}`"
                      @click.stop="toggleDay(entry.schedule.id, entry.day)"
                    >
                      &#10003;
                    </button>
                    <button
                      type="button"
                      class="min-w-0 flex-1 text-left"
                      @click="openDetail(entry.schedule.id)"
                    >
                      <div
                        class="truncate font-medium"
                        :class="entry.isCompleted ? 'text-slate-500 line-through' : 'text-slate-100'"
                      >
                        {{ entry.schedule.title }}
                      </div>
                      <div class="flex items-center gap-1 text-[10px] text-slate-400">
                        <span>{{ entry.schedule.start_time }}</span>
                        <span
                          v-if="entry.schedule.is_private === 1"
                          class="text-amber-400"
                        >
                          Privat
                        </span>
                      </div>
                    </button>
                  </div>
                </div>
              </template>
            </div>
          </div>
        </div>
      </section>

      <section v-else class="mt-5">
        <div
          v-if="sortedSchedules.length === 0"
          class="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-12 text-center"
        >
          <p class="text-sm text-slate-400">
            Belum ada jadwal di {{ monthLabel }}.
          </p>
          <button
            v-if="isOwner"
            type="button"
            class="mt-3 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
            @click="openCreateModal()"
          >
            Buat Jadwal Pertama
          </button>
        </div>

        <div v-else class="grid gap-3">
          <div
            v-for="schedule in sortedSchedules"
            :key="schedule.id"
            class="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-slate-700 sm:flex-row sm:items-center sm:justify-between"
            :style="{ borderLeftWidth: '4px', borderLeftColor: schedule.color }"
          >
            <button
              type="button"
              class="min-w-0 flex-1 text-left"
              @click="openDetail(schedule.id)"
            >
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="font-semibold text-white">{{ schedule.title }}</h3>
                <span class="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                  {{ schedule.category }}
                </span>
                <span
                  v-if="schedule.is_private === 1"
                  class="rounded bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300"
                >
                  Privat
                </span>
              </div>
              <div class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                <span>Tgl: {{ schedule.date_pattern }}</span>
                <span>{{ schedule.start_time }} - {{ schedule.end_time }}</span>
                <span v-if="schedule.location">{{ schedule.location }}</span>
                <span>{{ completedCount(schedule) }}/{{ schedule.dates.length }} selesai</span>
              </div>
            </button>

            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="d in schedule.dates"
                :key="d.id"
                type="button"
                class="h-7 min-w-[28px] rounded-md border px-2 text-xs font-medium transition"
                :class="
                  d.is_completed === 1
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                    : 'border-slate-700 bg-slate-950 text-slate-300'
                "
                :disabled="!isOwner || togglingKey === `${schedule.id}:${d.day_of_month}`"
                @click="toggleDay(schedule.id, d.day_of_month)"
              >
                {{ d.day_of_month }}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>

    <div
      v-if="showLoginModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      @click.self="showLoginModal = false"
    >
      <div class="w-full max-w-sm rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <h3 class="text-lg font-semibold text-white">Login Pemilik</h3>
        <p class="mt-1 text-xs text-slate-400">
          Masukkan password admin untuk menambah, mengedit, atau melihat jadwal privat.
        </p>
        <form class="mt-4 space-y-3" @submit.prevent="handleLogin">
          <input
            v-model="loginPassword"
            type="password"
            placeholder="Password pemilik"
            class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
            autofocus
          />
          <p v-if="loginError" class="text-xs text-rose-400">{{ loginError }}</p>
          <div class="flex justify-end gap-2 pt-1">
            <button
              type="button"
              class="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              @click="showLoginModal = false"
            >
              Batal
            </button>
            <button
              type="submit"
              class="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-60"
              :disabled="isLoggingIn"
            >
              {{ isLoggingIn ? 'Memeriksa...' : 'Masuk' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <div
      v-if="selectedSchedule"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      @click.self="closeDetail"
    >
      <div class="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="inline-block h-3 w-3 rounded-full"
                :style="{ backgroundColor: selectedSchedule.color }"
              />
              <h3 class="text-lg font-semibold text-white">{{ selectedSchedule.title }}</h3>
              <span
                v-if="selectedSchedule.is_private === 1"
                class="rounded bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300"
              >
                Privat
              </span>
            </div>
            <p class="mt-1 text-xs text-slate-400">
              {{ selectedSchedule.category }} · {{ MONTH_NAMES[selectedSchedule.month - 1] }} {{ selectedSchedule.year }}
            </p>
          </div>
          <button
            type="button"
            class="text-sm text-slate-400 hover:text-white"
            @click="closeDetail"
          >
            &#10005;
          </button>
        </div>

        <dl class="mt-4 space-y-2.5 text-sm">
          <div class="flex justify-between gap-4 border-b border-slate-800 pb-2">
            <dt class="text-slate-400">Waktu</dt>
            <dd class="font-medium text-slate-100">
              {{ selectedSchedule.start_time }} - {{ selectedSchedule.end_time }}
            </dd>
          </div>
          <div class="flex justify-between gap-4 border-b border-slate-800 pb-2">
            <dt class="text-slate-400">Pola tanggal</dt>
            <dd class="font-medium text-slate-100">{{ selectedSchedule.date_pattern }}</dd>
          </div>
          <div
            v-if="selectedSchedule.location"
            class="flex justify-between gap-4 border-b border-slate-800 pb-2"
          >
            <dt class="text-slate-400">Lokasi</dt>
            <dd class="text-right font-medium text-slate-100">{{ selectedSchedule.location }}</dd>
          </div>
          <div v-if="selectedSchedule.notes" class="border-b border-slate-800 pb-2">
            <dt class="mb-1 text-slate-400">Catatan</dt>
            <dd class="whitespace-pre-wrap text-slate-200">{{ selectedSchedule.notes }}</dd>
          </div>
        </dl>

        <div class="mt-4">
          <p class="mb-2 text-xs font-medium text-slate-400">
            Status per tanggal {{ isOwner ? '(klik untuk ubah)' : '' }}
          </p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="d in selectedSchedule.dates"
              :key="d.id"
              type="button"
              class="rounded-md border px-2.5 py-1 text-xs font-medium transition"
              :class="
                d.is_completed === 1
                  ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                  : 'border-slate-700 bg-slate-950 text-slate-300'
              "
              :disabled="!isOwner || togglingKey === `${selectedSchedule.id}:${d.day_of_month}`"
              @click="toggleDay(selectedSchedule.id, d.day_of_month)"
            >
              Tgl {{ d.day_of_month }} {{ d.is_completed === 1 ? '✓' : '' }}
            </button>
          </div>
        </div>

        <div v-if="isOwner" class="mt-6 flex items-center justify-between gap-2 border-t border-slate-800 pt-4">
          <div v-if="confirmDeleteId === selectedSchedule.id" class="flex items-center gap-2">
            <span class="text-xs text-rose-300">Hapus jadwal ini?</span>
            <button
              type="button"
              class="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-60"
              :disabled="isDeleting"
              @click="handleDeleteSchedule(selectedSchedule.id)"
            >
              {{ isDeleting ? 'Menghapus...' : 'Ya, Hapus' }}
            </button>
            <button
              type="button"
              class="text-xs text-slate-400 hover:text-slate-200"
              @click="confirmDeleteId = null"
            >
              Batal
            </button>
          </div>
          <button
            v-else
            type="button"
            class="rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-950/60"
            @click="confirmDeleteId = selectedSchedule.id"
          >
            Hapus
          </button>

          <button
            type="button"
            class="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
            @click="openEditModal(selectedSchedule)"
          >
            Edit
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="showFormModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      @click.self="showFormModal = false"
    >
      <div class="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 shadow-2xl">
        <!-- Header tetap -->
        <div class="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <h3 class="text-base font-semibold text-white">
            {{ editingId ? 'Edit Jadwal' : 'Tambah Jadwal' }}
          </h3>
          <button
            type="button"
            class="rounded-md px-2 py-1 text-sm text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="Tutup popup"
            @click="showFormModal = false"
          >
            &#10005;
          </button>
        </div>

        <!-- Form: body scrollable + footer tetap -->
        <form class="flex min-h-0 flex-1 flex-col" @submit.prevent="handleSaveSchedule">
          <div class="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-300">Judul</label>
              <input
                v-model="form.title"
                type="text"
                placeholder="Contoh: Kuliah Pemrograman Web"
                class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
              />
            </div>

            <div class="grid gap-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-300">Kategori</label>
                <input
                  v-model="form.category"
                  type="text"
                  class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                />
                <div class="mt-1.5 flex flex-wrap gap-1">
                  <button
                    v-for="cat in CATEGORY_PRESETS"
                    :key="cat"
                    type="button"
                    class="rounded border px-2 py-0.5 text-[11px] transition"
                    :class="
                      form.category === cat
                        ? 'border-blue-500 bg-blue-500/20 text-blue-200'
                        : 'border-slate-700 text-slate-400 hover:text-slate-200'
                    "
                    @click="form.category = cat"
                  >
                    {{ cat }}
                  </button>
                </div>
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-300">Warna</label>
                <div class="flex items-center gap-2 pt-2">
                  <button
                    v-for="swatch in COLOR_PRESETS"
                    :key="swatch"
                    type="button"
                    class="h-6 w-6 shrink-0 rounded-full border-2 transition"
                    :class="form.color === swatch ? 'scale-110 border-white' : 'border-transparent'"
                    :style="{ backgroundColor: swatch }"
                    @click="form.color = swatch"
                  />
                </div>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-300">Bulan</label>
                <select
                  v-model.number="form.month"
                  class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none [color-scheme:dark] focus:border-blue-500"
                >
                  <option v-for="(name, idx) in MONTH_NAMES" :key="name" :value="idx + 1">
                    {{ name }}
                  </option>
                </select>
              </div>
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-300">Tahun</label>
                <input
                  v-model.number="form.year"
                  type="number"
                  min="2000"
                  max="2100"
                  class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none [color-scheme:dark] focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label class="mb-1 block text-xs font-medium text-slate-300">
                Pola Tanggal (contoh: 1, 5-7, 26)
              </label>
              <input
                v-model="form.date_pattern"
                type="text"
                class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
              />
              <div class="mt-2 grid grid-cols-7 gap-1">
                <button
                  v-for="d in daysInFormMonth"
                  :key="d"
                  type="button"
                  class="rounded border py-1 text-[11px] font-medium transition"
                  :class="
                    parsedFormDays.includes(d)
                      ? 'border-blue-500 bg-blue-600/30 text-blue-100'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-600'
                  "
                  @click="toggleFormDay(d)"
                >
                  {{ d }}
                </button>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-300">Jam Mulai</label>
                <input
                  v-model="form.start_time"
                  type="time"
                  class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none [color-scheme:dark] focus:border-blue-500"
                />
              </div>
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-300">Jam Selesai</label>
                <input
                  v-model="form.end_time"
                  type="time"
                  class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none [color-scheme:dark] focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label class="mb-1 block text-xs font-medium text-slate-300">Lokasi (opsional)</label>
              <input
                v-model="form.location"
                type="text"
                placeholder="Contoh: Ruang 301"
                class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label class="mb-1 block text-xs font-medium text-slate-300">
                Catatan (opsional, tersembunyi untuk publik)
              </label>
              <textarea
                v-model="form.notes"
                rows="2"
                placeholder="Catatan pribadi..."
                class="w-full resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
              />
            </div>

            <label class="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input v-model="form.is_private" type="checkbox" class="h-4 w-4 rounded accent-blue-600" />
              Jadikan jadwal privat (tidak tampil di mode publik)
            </label>

            <p v-if="formError" class="text-xs text-rose-400">{{ formError }}</p>
          </div>

          <!-- Footer tetap -->
          <div class="flex shrink-0 items-center justify-end gap-2 border-t border-slate-800 bg-slate-900 px-5 py-3.5">
            <button
              type="button"
              class="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800"
              @click="showFormModal = false"
            >
              Batal
            </button>
            <button
              type="submit"
              class="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-blue-500 disabled:opacity-60"
              :disabled="isSaving"
            >
              {{ isSaving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Buat Jadwal' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>