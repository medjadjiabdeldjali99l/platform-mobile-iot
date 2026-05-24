import { useCallback, useEffect, useRef, useState } from 'react';

import { getAccessToken } from './auth';
import { apiBaseUrl } from './supabase';

export type CameraStreamHandle = {
  streaming: boolean;
  frame: string | null;
  error: string | null;
  open: () => Promise<void>;
  close: () => void;
  clearError: () => void;
};

/** Shared WebSocket consumer for `/ws/cameras/{id}/preview` — used by the
 * Camera control and Cadence screens. Closes on camera change or unmount. */
export function useCameraStream(cameraId: string): CameraStreamHandle {
  const [streaming, setStreaming] = useState(false);
  const [frame, setFrame] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const close = useCallback(() => {
    wsRef.current?.close(1000, 'user closed');
    wsRef.current = null;
    setStreaming(false);
    setFrame(null);
  }, []);

  const open = useCallback(async () => {
    if (!cameraId) return;
    setError(null);
    let token: string | null = null;
    try {
      token = await getAccessToken();
    } catch (e) {
      setError(`session error: ${(e as Error).message}`);
      return;
    }
    if (!token) {
      setError('Authentication required.');
      return;
    }
    const wsBase = apiBaseUrl.replace(/^http/, 'ws');
    const url = `${wsBase}/ws/cameras/${cameraId}/preview?token=${encodeURIComponent(
      token,
    )}&fps=10&quality=70`;
    const ws = new WebSocket(url);
    ws.onopen = () => setStreaming(true);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'frame' && typeof msg.data === 'string') {
          setFrame(msg.data);
        } else if (msg.type === 'error') {
          setError(`stream: ${msg.message}`);
        }
      } catch {
        // ignore malformed message
      }
    };
    ws.onclose = (ev) => {
      setStreaming(false);
      wsRef.current = null;
      if (ev.code !== 1000) {
        setError(`stream closed (${ev.code})${ev.reason ? `: ${ev.reason}` : ''}`);
      }
    };
    ws.onerror = () => setError('WebSocket error.');
    wsRef.current = ws;
  }, [cameraId]);

  // Tear down on camera change and on unmount.
  useEffect(
    () => () => {
      wsRef.current?.close();
      wsRef.current = null;
      setStreaming(false);
      setFrame(null);
    },
    [cameraId],
  );

  const clearError = useCallback(() => setError(null), []);

  return { streaming, frame, error, open, close, clearError };
}
