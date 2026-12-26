// formatter pola tanggal (1, 3, 5-10, 15)
export function parseDatePattern(pattern: string, maxDay = 31): number[] {
  const days = new Set<number>();
  const tokens = pattern
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    const rangeMatch = /^(\d{1,2})\s*-\s*(\d{1,2})$/.exec(token);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start >= 1 && end <= maxDay && start <= end) {
        for (let d = start; d <= end; d++) {
          days.add(d);
        }
      }
      continue;
    }

    if (/^\d{1,2}$/.test(token)) {
      const day = Number(token);
      if (day >= 1 && day <= maxDay) {
        days.add(day);
      }
    }
  }

  return Array.from(days).sort((a, b) => a - b);
}

export function formatDaysToPattern(days: number[]): string {
  const sorted = Array.from(new Set(days)).sort((a, b) => a - b);
  if (sorted.length === 0) return '';

  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i <= sorted.length; i++) {
    const curr = sorted[i];
    if (curr === prev + 1) {
      prev = curr;
      continue;
    }
    ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = curr;
    prev = curr;
  }

  return ranges.join(', ');
}