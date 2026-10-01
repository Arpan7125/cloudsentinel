import { useEffect, useCallback } from 'react';
import { useSecurityStore } from '@/store/useSecurityStore';
import { queryClient } from '@/lib/queryClient';
import { toast } from 'sonner';

let socket: WebSocket | null = null;
let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
const sendBuffer: string[] = [];
let autoReconnect = true;
const recentEventIds = new Set<string>();

const connect = () => {
  const store = useSecurityStore.getState();

  if (socket && (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN)) {
    return;
  }

  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
  }

  console.log('[useWebSocket] Connecting to security event stream...');
  store.setWsStatus('reconnecting');

  // Same origin as the page; Vite proxies /ws to the API server.
  const wsBase = import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace(/^http/, 'ws')
    : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`;
  const url = `${wsBase}/ws`;

  const ws = new WebSocket(url);
  socket = ws;

  ws.onopen = () => {
    console.log('[useWebSocket] Event stream connected.');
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

  ws.onclose = () => {
    console.log('[useWebSocket] Connection closed.');
    socket = null;
    store.setWsStatus('disconnected');

    if (autoReconnect) {
      reconnectTimeout = setTimeout(() => {
        connect();
      }, 5000);
    }
  };

  ws.onerror = (err) => {
    console.error('[useWebSocket] Socket error:', err);
  };

  ws.onmessage = (messageEvent) => {
    try {
      const data = JSON.parse(messageEvent.data);
      const { type, payload, id } = data;

      // Handle system info setup message
      if (type === 'SYSTEM_INFO') {
        console.log('[useWebSocket] System Info:', payload);
        return;
      }

      if (id && recentEventIds.has(id)) return;
      if (id) {
        recentEventIds.add(id);
        setTimeout(() => recentEventIds.delete(id), 5000);
      }

      console.log(`[useWebSocket] Received broadcast: ${type}`, payload);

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
      console.error('[useWebSocket] Message parsing error:', err);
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
    connect();
  }, []);

  useEffect(() => {
    connect();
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
