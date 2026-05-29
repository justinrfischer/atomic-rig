// RoboMill-expo/lib/apiClient.ts
import { useAuth } from '@clerk/clerk-expo';

const API_URL = process.env.EXPO_PUBLIC_API_URL!;

export function useApiClient() {
  const { getToken } = useAuth();

  async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
    const token = await getToken();
    return fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {}),
      },
    });
  }

  return { apiFetch, apiUrl: API_URL };
}
