// RoboMill-expo/lib/apiClient.ts
import { useAuth } from '@clerk/clerk-expo';
import { useCallback } from 'react';

const API_URL = process.env.EXPO_PUBLIC_API_URL;
if (!API_URL) throw new Error('EXPO_PUBLIC_API_URL is not set in .env');

export function useApiClient() {
  const { getToken } = useAuth();

  const apiFetch = useCallback(
    async (path: string, options: RequestInit = {}): Promise<Response> => {
      const token = await getToken();
      return fetch(`${API_URL}${path}`, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options.headers ?? {}),
        },
      });
    },
    [getToken]
  );

  return { apiFetch, apiUrl: API_URL };
}
