import { useEffect, useCallback } from 'react';
import { useSecurityStore } from '@/store/useSecurityStore';
import { queryClient } from '@/lib/queryClient';
import { toast } from 'sonner';
import { BASE_URL } from '@/lib/api-client';
import { devLog } from '@/lib/devLog';

let socket: WebSocket | null = null;
let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
const sendBuffer: string[] = [];
let autoReconnect = true;
const recentEventIds = new Set<string>();

// Set after a connection attempt that never opened — usually an expired access
// token — so the next attempt fetches a fresh one first.
let refreshBeforeConnect = false;
// True while connect() is awaiting a token, so overlapping calls (the layout
// and the header both mount the hook) open one socket, not two.
let connecting = false;

/** Exchanges the httpOnly refresh cookie for a new access token. */
async function refreshAccessToken(): Promise<string | null> {
  try {
    const res = await fetch(`${BASE_URL}/api/v1/auth/refresh`, { method: 'POST', credentials: 'include' });
    if (!res.ok) return null;
    const token = (await res.json())?.data?.token as string | undefined;
    if (token) localStorage.setItem('cs-token', token);
    return token ?? null;
  } catch {
    return null;
  }
}

const scheduleReconnect = () => {
  if (autoReconnect && !reconnectTimeout) {
    reconnectTimeout = setTimeout(() => {
      reconnectTimeout = null;
      void connect();
    }, 5000);
  }
};

