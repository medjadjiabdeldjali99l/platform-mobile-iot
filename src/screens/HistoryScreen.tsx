import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { BottomNav } from '../components/BottomNav';
import { StatusBadge } from '../components/StatusBadge';
import { apiFetch, formatApiError } from '../lib/api';
import { useSession } from '../lib/auth';
import { formatDateTime, formatTime, shortId } from '../lib/format';
import type {
  BadgeTone,
  IterationOut,
  SessionOut,
  SessionSummary,
} from '../lib/types';
import { STATUS_BADGE } from '../lib/types';
import { colors, radius, spacing, typography } from '../theme';
import type { ScreenProps } from '../navigation/types';

const FILTERS = ['All', 'Single', 'Interval', 'With anomalies'] as const;
type Filter = (typeof FILTERS)[number];

export function HistoryScreen({ navigation }: ScreenProps<'History'>) {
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
  return <History />;
}

function History() {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('All');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<SessionSummary[]>('/sessions')
      .then((data) => {
        if (cancelled) return;
        setSessions(
          data.map((s) => ({
            ...s,
            avg_opm: s.avg_opm == null ? null : Number(s.avg_opm),
            min_opm: s.min_opm == null ? null : Number(s.min_opm),
            max_opm: s.max_opm == null ? null : Number(s.max_opm),
          })),
        );
        setLoadingList(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(formatApiError(e));
        setLoadingList(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const counts = useMemo(
    () => ({
      All: sessions.length,
      Single: sessions.filter((s) => s.mode === 'single').length,
      Interval: sessions.filter((s) => s.mode === 'interval').length,
      'With anomalies': sessions.filter((s) => s.anomaly_count > 0).length,
    }),
    [sessions],
  );

  const filtered = useMemo(() => {
    return sessions.filter((s) => {
      if (filter === 'All') return true;
      if (filter === 'Single') return s.mode === 'single';
      if (filter === 'Interval') return s.mode === 'interval';
      if (filter === 'With anomalies') return s.anomaly_count > 0;
      return true;
    });
  }, [sessions, filter]);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>History</Text>
        <Text style={styles.subtitle}>
          All cadence sessions across this organization.
        </Text>

        {error ? (
          <ErrorBanner error={error} onClose={() => setError(null)} />
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((f) => {
            const active = f === filter;
            return (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                style={({ pressed }) => [
                  styles.filterChip,
                  active && styles.filterChipActive,
                  pressed && !active && { backgroundColor: colors.surfacePressed },
                ]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {f}
                </Text>
                <View style={[styles.filterCount, active && styles.filterCountActive]}>
                  <Text
                    style={[
                      styles.filterCountText,
                      active && { color: colors.textInverse },
                    ]}
                  >
                    {counts[f]}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loadingList ? (
        <View style={styles.empty}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            {sessions.length === 0
              ? 'No sessions yet — launch one from the Cadence screen.'
              : 'No sessions match this filter.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(s) => s.session_id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <SessionRow
              s={item}
              onPress={() => setSelectedSessionId(item.session_id)}
            />
          )}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
        />
      )}

      <BottomNav />

      {selectedSessionId ? (
        <SessionDetailModal
          sessionId={selectedSessionId}
          onClose={() => setSelectedSessionId(null)}
        />
      ) : null}
    </View>
  );
}

function SessionRow({
  s,
  onPress,
}: {
  s: SessionSummary;
  onPress: () => void;
}) {
  const anomaly = s.anomaly_count > 0;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.surfacePressed },
      ]}
    >
      <View style={styles.rowTopRow}>
        <Text style={styles.rowId}>#{shortId(s.session_id)}</Text>
        <StatusBadge
          label={s.status.replace('_', ' ')}
          tone={STATUS_BADGE[s.status]}
        />
      </View>
      <Text style={styles.rowDate}>{formatDateTime(s.started_at)}</Text>
      <View style={styles.rowStats}>
        <Stat label="MODE" value={s.mode} />
        <Stat label="ITERS" value={s.iteration_count.toString()} mono />
        <Stat
          label="AVG OPM"
          value={s.avg_opm != null ? s.avg_opm.toFixed(1) : '—'}
          anomaly={anomaly}
          mono
        />
        <Stat
          label="ANOM."
          value={s.anomaly_count > 0 ? s.anomaly_count.toString() : '—'}
          anomaly={anomaly}
          mono
        />
      </View>
    </Pressable>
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
      <Text style={styles.statLabel}>{label}</Text>
      <Text
        style={[
          styles.statValue,
          mono && { fontFamily: typography.family.mono },
          anomaly && { color: colors.anomaly },
        ]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

function SessionDetailModal({
  sessionId,
  onClose,
}: {
  sessionId: string;
  onClose: () => void;
}) {
  const [session, setSession] = useState<SessionOut | null>(null);
  const [iterations, setIterations] = useState<IterationOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      apiFetch<SessionOut>(`/sessions/${sessionId}`),
      apiFetch<IterationOut[]>(`/sessions/${sessionId}/iterations`),
    ])
      .then(([s, its]) => {
        if (cancelled) return;
        setSession(s);
        setIterations(
          its.map((r) => ({
            ...r,
            opm: r.opm == null ? null : Number(r.opm),
            delta_seconds:
              r.delta_seconds == null ? null : Number(r.delta_seconds),
            anomaly_deviation:
              r.anomaly_deviation == null ? null : Number(r.anomaly_deviation),
          })),
        );
        setLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(formatApiError(e));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.modalRoot}>
        <View style={styles.modalHeader}>
          <View>
            <Text style={styles.label}>SESSION</Text>
            <Text style={styles.modalTitle}>#{shortId(sessionId)}</Text>
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            style={({ pressed }) => [
              styles.modalClose,
              pressed && { backgroundColor: colors.surfacePressed },
            ]}
          >
            <Text style={styles.modalCloseText}>×</Text>
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.empty}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : error ? (
          <View style={{ padding: spacing.lg }}>
            <ErrorBanner error={error} onClose={onClose} />
          </View>
        ) : session ? (
          <ScrollView contentContainerStyle={styles.modalContent}>
            <View style={styles.metaGrid}>
              <MetaItem
                label="MODE"
                value={
                  session.mode +
                  (session.mode === 'interval' && session.interval_minutes
                    ? ` · every ${session.interval_minutes} min`
                    : '')
                }
              />
              <MetaItem
                label="STARTED"
                value={formatDateTime(session.started_at)}
              />
              <MetaItem
                label="ENDED"
                value={formatDateTime(session.ended_at)}
              />
              <MetaItem
                label="STATUS"
                value={session.status.replace('_', ' ')}
                badge={STATUS_BADGE[session.status]}
              />
              {session.mode === 'interval' ? (
                <MetaItem
                  label="THRESHOLD"
                  value={`±${Number(session.anomaly_threshold_pct).toFixed(0)}%`}
                />
              ) : null}
              {session.notes ? (
                <MetaItem label="NOTES" value={session.notes} />
              ) : null}
            </View>

            {iterations.length === 0 ? (
              <Text style={styles.emptyText}>No iterations recorded.</Text>
            ) : (
              <>
                <Text style={[styles.label, { marginTop: spacing.lg, marginBottom: spacing.sm }]}>
                  ITERATIONS
                </Text>
                <View style={styles.iterTable}>
                  <View style={styles.iterHeaderRow}>
                    <Text style={[styles.iterCol, styles.iterColIdx]}>#</Text>
                    <Text style={[styles.iterCol, styles.iterColMid]}>T0</Text>
                    <Text style={[styles.iterCol, styles.iterColMid]}>T1</Text>
                    <Text style={[styles.iterCol, styles.iterColShort]}>Δ (s)</Text>
                    <Text style={[styles.iterCol, styles.iterColShort]}>OPM</Text>
                    <Text style={[styles.iterCol, styles.iterColShort]}>Dev</Text>
                  </View>
                  {iterations.map((it) => (
                    <View
                      key={it.id}
                      style={[
                        styles.iterRow,
                        it.is_anomaly && {
                          backgroundColor: 'rgba(248,81,73,0.08)',
                        },
                      ]}
                    >
                      <Text style={[styles.iterCell, styles.iterColIdx]}>
                        #{it.iteration_number}
                      </Text>
                      <Text style={[styles.iterCell, styles.iterColMid, styles.muted]}>
                        {formatTime(it.t0)}
                      </Text>
                      <Text style={[styles.iterCell, styles.iterColMid, styles.muted]}>
                        {formatTime(it.t1)}
                      </Text>
                      <Text style={[styles.iterCell, styles.iterColShort]}>
                        {it.delta_seconds != null
                          ? it.delta_seconds.toFixed(2)
                          : '—'}
                      </Text>
                      <Text
                        style={[
                          styles.iterCell,
                          styles.iterColShort,
                          it.is_anomaly && { color: colors.anomaly, fontWeight: typography.weight.bold },
                        ]}
                      >
                        {it.opm != null ? it.opm.toFixed(1) : '—'}
                      </Text>
                      <Text
                        style={[
                          styles.iterCell,
                          styles.iterColShort,
                          { color: colors.anomaly },
                        ]}
                      >
                        {it.is_anomaly && it.anomaly_deviation != null
                          ? `${it.anomaly_deviation.toFixed(1)}%`
                          : '—'}
                      </Text>
                    </View>
                  ))}
                </View>
              </>
            )}
          </ScrollView>
        ) : null}
      </View>
    </Modal>
  );
}

function MetaItem({
  label,
  value,
  badge,
}: {
  label: string;
  value: string;
  badge?: BadgeTone;
}) {
  return (
    <View style={styles.metaItem}>
      <Text style={styles.label}>{label}</Text>
      {badge ? (
        <View style={{ marginTop: spacing.xs }}>
          <StatusBadge label={value} tone={badge} />
        </View>
      ) : (
        <Text style={styles.metaValue}>{value}</Text>
      )}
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
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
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
    marginBottom: spacing.md,
  },
  label: {
    fontFamily: typography.family.sans,
    color: colors.textMuted,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    letterSpacing: typography.letterSpacing.wider,
  },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingBottom: spacing.md,
    paddingRight: spacing.lg,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  filterChipActive: {
    backgroundColor: colors.primaryFaint,
    borderColor: colors.primary,
  },
  filterText: {
    fontFamily: typography.family.sans,
    color: colors.textSecondary,
    fontSize: typography.size.sm,
    fontWeight: typography.weight.semibold,
  },
  filterTextActive: {
    color: colors.primary,
  },
  filterCount: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: colors.surface,
    borderRadius: radius.full,
    alignItems: 'center',
  },
  filterCountActive: {
    backgroundColor: colors.primary,
  },
  filterCountText: {
    fontFamily: typography.family.mono,
    color: colors.textSecondary,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
  separator: { height: spacing.md },
  row: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  rowTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  rowId: {
    fontFamily: typography.family.mono,
    color: colors.text,
    fontSize: typography.size.base,
    fontWeight: typography.weight.semibold,
  },
  rowDate: {
    fontFamily: typography.family.sans,
    color: colors.textMuted,
    fontSize: typography.size.sm,
    marginBottom: spacing.sm,
  },
  rowStats: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  stat: { flex: 1 },
  statLabel: {
    fontFamily: typography.family.sans,
    color: colors.textMuted,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    letterSpacing: typography.letterSpacing.wider,
  },
  statValue: {
    fontFamily: typography.family.sans,
    color: colors.text,
    fontSize: typography.size.md,
    fontWeight: typography.weight.semibold,
    marginTop: 2,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  emptyText: {
    fontFamily: typography.family.sans,
    color: colors.textSecondary,
    fontSize: typography.size.sm,
    textAlign: 'center',
  },
  modalRoot: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: {
    fontFamily: typography.family.mono,
    color: colors.text,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
    marginTop: 2,
  },
  modalClose: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  modalCloseText: {
    color: colors.text,
    fontSize: 26,
    fontWeight: typography.weight.regular,
    lineHeight: 26,
  },
  modalContent: {
    padding: spacing.lg,
  },
  metaGrid: {
    gap: spacing.md,
  },
  metaItem: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  metaValue: {
    fontFamily: typography.family.sans,
    color: colors.text,
    fontSize: typography.size.base,
    marginTop: 4,
  },
  iterTable: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  iterHeaderRow: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceElevated,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  iterRow: {
    flexDirection: 'row',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  iterCol: {
    fontFamily: typography.family.sans,
    color: colors.textMuted,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    letterSpacing: typography.letterSpacing.wider,
  },
  iterCell: {
    fontFamily: typography.family.mono,
    color: colors.text,
    fontSize: typography.size.sm,
  },
  muted: { color: colors.textMuted },
  iterColIdx: { width: 38 },
  iterColMid: { flex: 1 },
  iterColShort: { width: 52, textAlign: 'right' },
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
