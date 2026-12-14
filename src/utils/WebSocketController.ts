import { io, Socket } from 'socket.io-client';
import {controllerDiagnostic} from './controllerDiagnostics';
import {controllerRetryDelay} from './controllerRetry';

export interface SocketConnectionStatus {
  connected: boolean;
  socketId?: string;
}

export type MessageHandler = (event: { event: string; data?: any }) => void;
const realtimeEvents = ['heating-running-changed', 'agitator-state-changed', 'alarm-state-changed', 'warning-state-changed', 'temperature-sensor-state-changed', 'temperature-sensors-changed', 'thermal-calibration-changed', 'agitator-defaults-changed', 'brew-recovery-state-changed', 'brewing-status-changed', 'brewing-telemetry', 'brewing-status-heartbeat', 'water-filling-state-changed', 'water-filling-heartbeat'] as const;

type TransportFailure = {
  status?: number;
  description?: unknown;
  context?: XMLHttpRequest;
};

const accessStatus = (error: unknown): number | undefined => {
  const failure = error as TransportFailure | undefined;
  const status = failure?.context?.status || failure?.status || failure?.description;
  return status === 401 || status === 403 ? status : undefined;
};

export class WebSocketController {
  private socket: Socket | null = null;
  private messageHandler: MessageHandler | null = null;
  private serverUrl?: string;
  private clockMonitor?: ReturnType<typeof setInterval>;
  private awaitingRetrySince?: number;
  private connectFailureReported = false;
  private accessDenied = false;
  private accessRetryTimer?: ReturnType<typeof setTimeout>;
  private accessRetryAttempt = 0;
  private reconnectListener = (attempt: number) => {
    const delayMs = this.awaitingRetrySince === undefined ? undefined : Date.now() - this.awaitingRetrySince;
    controllerDiagnostic('socket-reconnect', {attempt, delayMs});
    this.awaitingRetrySince = undefined;
  };
  private offlineListener = () => {
    this.cancelAccessRetry();
    this.socket?.disconnect();
  };
  private onlineListener = () => {
    if (this.socket) this.retrySocket(this.socket);
  };
  private resumeListener = () => {
    if (!this.accessDenied && document.visibilityState !== 'hidden') this.messageHandler?.({event: 'resume'});
  };

  constructor(url?: string) {
    // Relative values such as /api/controller are REST prefixes, not Socket.IO
    // namespaces. In that case Socket.IO must use the current origin and the
    // default namespace. Absolute URLs remain supported for explicit hosts.
    this.serverUrl = url && !url.startsWith('/') ? url : undefined;
  }

  connect() {
    if (this.socket) return;

    const socketOptions = {path: '/socket.io', reconnection: true,
      reconnectionDelay: 1000, reconnectionDelayMax: 30000, randomizationFactor: 0.5, timeout: 8000};
    this.socket = this.serverUrl
      ? io(this.serverUrl, socketOptions)
      : io(socketOptions);

    const socket = this.socket;
    controllerDiagnostic('socket-open', {path: '/socket.io'});
    window.addEventListener('offline', this.offlineListener);
    window.addEventListener('online', this.onlineListener);
    window.addEventListener('pageshow', this.resumeListener);
    document.addEventListener('visibilitychange', this.resumeListener);
    let wallAt = Date.now();
    let performanceAt = performance.now();
    this.clockMonitor = setInterval(() => {
      const wallNow = Date.now();
      const performanceNow = performance.now();
      // Diagnostic only: detect suspended callbacks/OS clocks; never project time from wallclock.
      if (Math.abs((wallNow - wallAt) - (performanceNow - performanceAt)) > 2000 || performanceNow - performanceAt > 10000) this.resumeListener();
      wallAt = wallNow;
      performanceAt = performanceNow;
    }, 2000);
    socket.io?.on('reconnect_attempt', this.reconnectListener);
    socket.on('connect_error', error => this.reportFailure(socket, error));
    this.socket.on('connect', () => {
      if (this.socket !== socket) return;
      this.cancelAccessRetry();
      this.accessRetryAttempt = 0;
      this.connectFailureReported = false;
      this.awaitingRetrySince = undefined;
      const engine = socket.io?.engine;
      controllerDiagnostic('socket-connected', {transport: engine?.transport.name});
      // This engine is discarded on disconnect. Attach once to record the
      // optional upgrade without treating a healthy polling fallback as failure.
      engine?.once('upgrade', ({name}: {name: string}) => controllerDiagnostic('socket-upgraded', {transport: name}));
      engine?.once('upgradeError', () => controllerDiagnostic('socket-upgrade-failed', {transport: engine.transport.name}));
      this.messageHandler?.({
        event: 'connection-status',
        data: {connected: true, socketId: socket.id},
      });
    });
    this.socket.on('disconnect', (reason, error) => {
      if (this.socket !== socket) return;
      this.awaitingRetrySince = Date.now();
      controllerDiagnostic('socket-disconnected', {reason, status: accessStatus(error)});
      this.messageHandler?.({event: 'connection-status', data: {connected: false, socketId: undefined}});
      if (accessStatus(error)) this.reportFailure(socket, error);
    });
    this.socket.on('overheat', (data: any) => {
      if (this.socket === socket && this.messageHandler) {
        this.messageHandler({ event: 'overheat', data });
      }
    });
    this.socket.on('brew-session-running', (data?: any) => {
      if (this.socket === socket && this.messageHandler) {
        this.messageHandler({ event: 'brew-session-running', data });
      }
    });
    realtimeEvents.forEach((event) => this.socket!.on(event, (data: unknown) => {
      if (this.socket === socket) this.messageHandler?.({event, data});
    }));
  }

