export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type RequestOptions = {
  body?: unknown;
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  token?: string;
};

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');

const getApiBaseUrl = () => {
  if (!configuredApiUrl) {
    throw new Error('Set EXPO_PUBLIC_API_URL to the LMS API URL before starting the app.');
  }
  return /\/api$/i.test(configuredApiUrl) ? configuredApiUrl : `${configuredApiUrl}/api`;
};

export const apiRequest = async <T,>(endpoint: string, options: RequestOptions = {}): Promise<T> => {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const response = await fetch(`${getApiBaseUrl()}${endpoint}`, {
    method: options.method || 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const responseText = await response.text();
  let data: unknown;
  try {
    data = responseText ? JSON.parse(responseText) : null;
  } catch {
    throw new Error('The LMS API returned an invalid response.');
  }

  if (!response.ok) {
    const message = data && typeof data === 'object' && 'message' in data &&
      typeof data.message === 'string'
      ? data.message
      : `The LMS API request failed (${response.status}).`;
    throw new ApiError(message, response.status);
  }
  if (data === null) throw new Error('The LMS API returned an empty response.');
  return data as T;
};
