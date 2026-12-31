import { useApiStore } from '@/store/useApiStore';
import { devLog } from '@/lib/devLog';
import { markSessionEnded } from '@/lib/session';

/** Error thrown by apiClient, carrying the structured error from the envelope. */
export interface ApiError extends Error {
  status?: number;
  info?: { message: string; code: string; status: number; issues?: unknown[] };
}

/** Standard response envelope returned by every endpoint. */
interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { message: string; code: string; status: number; issues?: unknown[] };
  meta?: { timestamp: string };
}

/**
 * Empty by default: requests go to the page's own origin and Vite proxies
 * /api to the Express server (see vite.config.ts). Set VITE_API_URL only when
 * the API is served from a different origin.
 */
export const BASE_URL: string = import.meta.env.VITE_API_URL ?? '';

export async function apiClient<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const { incrementActiveRequests, decrementActiveRequests } = useApiStore.getState();
  const startTime = performance.now();
  const timestamp = new Date().toISOString();
  
  incrementActiveRequests();
  
  const method = options.method || 'GET';
  
  // Format versioned paths relative to BASE_URL
  const versionedPath = path.startsWith('/api/v1/') ? path : `/api/v1${path.startsWith('/') ? '' : '/'}${path}`;
  const url = path.startsWith('http') ? path : `${BASE_URL}${versionedPath}`;
  
  const token = localStorage.getItem('cs-token');

  devLog.groupCollapsed(
    `%c[API Request] %c${method} %c${versionedPath}`,
    'color: #3b82f6; font-weight: bold;',
    'color: #10b981; font-weight: bold;',
    'color: #e2e8f0;'
  );
  devLog.log(`Request Time: ${timestamp}`);
  devLog.log(`Full URL: ${url}`);
  devLog.groupEnd();

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...options.headers,
  };

  try {
    let response = await fetch(url, {
      ...options,
      headers,
      credentials: 'include',
    });

    // Handle Token Expiry & Silent Refresh
    if (response.status === 401 && !path.includes('/auth/login') && !path.includes('/auth/refresh')) {
      loggerDebug('[API] Access token expired. Attempting silent refresh...');
      try {
        // credentials: 'include' sends the httpOnly refresh cookie. Without it
        // the cookie never reached the server and every session ended after
        // the 15-minute access-token lifetime.
        const refreshResponse = await fetch(`${BASE_URL}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
        });

        if (refreshResponse.ok) {
          const refreshEnvelope = await refreshResponse.json();
          const newToken = refreshEnvelope.data?.token;
          if (newToken) {
            localStorage.setItem('cs-token', newToken);
            // Retry the original request with the new token
            headers['Authorization'] = `Bearer ${newToken}`;
            response = await fetch(url, {
              ...options,
              headers,
              credentials: 'include',
            });
          }
        } else {
          // Refresh failed
          handleAuthFailure();
        }
      } catch {
        handleAuthFailure();
      }
    }

    const endTime = performance.now();
    const duration = Math.round(endTime - startTime);
    const responseTimestamp = new Date().toISOString();

    // The API wraps every response as { success, data, meta } or { success, error }.
    // A non-JSON body means something upstream failed before reaching the API —
    // keep the raw text for the log, but treat it as an envelope-less response.
    const contentType = response.headers.get('content-type');
    const isJson = Boolean(contentType?.includes('application/json'));
    const rawBody = isJson ? null : await response.text();
    const envelope: ApiEnvelope<T> | null = isJson ? await response.json() : null;

    const isSuccess = response.ok && envelope?.success !== false;
    const logColor = isSuccess ? '#10b981' : '#ef4444';

    devLog.groupCollapsed(
      `%c[API Response] %c${method} %c${versionedPath} %c(${response.status}) - ${duration}ms`,
      'color: #3b82f6; font-weight: bold;',
      `color: ${logColor}; font-weight: bold;`,
      'color: #e2e8f0;',
      `color: ${logColor}; font-weight: bold;`
    );
    devLog.log(`Response Time: ${responseTimestamp}`);
    devLog.log(`Status: ${response.status} ${response.statusText}`);
    devLog.log(`Latency: ${duration}ms`);
    devLog.log('Envelope Payload:', envelope ?? rawBody);
    devLog.groupEnd();

    if (!response.ok || envelope?.success === false) {
      const errMessage = envelope?.error?.message || `HTTP error! status: ${response.status}`;
      const error: ApiError = new Error(errMessage);
      error.status = response.status;
      error.info = envelope?.error;
      
      if (response.status === 401) {
        handleAuthFailure();
      }
      
      throw error;
    }

    // Unwrap standardized response envelope
    return envelope?.data as T;
  } catch (error) {
    const endTime = performance.now();
    const duration = Math.round(endTime - startTime);
    
    devLog.groupCollapsed(
      `%c[API Failure] %c${method} %c${versionedPath} - ${duration}ms`,
      'color: #ef4444; font-weight: bold;',
      'color: #f59e0b; font-weight: bold;',
      'color: #e2e8f0;'
    );
    devLog.log(`Failure Time: ${new Date().toISOString()}`);
    devLog.log(`Latency: ${duration}ms`);
    devLog.error('Error Details:', error);
    devLog.groupEnd();

    throw error;
  } finally {
    decrementActiveRequests();
  }
}

function loggerDebug(msg: string) {
  devLog.debug(`%c${msg}`, 'color: #f59e0b; font-weight: bold;');
}

function handleAuthFailure() {
  if (localStorage.getItem('cs-token')) markSessionEnded();
  localStorage.removeItem('cs-token');
  if (window.location.pathname !== '/login') {
    window.location.replace('/login');
  }
}
