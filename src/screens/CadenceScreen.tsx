import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { BottomNav } from '../components/BottomNav';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Slider } from '../components/Slider';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError, apiFetch, formatApiError } from '../lib/api';
import { useSession } from '../lib/auth';
import { useCameraStream } from '../lib/cameraStream';
import { formatDuration, formatRelative } from '../lib/format';
import {
  ACTIVE_SESSION_KEY,
  CAMERA_ID_KEY,
  readStoredString,
  writeStoredString,
} from '../lib/storage';
import type {
  CameraStatus,
  IterationOut,
  SessionMode,
  SessionOut,
  SessionStatus,
} from '../lib/types';
import { STATUS_BADGE, TERMINAL_STATUSES } from '../lib/types';
import { colors, radius, spacing, typography } from '../theme';
import type { ScreenProps } from '../navigation/types';

const SESSION_POLL_MS = 1_500;
const STATUS_POLL_MS = 5_000;

const STATUS_LABEL_LIVE: Record<SessionStatus, string> = {
  pending: 'Initializing…',
  waiting_first: 'Waiting for 1st product',
  waiting_second: 'Waiting for 2nd product',
  paused: 'Paused — next iteration scheduled',
  completed: 'Completed',
  stopped: 'Stopped',
  failed: 'Failed',
};

export function CadenceScreen({ navigation }: ScreenProps<'Cadence'>) {
  const { session, loading } = useSession();
  useEffect(() => {
    if (!loading && !session) navigation.replace('Login');
  }, [session, loading, navigation]);

  if (loading || !session) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  return <Cadence />;
}

