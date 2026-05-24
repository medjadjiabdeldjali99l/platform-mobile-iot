export type SessionMode = 'single' | 'interval';

export type SessionStatus =
  | 'pending'
  | 'waiting_first'
  | 'waiting_second'
  | 'paused'
  | 'completed'
  | 'stopped'
  | 'failed';

export const TERMINAL_STATUSES: ReadonlySet<SessionStatus> = new Set([
  'completed',
  'stopped',
  'failed',
]);

export type SessionSummary = {
  session_id: string;
  organization_id: string;
  camera_id: string;
  mode: SessionMode;
  status: SessionStatus;
  started_at: string | null;
  ended_at: string | null;
  iteration_count: number;
  avg_opm: number | null;
  min_opm: number | null;
  max_opm: number | null;
  anomaly_count: number;
};

export type SessionOut = {
  id: string;
  camera_id: string;
  config_id: string;
  organization_id: string;
  mode: SessionMode;
  interval_minutes: number | null;
  anomaly_threshold_pct: number;
  yolo_model_override: string | null;
  status: SessionStatus;
  started_at: string | null;
  ended_at: string | null;
  started_by: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type IterationOut = {
  id: string;
  session_id: string;
  iteration_number: number;
  t0: string | null;
  t1: string | null;
  delta_seconds: number | null;
  opm: number | null;
  is_anomaly: boolean;
  anomaly_deviation: number | null;
  created_at: string;
  completed_at: string | null;
};

export type CameraStatus = {
  id: string;
  status: 'online' | 'offline' | 'unknown';
  last_seen_at: string | null;
};

export const YOLO_MODELS = ['yolov8n', 'yolov8l', 'yolov11n', 'yolov11l'] as const;
export type YoloModel = (typeof YOLO_MODELS)[number];

export type CameraConfig = {
  trigger_line_position: number;
  yolo_confidence: number;
  yolo_model: YoloModel;
};

export type CameraConfigOut = CameraConfig & {
  id: string;
  camera_id: string;
  is_active: boolean;
  created_at: string;
};

export const STATUS_LABEL: Record<SessionStatus, string> = {
  pending: 'Initializing',
  waiting_first: 'Waiting for 1st product',
  waiting_second: 'Waiting for 2nd product',
  paused: 'Paused',
  completed: 'Completed',
  stopped: 'Stopped',
  failed: 'Failed',
};

export type BadgeTone = 'online' | 'offline' | 'running' | 'paused' | 'anomaly' | 'neutral';

export const STATUS_BADGE: Record<SessionStatus, BadgeTone> = {
  pending: 'running',
  waiting_first: 'running',
  waiting_second: 'running',
  paused: 'paused',
  completed: 'online',
  stopped: 'offline',
  failed: 'anomaly',
};
