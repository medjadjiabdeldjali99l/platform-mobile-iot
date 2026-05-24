import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { BottomNav } from '../components/BottomNav';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError, apiFetch, formatApiError } from '../lib/api';
import { useSession } from '../lib/auth';
import { formatDuration, formatRelative } from '../lib/format';
import { CAMERA_ID_KEY, readStoredString } from '../lib/storage';
import type {
  BadgeTone,
  CameraStatus,
  IterationOut,
  SessionStatus,
  SessionSummary,
} from '../lib/types';
import { STATUS_BADGE, STATUS_LABEL, TERMINAL_STATUSES } from '../lib/types';
import { colors, radius, spacing, typography } from '../theme';
import type { RootStackParamList, ScreenProps } from '../navigation/types';

const SESSIONS_POLL_MS = 3_000;
const STATUS_POLL_MS = 5_000;
const ITER_POLL_RUNNING_MS = 1_500;
const ITER_POLL_IDLE_MS = 10_000;

export function DashboardScreen({ navigation }: ScreenProps<'Dashboard'>) {
  const { session, loading } = useSession();

  // Bounce back to Login when the session goes away (sign out from another
  // screen, refresh failure, etc.).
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
  return <Dashboard />;
}

function Dashboard() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [cameraId, setCameraId] = useState<string>('');
  const [cameraStatus, setCameraStatus] = useState<CameraStatus | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [iterations, setIterations] = useState<IterationOut[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  // Re-read camera id on focus so changes from CameraControl propagate.
  useFocusEffect(
    React.useCallback(() => {
      let cancelled = false;
      readStoredString(CAMERA_ID_KEY).then((v) => {
        if (!cancelled) setCameraId(v ?? '');
      });
      return () => {
        cancelled = true;
      };
    }, []),
  );

  // Camera status
  useEffect(() => {
    if (!cameraId) {
      setCameraStatus(null);
      return;
    }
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

  // Sessions list
  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const data = await apiFetch<SessionSummary[]>('/sessions');
        if (cancelled) return;
        setSessions(
          data.map((s) => ({
            ...s,
            avg_opm: s.avg_opm == null ? null : Number(s.avg_opm),
            min_opm: s.min_opm == null ? null : Number(s.min_opm),
            max_opm: s.max_opm == null ? null : Number(s.max_opm),
          })),
        );
      } catch (e) {
        if (!cancelled) setError(formatApiError(e));
      }
    };
    tick();
    const id = setInterval(tick, SESSIONS_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const running = sessions.find((s) => !TERMINAL_STATUSES.has(s.status));
  const latest = sessions[0];
  const displayed = running ?? latest;
  const lastCompleted = sessions.find((s) => TERMINAL_STATUSES.has(s.status));

  // Iterations of the displayed session
  useEffect(() => {
    if (!displayed) {
      setIterations([]);
      return;
    }
    let cancelled = false;
    const tick = async () => {
      try {
        const data = await apiFetch<IterationOut[]>(
          `/sessions/${displayed.session_id}/iterations`,
        );
        if (cancelled) return;
        setIterations(
          data.map((r) => ({
            ...r,
            opm: r.opm == null ? null : Number(r.opm),
            delta_seconds: r.delta_seconds == null ? null : Number(r.delta_seconds),
            anomaly_deviation:
              r.anomaly_deviation == null ? null : Number(r.anomaly_deviation),
          })),
        );
      } catch {
        // leave previous on transient failure
      }
    };
    tick();
    const interval = running ? ITER_POLL_RUNNING_MS : ITER_POLL_IDLE_MS;
    const id = setInterval(tick, interval);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [displayed?.session_id, running?.session_id]);

  // Live timer while running
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [running?.session_id]);

  const elapsedMs = (() => {
    if (!displayed?.started_at) return 0;
    const start = new Date(displayed.started_at).getTime();
    const end = displayed.ended_at ? new Date(displayed.ended_at).getTime() : now;
    return Math.max(0, end - start);
  })();

  const completedIterations = iterations.filter((it) => it.opm != null);
  const currentOpm =
    completedIterations.length > 0
      ? completedIterations[completedIterations.length - 1].opm
      : null;

  const lastMeasurementOpm = lastCompleted?.avg_opm ?? null;
  const totalAnomalies = sessions.reduce((s, sess) => s + sess.anomaly_count, 0);

  const cameraValue = cameraStatus
    ? cameraStatus.status
    : cameraId
      ? 'unknown'
      : 'no camera';
  const cameraBadge: BadgeTone | undefined = cameraStatus
    ? (cameraStatus.status as BadgeTone)
    : cameraId
      ? 'offline'
      : undefined;
  const cameraFoot = cameraStatus?.last_seen_at
    ? `last ping ${formatRelative(cameraStatus.last_seen_at)}`
    : cameraId
      ? '—'
      : 'set ID in Camera control';

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Dashboard</Text>
        <Text style={styles.subtitle}>Real-time view of the production line.</Text>

        {error ? (
          <ErrorBanner error={error} onClose={() => setError(null)} />
        ) : null}

        <View style={styles.grid}>
          <MetricCard
            label="Camera"
            value={cameraValue}
            badge={cameraBadge}
            foot={cameraFoot}
          />
          <MetricCard
            label="Current session"
            value={running ? STATUS_LABEL[running.status] : 'Idle'}
            badge={running ? STATUS_BADGE[running.status] : 'offline'}
            foot={
              running
                ? `${running.mode} · ${formatDuration(elapsedMs)}`
                : latest
                  ? `last ${formatRelative(latest.ended_at ?? latest.started_at)}`
                  : 'No sessions yet'
            }
          />
          <MetricCard
            label="Last measurement"
            value={lastMeasurementOpm != null ? lastMeasurementOpm.toFixed(1) : '—'}
            unit={lastMeasurementOpm != null ? 'OPM' : undefined}
            foot={
              lastCompleted?.ended_at
                ? formatRelative(lastCompleted.ended_at)
                : '—'
            }
          />
          <MetricCard
            label="Anomalies"
            value={totalAnomalies.toString()}
            foot={`across ${sessions.length} session${sessions.length === 1 ? '' : 's'}`}
            anomalyTone={totalAnomalies > 0}
          />
        </View>

        {displayed ? (
          <SessionCard
            session={displayed}
            running={!!running}
            iterations={iterations}
            currentOpm={currentOpm ?? null}
            elapsedMs={elapsedMs}
          />
        ) : (
          <Card>
            <Text style={styles.cardTitle}>No sessions yet</Text>
            <Text style={styles.cardSubtitle}>
              Configure a camera and launch your first measurement.
            </Text>
          </Card>
        )}

        <View style={styles.actions}>
          <Button
            label="Configure camera"
            variant="secondary"
            onPress={() => navigation.navigate('CameraControl')}
            style={{ flex: 1 }}
          />
          <Button
            label="Launch session"
            onPress={() => navigation.navigate('Cadence')}
            style={{ flex: 1 }}
          />
        </View>
      </ScrollView>
      <BottomNav />
    </View>
  );
}