  private reportFailure(socket: Socket, error: unknown): void {
    if (this.socket !== socket || this.accessDenied) return;
    this.awaitingRetrySince = Date.now();
    const status = accessStatus(error);
    if (status !== undefined) {
      this.accessDenied = true;
      // Pause the regular transport backoff. A sparse handshake can detect a
      // corrected access rule without waiting for the browser to go online again.
      socket.io.reconnection(false);
      if (this.accessRetryAttempt === 0) {
        const boundary = (error as TransportFailure).context?.getResponseHeader?.('X-Braumeister-Access-Boundary');
        console.warn('[controller-communication]', {event: 'socket-access-denied', status,
          boundary: boundary === 'request-boundary' || boundary === 'caddy-lan' ? boundary : undefined});
      }
      const delayMs = controllerRetryDelay(this.accessRetryAttempt++);
      controllerDiagnostic('socket-access-retry-scheduled', {status, delayMs});
      this.accessRetryTimer = setTimeout(() => {
        this.accessRetryTimer = undefined;
        if (this.socket === socket && navigator.onLine) this.retrySocket(socket);
      }, delayMs);
      this.messageHandler?.({event: 'connection-error', data: {status}});
    } else if (!this.connectFailureReported) {
      this.connectFailureReported = true;
      controllerDiagnostic('socket-connect-failed');
      this.messageHandler?.({event: 'connection-error'});
    }
  }

  private cancelAccessRetry() {
    clearTimeout(this.accessRetryTimer);
    this.accessRetryTimer = undefined;
  }

  private retrySocket(socket: Socket) {
    this.cancelAccessRetry();
    this.accessDenied = false;
    this.connectFailureReported = false;
    socket.io.reconnection(true);
    socket.connect();
  }

  onMessage(handler: MessageHandler) {
    this.messageHandler = handler;
  }

  disconnect() {
    if (this.socket) {
      const socket = this.socket;
      this.socket = null;
      this.cancelAccessRetry();
      this.accessRetryAttempt = 0;
      this.awaitingRetrySince = undefined;
      this.connectFailureReported = false;
      this.accessDenied = false;
      window.removeEventListener('offline', this.offlineListener);
      window.removeEventListener('online', this.onlineListener);
      window.removeEventListener('pageshow', this.resumeListener);
      document.removeEventListener('visibilitychange', this.resumeListener);
      clearInterval(this.clockMonitor);
      this.clockMonitor = undefined;
      socket.io?.off('reconnect_attempt', this.reconnectListener);
      socket.removeAllListeners?.();
      socket.disconnect();
    }
  }
}
