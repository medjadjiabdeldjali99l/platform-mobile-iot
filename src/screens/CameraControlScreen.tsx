import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  LayoutChangeEvent,
  PanResponder,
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
import { signOut, useSession } from '../lib/auth';
import { useCameraStream } from '../lib/cameraStream';
import { formatRelative } from '../lib/format';
import {
  CAMERA_ID_KEY,
  readStoredString,
  writeStoredString,
} from '../lib/storage';
import type {
  BadgeTone,
  CameraConfig,
  CameraConfigOut,
  CameraStatus,
  YoloModel,
} from '../lib/types';
import { YOLO_MODELS } from '../lib/types';
import { colors, radius, spacing, typography } from '../theme';
import type { ScreenProps } from '../navigation/types';

const STATUS_POLL_MS = 5_000;

const DEFAULT_CONFIG: CameraConfig = {
  trigger_line_position: 0.8,
  yolo_confidence: 0.5,
  yolo_model: 'yolov8n',
};

export function CameraControlScreen({
  navigation,
}: ScreenProps<'CameraControl'>) {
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
  return <CameraControl />;
}

function CameraControl() {
  const [cameraIdInput, setCameraIdInput] = useState('');
  const [cameraId, setCameraId] = useState('');
  const [hydrated, setHydrated] = useState(false);

  const [status, setStatus] = useState<CameraStatus | null>(null);
  const [config, setConfig] = useState<CameraConfig>(DEFAULT_CONFIG);
  const [savedConfig, setSavedConfig] = useState<CameraConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const stream = useCameraStream(cameraId);

  // Hydrate camera id from AsyncStorage once.
  useEffect(() => {
    readStoredString(CAMERA_ID_KEY).then((v) => {
      const next = v ?? '';
      setCameraIdInput(next);
      setCameraId(next);
      setHydrated(true);
    });
  }, []);

  const commitCameraId = (next: string) => {
    const trimmed = next.trim();
    if (trimmed === cameraId) return;
    setCameraId(trimmed);
    setStatus(null);
    setSavedConfig(null);
    setConfig(DEFAULT_CONFIG);
    void writeStoredString(CAMERA_ID_KEY, trimmed);
  };

  // Status polling
  useEffect(() => {
    if (!cameraId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const data = await apiFetch<CameraStatus>(`/cameras/${cameraId}/status`);
        if (!cancelled) setStatus(data);
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 404) {
          setStatus({ id: cameraId, status: 'unknown', last_seen_at: null });
        } else {
          setError(formatApiError(e));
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

  // Active config (default on 404)
  useEffect(() => {
    if (!cameraId) {
      setSavedConfig(null);
      setConfig(DEFAULT_CONFIG);
      return;
    }
    let cancelled = false;
    apiFetch<CameraConfigOut>(`/cameras/${cameraId}/configs/active`)
      .then((cfg) => {
        if (cancelled) return;
        const trimmed: CameraConfig = {
          trigger_line_position: Number(cfg.trigger_line_position),
          yolo_confidence: Number(cfg.yolo_confidence),
          yolo_model: cfg.yolo_model,
        };
        setSavedConfig(trimmed);
        setConfig(trimmed);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 404) {
          setSavedConfig(null);
          setConfig(DEFAULT_CONFIG);
        } else {
          setError(formatApiError(e));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [cameraId]);

  // Preview drag for the trigger line
  const previewWidthRef = useRef(0);
  const onPreviewLayout = (e: LayoutChangeEvent) => {
    previewWidthRef.current = e.nativeEvent.layout.width;
  };

  const dragResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !!cameraId,
      onMoveShouldSetPanResponder: () => !!cameraId,
      onPanResponderGrant: (e) => {
        const w = previewWidthRef.current;
        if (w <= 0) return;
        const ratio = Math.max(0, Math.min(1, e.nativeEvent.locationX / w));
        setConfig((c) => ({ ...c, trigger_line_position: ratio }));
      },
      onPanResponderMove: (e) => {
        const w = previewWidthRef.current;
        if (w <= 0) return;
        const ratio = Math.max(0, Math.min(1, e.nativeEvent.locationX / w));
        setConfig((c) => ({ ...c, trigger_line_position: ratio }));
      },
    }),
  ).current;

  const saveConfig = async () => {
    if (!cameraId) return;
    setError(null);
    setSaving(true);
    try {
      const saved = await apiFetch<CameraConfigOut>(
        `/cameras/${cameraId}/configs`,
        { method: 'POST', body: JSON.stringify(config) },
      );
      const trimmed: CameraConfig = {
        trigger_line_position: Number(saved.trigger_line_position),
        yolo_confidence: Number(saved.yolo_confidence),
        yolo_model: saved.yolo_model,
      };
      setSavedConfig(trimmed);
      setConfig(trimmed);
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setSaving(false);
    }
  };

  const resetConfig = () => setConfig(savedConfig ?? DEFAULT_CONFIG);
  const dirty = savedConfig
    ? !configEqual(config, savedConfig)
    : !configEqual(config, DEFAULT_CONFIG);

  const linePct = Math.round(config.trigger_line_position * 100);
  const statusTone: BadgeTone = (status?.status ?? 'offline') as BadgeTone;
  const statusLabel = status?.status ?? 'unknown';
  const lastSeen = status?.last_seen_at ? formatRelative(status.last_seen_at) : '—';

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
        <Text style={styles.title}>Camera control</Text>
        <Text style={styles.subtitle}>
          Position the trigger line and tune the detector before launching a session.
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
            placeholder="UUID from the cameras table"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            style={styles.input}
          />
          <View style={styles.statusBlock}>
            <StatusBadge label={statusLabel} tone={statusTone} />
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.label}>LAST PING</Text>
              <Text style={styles.mono}>{lastSeen}</Text>
            </View>
          </View>
        </Card>

        <Card style={{ marginBottom: spacing.lg }}>
          <View style={styles.previewHeader}>
            <Text style={styles.label}>LIVE PREVIEW</Text>
            <StatusBadge
              label={stream.streaming ? 'Streaming' : 'Stream off'}
              tone={stream.streaming ? 'running' : 'offline'}
            />
          </View>

          <View
            style={styles.previewWrap}
            onLayout={onPreviewLayout}
            {...dragResponder.panHandlers}
          >
            {stream.frame ? (
              <Image
                style={styles.frame}
                resizeMode="cover"
                source={{ uri: `data:image/jpeg;base64,${stream.frame}` }}
              />
            ) : (
              <View style={styles.previewEmpty}>
                <Text style={styles.previewEmptyText}>
                  {cameraId
                    ? 'Open the stream to position the line over a live frame'
                    : 'Set a camera ID first'}
                </Text>
              </View>
            )}

            {cameraId ? (
              <>
                <View
                  pointerEvents="none"
                  style={[
                    styles.triggerLine,
                    { left: `${config.trigger_line_position * 100}%` },
                  ]}
                />
                <View
                  pointerEvents="none"
                  style={[
                    styles.triggerLabel,
                    {
                      left: `${config.trigger_line_position * 100}%`,
                    },
                  ]}
                >
                  <Text style={styles.triggerLabelText}>{linePct}%</Text>
                </View>
              </>
            ) : null}
          </View>

          <View style={styles.previewActions}>
            {stream.streaming ? (
              <Button
                label="Close stream"
                variant="secondary"
                onPress={stream.close}
                style={{ flex: 1 }}
              />
            ) : (
              <Button
                label="Open stream"
                variant="secondary"
                onPress={() => void stream.open()}
                disabled={!cameraId}
                style={{ flex: 1 }}
              />
            )}
          </View>
        </Card>

        <Card title="Detector" subtitle="Saved as the new active config.">
          <View style={styles.field}>
            <View style={styles.fieldHeader}>
              <Text style={styles.label}>TRIGGER LINE</Text>
              <Text style={styles.value}>{linePct}%</Text>
            </View>
            <Slider
              min={0}
              max={1}
              value={config.trigger_line_position}
              onChange={(v) =>
                setConfig((c) => ({ ...c, trigger_line_position: v }))
              }
            />
          </View>

          <View style={styles.field}>
            <View style={styles.fieldHeader}>
              <Text style={styles.label}>YOLO CONFIDENCE</Text>
              <Text style={styles.value}>{config.yolo_confidence.toFixed(2)}</Text>
            </View>
            <Slider
              min={0}
              max={1}
              value={config.yolo_confidence}
              onChange={(v) => setConfig((c) => ({ ...c, yolo_confidence: v }))}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>MODEL</Text>
            <View style={styles.chipRow}>
              {YOLO_MODELS.map((m) => {
                const active = m === config.yolo_model;
                return (
                  <Pressable
                    key={m}
                    onPress={() => setConfig((c) => ({ ...c, yolo_model: m as YoloModel }))}
                    style={({ pressed }) => [
                      styles.chip,
                      active && styles.chipActive,
                      pressed && !active && { backgroundColor: colors.surfacePressed },
                    ]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {m}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.saveRow}>
            <Button
              label="Sign out"
              variant="ghost"
              onPress={() => void signOut()}
            />
            <Button
              label="Reset"
              variant="secondary"
              onPress={resetConfig}
              disabled={!dirty}
            />
            <Button
              label={saving ? 'Saving…' : 'Save'}
              onPress={() => void saveConfig()}
              disabled={!cameraId || saving || !dirty}
              loading={saving}
            />
          </View>
        </Card>
      </ScrollView>
      <BottomNav />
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

function configEqual(a: CameraConfig, b: CameraConfig): boolean {
  return (
    Math.abs(a.trigger_line_position - b.trigger_line_position) < 1e-6 &&
    Math.abs(a.yolo_confidence - b.yolo_confidence) < 1e-6 &&
    a.yolo_model === b.yolo_model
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
  frame: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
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
  triggerLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    backgroundColor: colors.primary,
    shadowColor: colors.primary,
    shadowOpacity: 0.7,
    shadowRadius: 4,
  },
  triggerLabel: {
    position: 'absolute',
    top: spacing.sm,
    marginLeft: -22,
    backgroundColor: colors.primary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
    minWidth: 44,
    alignItems: 'center',
  },
  triggerLabelText: {
    fontFamily: typography.family.mono,
    color: colors.textInverse,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
  },
  previewActions: {
    marginTop: spacing.md,
  },
  field: {
    marginBottom: spacing.md,
  },
  fieldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.primaryFaint,
    borderColor: colors.primary,
  },
  chipText: {
    fontFamily: typography.family.mono,
    color: colors.textSecondary,
    fontSize: typography.size.sm,
  },
  chipTextActive: {
    color: colors.primary,
    fontWeight: typography.weight.semibold,
  },
  saveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.md,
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