function Cadence() {
  const [hydrated, setHydrated] = useState(false);
  const [cameraIdInput, setCameraIdInput] = useState('');
  const [cameraId, setCameraId] = useState('');

  // Form (only used when there's no active session)
  const [mode, setMode] = useState<SessionMode>('single');
  const [intervalMinutes, setIntervalMinutes] = useState(5);
  const [thresholdPct, setThresholdPct] = useState(15);

  // Live session state
  const [session, setSession] = useState<SessionOut | null>(null);
  const [iterations, setIterations] = useState<IterationOut[]>([]);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus | null>(null);

  // UI state
  const [error, setError] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [stopping, setStopping] = useState(false);

  const stream = useCameraStream(cameraId);
  const [now, setNow] = useState(Date.now());

  // Hydrate cameraId + try to resume active session
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      readStoredString(CAMERA_ID_KEY),
      readStoredString(ACTIVE_SESSION_KEY),
    ])
      .then(async ([camId, activeId]) => {
        if (cancelled) return;
        const v = camId ?? '';
        setCameraIdInput(v);
        setCameraId(v);
        if (activeId) {
          try {
            const s = await apiFetch<SessionOut>(`/sessions/${activeId}`);
            if (cancelled) return;
            if (TERMINAL_STATUSES.has(s.status)) {
              await writeStoredString(ACTIVE_SESSION_KEY, '');
            } else {
              setSession(s);
            }
          } catch {
            await writeStoredString(ACTIVE_SESSION_KEY, '');
          }
        }
        setHydrated(true);
      })
      .catch(() => setHydrated(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const commitCameraId = (next: string) => {
    const trimmed = next.trim();
    if (trimmed === cameraId) return;
    setCameraId(trimmed);
    setCameraStatus(null);
    void writeStoredString(CAMERA_ID_KEY, trimmed);
  };

  // Camera status polling
  useEffect(() => {
    if (!cameraId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const data = await apiFetch<CameraStatus>(`/cameras/${cameraId}/status`);
        if (!cancelled) setCameraStatus(data);
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 404) {
          setCameraStatus({ id: cameraId, status: 'unknown', last_seen_at: null });
        }
      }
    };
    tick();
    const id = setInterval(tick, STATUS_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [cameraId]);

  // Session + iterations polling (while session is non-terminal)
  useEffect(() => {
    if (!session?.id) return;
    if (TERMINAL_STATUSES.has(session.status)) {
      void writeStoredString(ACTIVE_SESSION_KEY, '');
      return;
    }
    let cancelled = false;
    const tick = async () => {
      try {
        const [s, it] = await Promise.all([
          apiFetch<SessionOut>(`/sessions/${session.id}`),
          apiFetch<IterationOut[]>(`/sessions/${session.id}/iterations`),
        ]);
        if (cancelled) return;
        setSession(s);
        setIterations(
          it.map((row) => ({
            ...row,
            opm: row.opm == null ? null : Number(row.opm),
            delta_seconds:
              row.delta_seconds == null ? null : Number(row.delta_seconds),
            anomaly_deviation:
              row.anomaly_deviation == null ? null : Number(row.anomaly_deviation),
          })),
        );
      } catch (e) {
        if (!cancelled) setError(formatApiError(e));
      }
    };
    tick();
    const id = setInterval(tick, SESSION_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [session?.id, session?.status]);

  // Live timer
  useEffect(() => {
    if (!session?.id || TERMINAL_STATUSES.has(session.status)) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [session?.id, session?.status]);

  const launch = useCallback(async () => {
    if (!cameraId) {
      setError('Set a camera ID first.');
      return;
    }
    setError(null);
    setLaunching(true);
    setIterations([]);
    try {
      const body: Record<string, unknown> = {
        camera_id: cameraId,
        mode,
      };
      if (mode === 'interval') {
        body.interval_minutes = intervalMinutes;
        body.anomaly_threshold_pct = thresholdPct;
      }
      const sess = await apiFetch<SessionOut>('/sessions', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setSession(sess);
      await writeStoredString(ACTIVE_SESSION_KEY, sess.id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setError(
          'No active camera config — save one on the Camera control screen first.',
        );
      } else {
        setError(formatApiError(e));
      }
    } finally {
      setLaunching(false);
    }
  }, [cameraId, mode, intervalMinutes, thresholdPct]);

  const stop = useCallback(async () => {
    if (!session) return;
    setStopping(true);
    try {
      const updated = await apiFetch<SessionOut>(
        `/sessions/${session.id}/stop`,
        { method: 'POST' },
      );
      setSession(updated);
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setStopping(false);
    }
  }, [session]);

  const reset = useCallback(() => {
    setSession(null);
    setIterations([]);
    void writeStoredString(ACTIVE_SESSION_KEY, '');
  }, []);

  const status = session?.status;
  const isRunning = !!status && !TERMINAL_STATUSES.has(status);
  const isTerminal = !!status && TERMINAL_STATUSES.has(status);
  const completedIterations = iterations.filter((it) => it.opm != null);
  const latestOpm =
    completedIterations.length > 0
      ? completedIterations[completedIterations.length - 1].opm
      : null;
  const avgOpm = completedIterations.length
    ? completedIterations.reduce((a, it) => a + (it.opm ?? 0), 0) /
      completedIterations.length
    : null;
  const anomaliesCount = iterations.filter((it) => it.is_anomaly).length;

  const elapsedMs = (() => {
    if (!session?.started_at) return 0;
    const start = new Date(session.started_at).getTime();
    const end = session.ended_at ? new Date(session.ended_at).getTime() : now;
    return Math.max(0, end - start);
  })();

  if (!hydrated) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Cadence</Text>
        <Text style={styles.subtitle}>
          Launch a measurement run on the active camera config.
        </Text>

        {error ? <ErrorBanner error={error} onClose={() => setError(null)} /> : null}
        {stream.error ? (
          <ErrorBanner error={stream.error} onClose={stream.clearError} />
        ) : null}

        <Card style={{ marginBottom: spacing.lg }}>
          <Text style={styles.label}>CAMERA ID</Text>
          <TextInput
            value={cameraIdInput}
            onChangeText={setCameraIdInput}
            onBlur={() => commitCameraId(cameraIdInput)}
            onSubmitEditing={() => commitCameraId(cameraIdInput)}
            editable={!isRunning}
            placeholder="UUID from the cameras table"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            style={[styles.input, isRunning && { opacity: 0.5 }]}
          />
          <View style={styles.statusBlock}>
            <StatusBadge
              label={cameraStatus?.status ?? 'unknown'}
              tone={(cameraStatus?.status ?? 'offline') as any}
            />
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.label}>LAST PING</Text>
              <Text style={styles.mono}>
                {cameraStatus?.last_seen_at
                  ? formatRelative(cameraStatus.last_seen_at)
                  : '—'}
              </Text>
            </View>
          </View>
        </Card>

        {!session ? (
          <SessionForm
            mode={mode}
            setMode={setMode}
            intervalMinutes={intervalMinutes}
            setIntervalMinutes={setIntervalMinutes}
            thresholdPct={thresholdPct}
            setThresholdPct={setThresholdPct}
            onLaunch={() => void launch()}
            launching={launching}
            disabled={!cameraId}
          />
        ) : (
          <LiveSession
            session={session}
            status={status!}
            isRunning={isRunning}
            isTerminal={isTerminal}
            elapsedMs={elapsedMs}
            latestOpm={latestOpm ?? null}
            avgOpm={avgOpm}
            iterationsDone={completedIterations.length}
            anomaliesCount={anomaliesCount}
            stopping={stopping}
            onStop={() => void stop()}
            onReset={reset}
          />
        )}

        <Card style={{ marginTop: spacing.lg }}>
          <View style={styles.previewHeader}>
            <Text style={styles.label}>LIVE PREVIEW</Text>
            <StatusBadge
              label={stream.streaming ? 'Streaming' : 'Stream off'}
              tone={stream.streaming ? 'running' : 'offline'}
            />
          </View>
          <View style={styles.previewWrap}>
            {stream.frame ? (
              <Image
                style={styles.frame}
                resizeMode="cover"
                source={{ uri: `data:image/jpeg;base64,${stream.frame}` }}
              />
            ) : (
              <View style={styles.previewEmpty}>
                <Text style={styles.previewEmptyText}>
                  {cameraId ? 'Stream is off' : 'Set a camera ID to enable preview'}
                </Text>
              </View>
            )}
          </View>
          <View style={{ marginTop: spacing.md }}>
            {stream.streaming ? (
              <Button
                label="Close preview"
                variant="secondary"
                onPress={stream.close}
              />
            ) : (
              <Button
                label="Open preview"
                variant="secondary"
                onPress={() => void stream.open()}
                disabled={!cameraId}
              />
            )}
          </View>
        </Card>

        {iterations.length > 0 ? (
          <Card style={{ marginTop: spacing.lg }}>
            <View style={styles.iterHeader}>
              <Text style={styles.cardTitle}>Iterations</Text>
              <Text style={styles.label}>
                {avgOpm != null
                  ? `avg ${avgOpm.toFixed(1)} OPM · ${completedIterations.length} done`
                  : `${iterations.length} started`}
                {anomaliesCount > 0 ? ` · ${anomaliesCount} anomaly` : ''}
              </Text>
            </View>
            <View style={styles.iterGrid}>
              {iterations.map((it) => (
                <IterationCell key={it.id} it={it} />
              ))}
            </View>
          </Card>
        ) : null}
      </ScrollView>
      <BottomNav />
    </View>
  );
}

function SessionForm({
  mode,
  setMode,
  intervalMinutes,
  setIntervalMinutes,
  thresholdPct,
  setThresholdPct,
  onLaunch,
  launching,
  disabled,
}: {
  mode: SessionMode;
  setMode: (m: SessionMode) => void;
  intervalMinutes: number;
  setIntervalMinutes: (n: number) => void;
  thresholdPct: number;
  setThresholdPct: (n: number) => void;
  onLaunch: () => void;
  launching: boolean;
  disabled: boolean;
}) {
  return (
    <Card title="Mode">
      <View style={styles.modeRow}>
        <ModeChip
          active={mode === 'single'}
          label="Single"
          onPress={() => setMode('single')}
        />
        <ModeChip
          active={mode === 'interval'}
          label="Interval"
          onPress={() => setMode('interval')}
        />
      </View>

      {mode === 'interval' ? (
        <>
          <View style={styles.intervalRow}>
            <Text style={styles.label}>EVERY</Text>
            <View style={styles.stepper}>
              <Pressable
                onPress={() =>
                  setIntervalMinutes(Math.max(1, intervalMinutes - 1))
                }
                style={({ pressed }) => [
                  styles.stepBtn,
                  pressed && { backgroundColor: colors.surfacePressed },
                ]}
              >
                <Text style={styles.stepBtnText}>−</Text>
              </Pressable>
              <Text style={styles.stepVal}>{intervalMinutes}</Text>
              <Pressable
                onPress={() =>
                  setIntervalMinutes(Math.min(60, intervalMinutes + 1))
                }
                style={({ pressed }) => [
                  styles.stepBtn,
                  pressed && { backgroundColor: colors.surfacePressed },
                ]}
              >
                <Text style={styles.stepBtnText}>+</Text>
              </Pressable>
            </View>
            <Text style={styles.label}>MIN</Text>
          </View>

          <View style={{ marginTop: spacing.lg }}>
            <View style={styles.fieldHeader}>
              <Text style={styles.label}>ANOMALY THRESHOLD</Text>
              <Text style={styles.value}>{thresholdPct.toFixed(0)}%</Text>
            </View>
            <Slider
              min={0}
              max={50}
              value={thresholdPct}
              onChange={(v) => setThresholdPct(Math.round(v))}
            />
          </View>
        </>
      ) : null}

      <Button
        label={launching ? 'Launching…' : 'Launch'}
        onPress={onLaunch}
        size="lg"
        disabled={disabled || launching}
        loading={launching}
        style={{ marginTop: spacing.lg }}
      />
    </Card>
  );
}

function ModeChip({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.modeChip,
        active && styles.modeChipActive,
        pressed && !active && { backgroundColor: colors.surfacePressed },
      ]}
    >
      <Text style={[styles.modeChipText, active && styles.modeChipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function LiveSession({
  session,
  status,
  isRunning,
  isTerminal,
  elapsedMs,
  latestOpm,
  avgOpm,
  iterationsDone,
  anomaliesCount,
  stopping,
  onStop,
  onReset,
}: {
  session: SessionOut;
  status: SessionStatus;
  isRunning: boolean;
  isTerminal: boolean;
  elapsedMs: number;
  latestOpm: number | null;
  avgOpm: number | null;
  iterationsDone: number;
  anomaliesCount: number;
  stopping: boolean;
  onStop: () => void;
  onReset: () => void;
}) {
  const opm = latestOpm ?? avgOpm ?? null;
  return (
    <Card>
      <View style={styles.liveHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>STATUS</Text>
          <Text style={styles.statusText}>{STATUS_LABEL_LIVE[status]}</Text>
          <Text style={styles.modeMini}>
            <Text style={styles.label}>MODE </Text>
            <Text style={styles.mono}>
              {session.mode}
              {session.mode === 'interval' && session.interval_minutes != null
                ? ` · every ${session.interval_minutes} min`
                : ''}
              {session.mode === 'interval'
                ? ` · ±${Number(session.anomaly_threshold_pct).toFixed(0)}%`
                : ''}
            </Text>
          </Text>
        </View>
        <StatusBadge
          label={status.replace('_', ' ')}
          tone={STATUS_BADGE[status]}
        />
      </View>

      <View style={styles.metric}>
        <Text style={styles.label}>
          {session.mode === 'single' ? 'OPM' : 'LATEST OPM'}
        </Text>
        <Text style={styles.metricValue}>
          {opm != null ? opm.toFixed(1) : '—'}
        </Text>
        {session.mode === 'interval' && avgOpm != null ? (
          <Text style={styles.metricFoot}>
            avg {avgOpm.toFixed(1)} · {iterationsDone} samples
            {anomaliesCount > 0 ? ` · ${anomaliesCount} anomaly` : ''}
          </Text>
        ) : null}
      </View>

      <View style={styles.timerRow}>
        <Text style={styles.label}>TIMER</Text>
        <Text style={styles.timer}>{formatDuration(elapsedMs)}</Text>
      </View>

      {isRunning ? (
        <Button
          label={stopping ? 'Stopping…' : 'Stop'}
          variant="danger"
          size="lg"
          onPress={onStop}
          disabled={stopping}
          loading={stopping}
          style={{ marginTop: spacing.lg }}
        />
      ) : isTerminal ? (
        <Button
          label="New session"
          size="lg"
          onPress={onReset}
          style={{ marginTop: spacing.lg }}
        />
      ) : null}
    </Card>
  );
}

function IterationCell({ it }: { it: IterationOut }) {
  const pending = it.opm == null;
  const anomaly = it.is_anomaly;
  return (
    <View
      style={[
        styles.iterCell,
        anomaly && styles.iterCellAnomaly,
        pending && styles.iterCellPending,
      ]}
    >
      <Text style={styles.iterCellIdx}>#{it.iteration_number}</Text>
      <Text
        style={[
          styles.iterCellOpm,
          anomaly && { color: colors.anomaly },
        ]}
      >
        {pending ? '…' : it.opm!.toFixed(1)}
      </Text>
      {anomaly && it.anomaly_deviation != null ? (
        <Text style={styles.iterCellDev}>
          {it.anomaly_deviation.toFixed(1)}%
        </Text>
      ) : null}
    </View>
  );
}

function ErrorBanner({
  error,
  onClose,
}: {
  error: string;
  onClose: () => void;
}) {
  return (
    <View style={styles.errorBanner}>
      <Text style={styles.errorText}>{error}</Text>
      <Pressable onPress={onClose} hitSlop={8}>
        <Text style={styles.errorClose}>×</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  content: { padding: spacing.lg, paddingBottom: spacing.xl },
  title: {
    fontFamily: typography.family.sans,
    color: colors.text,
    fontSize: typography.size['2xl'],
    fontWeight: typography.weight.bold,
    letterSpacing: typography.letterSpacing.tight,
  },
  subtitle: {
    fontFamily: typography.family.sans,
    color: colors.textSecondary,
    fontSize: typography.size.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  label: {
    fontFamily: typography.family.sans,
    color: colors.textMuted,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    letterSpacing: typography.letterSpacing.wider,
  },
  value: {
    fontFamily: typography.family.mono,
    color: colors.text,
    fontSize: typography.size.base,
  },
  mono: {
    fontFamily: typography.family.mono,
    color: colors.text,
    fontSize: typography.size.sm,
  },
  cardTitle: {
    fontFamily: typography.family.sans,
    color: colors.text,
    fontSize: typography.size.md,
    fontWeight: typography.weight.semibold,
  },
  input: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.sm,
    color: colors.text,
    fontFamily: typography.family.mono,
    fontSize: typography.size.sm,
  },
  statusBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  previewWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#000',
    borderRadius: radius.md,
    overflow: 'hidden',
    position: 'relative',
  },
  frame: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  previewEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  previewEmptyText: {
    fontFamily: typography.family.sans,
    color: colors.textSecondary,
    fontSize: typography.size.sm,
    textAlign: 'center',
  },
  modeRow: { flexDirection: 'row', gap: spacing.sm },
  modeChip: {
    flex: 1,
    paddingVertical: spacing.md,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  modeChipActive: {
    backgroundColor: colors.primaryFaint,
    borderColor: colors.primary,
  },
  modeChipText: {
    fontFamily: typography.family.sans,
    color: colors.textSecondary,
    fontSize: typography.size.base,
    fontWeight: typography.weight.semibold,
  },
  modeChipTextActive: {
    color: colors.primary,
  },
  intervalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontFamily: typography.family.sans,
    color: colors.text,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
  },
  stepVal: {
    fontFamily: typography.family.mono,
    color: colors.text,
    fontSize: typography.size.md,
    minWidth: 36,
    textAlign: 'center',
  },
  fieldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  liveHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  statusText: {
    fontFamily: typography.family.sans,
    color: colors.text,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.semibold,
    marginTop: 2,
  },
  modeMini: {
    marginTop: spacing.xs,
  },
  metric: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  metricValue: {
    fontFamily: typography.family.mono,
    color: colors.text,
    fontSize: 64,
    fontWeight: typography.weight.bold,
    lineHeight: 72,
    marginTop: spacing.xs,
  },
  metricFoot: {
    fontFamily: typography.family.sans,
    color: colors.textSecondary,
    fontSize: typography.size.sm,
    marginTop: spacing.xs,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  timer: {
    fontFamily: typography.family.mono,
    color: colors.text,
    fontSize: typography.size.xl,
    fontWeight: typography.weight.semibold,
  },
  iterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  iterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  iterCell: {
    width: 80,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  iterCellAnomaly: {
    borderColor: colors.anomaly,
    backgroundColor: 'rgba(248,81,73,0.10)',
  },
  iterCellPending: {
    opacity: 0.5,
  },
  iterCellIdx: {
    fontFamily: typography.family.mono,
    color: colors.textMuted,
    fontSize: typography.size.xs,
  },
  iterCellOpm: {
    fontFamily: typography.family.mono,
    color: colors.text,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
    marginTop: 2,
  },
  iterCellDev: {
    fontFamily: typography.family.mono,
    color: colors.anomaly,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    marginTop: 2,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(248,81,73,0.10)',
    borderColor: colors.anomaly,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.md,
  },
  errorText: {
    flex: 1,
    color: colors.anomaly,
    fontFamily: typography.family.sans,
    fontSize: typography.size.sm,
  },
  errorClose: {
    color: colors.anomaly,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
    paddingHorizontal: spacing.xs,
  },
});
