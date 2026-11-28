import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { errorText } from './format';

/** Loads on every screen focus. `reload` can be called after an action. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError(undefined);
    } catch (err) {
      setError(errorText(err));
    }
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  return { data, error, reload };
}
