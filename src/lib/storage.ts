import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const CAMERA_ID_KEY = 'cadence.cameraId';
export const ACTIVE_SESSION_KEY = 'cadence.activeSessionId';

/** Hook that mirrors a string under an AsyncStorage key. Value starts as
 * `null` until the first read resolves; setting to '' removes the key. */
export function useStoredString(key: string): {
  value: string;
  ready: boolean;
  set: (next: string) => Promise<void>;
} {
  const [value, setValue] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(key)
      .then((v) => {
        if (cancelled) return;
        setValue(v ?? '');
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const set = useCallback(
    async (next: string) => {
      setValue(next);
      if (next) await AsyncStorage.setItem(key, next);
      else await AsyncStorage.removeItem(key);
    },
    [key],
  );

  return { value, ready, set };
}

export async function readStoredString(key: string): Promise<string | null> {
  return AsyncStorage.getItem(key);
}

export async function writeStoredString(key: string, value: string): Promise<void> {
  if (value) await AsyncStorage.setItem(key, value);
  else await AsyncStorage.removeItem(key);
}
