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

export interface SchedulePayload {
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
  is_private: boolean;
}

export interface ApiErrorBody {
  error?: string;
  errors?: string[];
}