const connect = async () => {
  const store = useSecurityStore.getState();

  if (connecting || (socket && (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN))) {
    return;
  }

  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
  }

  devLog.log('[useWebSocket] Connecting to security event stream...');
  store.setWsStatus('reconnecting');

  // The server only accepts the stream for a signed-in session.
  let token = localStorage.getItem('cs-token');
  if (!token || refreshBeforeConnect) {
    connecting = true;
    token = (await refreshAccessToken()) ?? token;
    connecting = false;
    refreshBeforeConnect = false;
  }
  if (!token) {
    // Signed out. The layout reconnects after the next sign-in.
    store.setWsStatus('disconnected');
    return;
  }

  // Same origin as the page; Vite proxies /ws to the API server.
  const wsBase = import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace(/^http/, 'ws')
    : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`;
  const url = `${wsBase}/ws`;

  // Browsers cannot set headers on a WebSocket, so the access token travels as
  // a subprotocol (kept out of URLs and access logs).
  const ws = new WebSocket(url, ['cloudsentinel.v1', `bearer.${token}`]);
  socket = ws;
  let opened = false;

  ws.onopen = () => {
    opened = true;
    devLog.log('[useWebSocket] Event stream connected.');
    store.setWsStatus('connected');
    autoReconnect = true;

    // Flush buffer
    while (sendBuffer.length > 0) {
      const msg = sendBuffer.shift();
      if (msg) ws.send(msg);
    }

    toast.success('Event stream connected', {
      description: 'Receiving live updates from the platform.',
      duration: 3000
    });
  };

  ws.onclose = (event) => {
    devLog.log('[useWebSocket] Connection closed.');
    socket = null;
    store.setWsStatus('disconnected');

    // Rejected at the handshake, or closed by the server because the session
    // ended: get a fresh access token before trying again.
    if (!opened || event.code === 4401) refreshBeforeConnect = true;
    scheduleReconnect();
  };

  ws.onerror = (err) => {
    devLog.error('[useWebSocket] Socket error:', err);
  };

  ws.onmessage = (messageEvent) => {
    try {
      const data = JSON.parse(messageEvent.data);
      const { type, payload, id } = data;

      // Handle system info setup message
      if (type === 'SYSTEM_INFO') {
        devLog.log('[useWebSocket] System Info:', payload);
        return;
      }

      if (id && recentEventIds.has(id)) return;
      if (id) {
        recentEventIds.add(id);
        setTimeout(() => recentEventIds.delete(id), 5000);
      }

      devLog.log(`[useWebSocket] Received broadcast: ${type}`, payload);

      // Map event types to TanStack Query invalidation keys
      switch (type) {
        case 'TRUST_SCORE_CHANGE': {
          queryClient.invalidateQueries({ queryKey: ['overview', 'stats'] });
          queryClient.invalidateQueries({ queryKey: ['overview', 'activity'] });
          queryClient.invalidateQueries({ queryKey: ['sessions'] });

          // This is one session's score, not an organisation-wide figure.
          const { newScore, username } = payload;
          if (newScore < 50) {
            toast.error(`Trust score critical for ${username}`, {
              description: `Session trust dropped to ${newScore}. Review credentials and device compliance.`,
              duration: 6000
            });
          } else {
            toast.info(`Trust score updated for ${username}`, {
              description: `Session trust is now ${newScore}.`,
              duration: 3000
            });
          }
          break;
        }

        case 'ATTESTATION_RESULT': {
          queryKeyInvalidateAll(['attestation', 'workloads']);
          // Only fires when a real attestation provider returns a result, so the
          // wording states the outcome without embellishing how it was reached.
          if (payload.status === 'fail') {
            toast.error('Attestation failed', {
              description: `Workload ${payload.workloadId} did not pass quote verification.`,
              duration: 5000
            });
          } else {
            toast.success('Attestation passed', {
              description: `Workload ${payload.workloadId} verified.`,
              duration: 3000
            });
          }
          break;
        }

        case 'THREAT_DETECTED': {
          queryKeyInvalidateAll(['threats', 'overview']);
          const threat = payload;
          // Source IP and risk score are nullable — omit them from the message
          // rather than printing "undefined" or substituting a value.
          const details = [
            threat.sourceIp ? `from ${threat.sourceIp}` : null,
            threat.riskScore !== null && threat.riskScore !== undefined ? `risk ${threat.riskScore}` : null,
          ].filter(Boolean).join(', ');

          const description = details ? `${threat.description} (${details})` : threat.description;

          if (threat.severity === 'critical' || threat.severity === 'high') {
            toast.error(`${threat.severity === 'critical' ? 'Critical' : 'High severity'}: ${threat.title}`, {
              description,
              duration: threat.severity === 'critical' ? 7000 : 5000
            });
          } else {
            toast.warning(`Threat flagged: ${threat.title}`, { description, duration: 4000 });
          }
          break;
        }

        case 'THREAT_RESOLVED': {
          queryKeyInvalidateAll(['threats', 'overview']);
          toast.success('Incident Resolved', {
            description: `Threat "${payload.title}" is now marked resolved.`,
            duration: 3000
          });
          break;
        }

        case 'POLICY_VIOLATION': {
          queryKeyInvalidateAll(['zta-policies', 'overview', 'audit-logs']);
          toast.warning('Policy violation', {
            description: `${payload.violationCount} session${payload.violationCount === 1 ? '' : 's'} would be denied by "${payload.policyName}".`,
            duration: 4000
          });
          break;
        }
      }
    } catch (err) {
      devLog.error('[useWebSocket] Message parsing error:', err);
    }
  };
};

function queryKeyInvalidateAll(keys: string[]) {
  keys.forEach(k => {
    queryClient.invalidateQueries({ queryKey: [k] });
  });
}

export function useWebSocket() {
  const wsStatus = useSecurityStore((s) => s.wsStatus);

  const send = useCallback((data: string | Record<string, unknown>) => {
    const stringified = typeof data === 'string' ? data : JSON.stringify(data);
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(stringified);
    } else {
      sendBuffer.push(stringified);
      toast.info('Command Queued', {
        description: 'Connection offline. Command will execute once reconnected.',
        duration: 3000
      });
    }
  }, []);

  const disconnectManual = useCallback(() => {
    autoReconnect = false;
    if (reconnectTimeout) {
      clearTimeout(reconnectTimeout);
      reconnectTimeout = null;
    }
    if (socket) {
      socket.close();
      socket = null;
    }
    useSecurityStore.getState().setWsStatus('disconnected');
    toast.error('Disconnected from Stream', {
      description: 'Real-time security updates are paused.',
      duration: 3000
    });
  }, []);

  const connectManual = useCallback(() => {
    autoReconnect = true;
    void connect();
  }, []);

  useEffect(() => {
    void connect();
    return () => {
      // Keep socket open across hooks lifecycle to maintain single connection
    };
  }, []);

  return {
    send,
    wsStatus,
    connect: connectManual,
    disconnect: disconnectManual
  };
}