function MetricCard({
  label,
  value,
  unit,
  foot,
  badge,
  anomalyTone,
}: {
  label: string;
  value: string;
  unit?: string;
  foot?: string;
  badge?: BadgeTone;
  anomalyTone?: boolean;
}) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricLabel}>{label.toUpperCase()}</Text>
      <View style={styles.metricValueRow}>
        <Text
          style={[
            styles.metricValue,
            anomalyTone && { color: colors.anomaly },
          ]}
          numberOfLines={1}
        >
          {value}
        </Text>
        {unit ? <Text style={styles.metricUnit}>{unit}</Text> : null}
      </View>
      {badge ? (
        <View style={styles.metricBadge}>
          <StatusBadge label={badge.replace('_', ' ')} tone={badge} />
        </View>
      ) : null}
      {foot ? <Text style={styles.metricFoot}>{foot}</Text> : null}
    </View>
  );
}

function SessionCard({
  session,
  running,
  iterations,
  currentOpm,
  elapsedMs,
}: {
  session: SessionSummary;
  running: boolean;
  iterations: IterationOut[];
  currentOpm: number | null;
  elapsedMs: number;
}) {
  return (
    <Card style={{ marginTop: spacing.lg }}>
      <View style={styles.sessionHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.metricLabel}>
            {running ? 'RUNNING SESSION' : 'MOST RECENT SESSION'}
          </Text>
          <Text style={styles.sessionTitle}>{STATUS_LABEL[session.status]}</Text>
          <Text style={styles.sessionMeta}>
            <Text style={styles.mono}>{session.mode}</Text>
            {session.started_at ? (
              <Text> · started {formatRelative(session.started_at)}</Text>
            ) : null}
          </Text>
        </View>
        <StatusBadge
          label={session.status.replace('_', ' ')}
          tone={STATUS_BADGE[session.status]}
        />
      </View>

      <View style={styles.statsRow}>
        <Stat
          label="OPM"
          value={
            ((running ? currentOpm : session.avg_opm) ?? null) != null
              ? (running ? currentOpm! : session.avg_opm!).toFixed(1)
              : '—'
          }
        />
        <Stat label="Iters" value={session.iteration_count.toString()} />
        {running ? (
          <Stat label="Timer" value={formatDuration(elapsedMs)} mono />
        ) : (
          <Stat
            label="Avg"
            value={session.avg_opm != null ? session.avg_opm.toFixed(1) : '—'}
          />
        )}
        <Stat
          label="Anom."
          value={session.anomaly_count.toString()}
          anomaly={session.anomaly_count > 0}
        />
      </View>

      {iterations.length > 0 ? (
        <>
          <Text style={[styles.metricLabel, { marginTop: spacing.lg }]}>
            ITERATIONS OPM
          </Text>
          <View style={styles.miniList}>
            {iterations.map((it) => {
              const pending = it.opm == null;
              return (
                <View
                  key={it.id}
                  style={[
                    styles.miniCell,
                    it.is_anomaly && styles.miniCellAnomaly,
                    pending && styles.miniCellPending,
                  ]}
                >
                  <Text
                    style={[
                      styles.miniCellText,
                      it.is_anomaly && { color: colors.anomaly },
                      pending && { color: colors.textMuted },
                    ]}
                  >
                    {pending ? '…' : it.opm!.toFixed(1)}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      ) : null}
    </Card>
  );
}

function Stat({
  label,
  value,
  anomaly,
  mono,
}: {
  label: string;
  value: string;
  anomaly?: boolean;
  mono?: boolean;
}) {
  return (
    <View style={styles.stat}>
      <Text style={styles.metricLabel}>{label.toUpperCase()}</Text>
      <Text
        style={[
          styles.statValue,
          anomaly && { color: colors.anomaly },
          mono && { fontFamily: typography.family.mono, fontSize: typography.size.lg },
        ]}
        numberOfLines={1}
      >
        {value}
      </Text>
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  metricCard: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  metricLabel: {
    fontFamily: typography.family.sans,
    color: colors.textMuted,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    letterSpacing: typography.letterSpacing.wider,
  },
  metricValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: spacing.sm,
  },
  metricValue: {
    fontFamily: typography.family.sans,
    color: colors.text,
    fontSize: typography.size.xl,
    fontWeight: typography.weight.semibold,
  },
  metricUnit: {
    fontFamily: typography.family.sans,
    color: colors.textMuted,
    fontSize: typography.size.xs,
    marginLeft: spacing.xs,
    fontWeight: typography.weight.semibold,
    letterSpacing: typography.letterSpacing.wider,
  },
  metricBadge: { marginTop: spacing.sm },
  metricFoot: {
    fontFamily: typography.family.sans,
    color: colors.textSecondary,
    fontSize: typography.size.xs,
    marginTop: spacing.sm,
  },
  sessionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  sessionTitle: {
    fontFamily: typography.family.sans,
    color: colors.text,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.semibold,
    marginTop: 2,
  },
  sessionMeta: {
    fontFamily: typography.family.sans,
    color: colors.textSecondary,
    fontSize: typography.size.sm,
    marginTop: spacing.xs,
  },
  mono: {
    fontFamily: typography.family.mono,
    color: colors.textSecondary,
  },
  statsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  stat: { flex: 1 },
  statValue: {
    fontFamily: typography.family.sans,
    color: colors.text,
    fontSize: typography.size.xl,
    fontWeight: typography.weight.semibold,
    marginTop: 4,
  },
  cardTitle: {
    fontFamily: typography.family.sans,
    color: colors.text,
    fontSize: typography.size.md,
    fontWeight: typography.weight.semibold,
  },
  cardSubtitle: {
    fontFamily: typography.family.sans,
    color: colors.textSecondary,
    fontSize: typography.size.sm,
    marginTop: spacing.xs,
  },
  miniList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  miniCell: {
    paddingVertical: 4,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  miniCellAnomaly: {
    borderColor: colors.anomaly,
    backgroundColor: 'rgba(248,81,73,0.10)',
  },
  miniCellPending: {
    opacity: 0.5,
  },
  miniCellText: {
    fontFamily: typography.family.mono,
    color: colors.text,
    fontSize: typography.size.sm,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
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
