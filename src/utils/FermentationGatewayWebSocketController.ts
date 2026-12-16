import {BubbleActivityDTO, FermentationGatewaySensorStatus, FermentationMeasurementDTO, FermentationMeasurementRuntimeState} from '../model/Fermentation';
import {debugMetrics} from './debugMetrics';

export const recoveryResources = ['measurements', 'activity', 'state', 'actions'] as const;
export type GatewayRecoveryResource = typeof recoveryResources[number];
export type GatewayRecovery = {generation: string; revisions: Record<GatewayRecoveryResource, number>};

export const validGatewayRecovery = (value: any): value is GatewayRecovery =>
  typeof value?.generation === 'string' && value.generation.length > 0
  && recoveryResources.every(resource => Number.isSafeInteger(value.revisions?.[resource]) && value.revisions[resource] >= 0);

export type FermentationGatewayMessage = {recovery?: GatewayRecovery} & (
  | {type: 'FERMENTATION_GATEWAY_SNAPSHOT'; sensors: FermentationGatewaySensorStatus[]}
  | {type: 'FERMENTATION_SENSOR_STATUS_CHANGED'; sensor: FermentationGatewaySensorStatus}
  | {type: 'FERMENTATION_SENSOR_RUNTIME_CHANGED'; deviceUid: string; measurementState: FermentationMeasurementRuntimeState; updatedAt: string}
  | {type: 'FERMENTATION_SENSOR_CAPABILITIES_CHANGED'; deviceUid: string; capabilities: string[]; updatedAt: string}
  | {type: 'FERMENTATION_DATA_CHANGED'; beerId: string; change: 'MEASUREMENT' | 'STATE' | 'RECIPE_ACTIONS'}
  | {type: 'FERMENTATION_DATA_CHANGED'; beerId: string; change: 'BUBBLE_ACTIVITY'; activity?: BubbleActivityDTO}
  | {type: 'FERMENTATION_MEASUREMENT_RECORDED'; beerId: string; measurement: FermentationMeasurementDTO}
  | {type: 'FERMENTATION_MEASUREMENT_CREATED'; beerId: string; measurement: FermentationMeasurementDTO}
  | {type: 'FERMENTATION_BUBBLE_ACTIVITY_RECORDED'; beerId: string; activity: BubbleActivityDTO});

export const buildFermentationGatewayWebSocketUrl = (location: Pick<Location, 'protocol' | 'host'> = window.location): string =>
  `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/fermentation/ui`;

const nonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const finiteTimestamp = (value: unknown): boolean => nonEmptyString(value) && Number.isFinite(Date.parse(value));
const validActivity = (activity: any): activity is BubbleActivityDTO => (
  nonEmptyString(activity?.deviceId) && Number.isInteger(activity.sequence) && activity.sequence >= 0
  && Number.isInteger(activity.bubbleCount) && activity.bubbleCount >= 0
  && Number.isInteger(activity.windowSeconds) && activity.windowSeconds > 0
  && finiteTimestamp(activity.windowEndedAt)
  && (activity.averagePressureDeltaPa == null || Number.isFinite(activity.averagePressureDeltaPa))
);

export const parseFermentationGatewayMessage = (data: unknown): FermentationGatewayMessage | undefined => {
  try {
    const value = typeof data === 'string' ? JSON.parse(data) : data;
    if (value?.type === 'FERMENTATION_GATEWAY_SNAPSHOT' && Array.isArray(value.sensors)) return value;
    if (value?.type === 'FERMENTATION_SENSOR_STATUS_CHANGED' && value.sensor?.deviceUid) return value;
    if (value?.type === 'FERMENTATION_SENSOR_CAPABILITIES_CHANGED'
      && typeof value.deviceUid === 'string' && value.deviceUid.trim()
      && Array.isArray(value.capabilities) && value.capabilities.every((item: unknown) => typeof item === 'string')
      && typeof value.updatedAt === 'string') return value;
    if (value?.type === 'FERMENTATION_SENSOR_RUNTIME_CHANGED'
      && typeof value.deviceUid === 'string'
      && value.deviceUid.trim().length > 0
      && ['IDLE', 'RUNNING', 'PAUSED'].includes(value.measurementState)
      && typeof value.updatedAt === 'string'
      && value.updatedAt.trim().length > 0) return value;
    if (!nonEmptyString(value?.beerId)) return undefined;
    if (value.type === 'FERMENTATION_DATA_CHANGED') {
      if (value.change === 'BUBBLE_ACTIVITY') return !('activity' in value) || validActivity(value.activity) ? value : undefined;
      if (value.change === 'MEASUREMENT' || value.change === 'STATE' || value.change === 'RECIPE_ACTIONS') return value;
    }
    if (value.type === 'FERMENTATION_MEASUREMENT_CREATED' || value.type === 'FERMENTATION_MEASUREMENT_RECORDED') {
      const {id, beerId, finishedBeerId, measuredAt} = value.measurement ?? {};
      if ((nonEmptyString(id) || (Number.isSafeInteger(id) && id > 0)) && finiteTimestamp(measuredAt)
        && (beerId ?? value.beerId) === value.beerId && (finishedBeerId ?? value.beerId) === value.beerId) return value;
    }
    if (value.type === 'FERMENTATION_BUBBLE_ACTIVITY_RECORDED' && validActivity(value.activity)) return value;
  } catch (_) {
    // Malformed and unknown gateway messages are deliberately non-fatal.
  }
  return undefined;
};

const reconnectDelays = [2000, 5000, 10000, 20000, 30000];
const stableConnectionMs = 30_000;
const snapshotTimeoutMs = 10_000;

export class FermentationGatewayWebSocketController {
  private socket?: WebSocket;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private snapshotTimer?: ReturnType<typeof setTimeout>;
  private reconnectAttempt = 0;
  private stopped = true;

  constructor(
    private readonly onMessage: (message: FermentationGatewayMessage) => void,
    private readonly onConnectionChanged: (connected: boolean) => void,
    private readonly url = buildFermentationGatewayWebSocketUrl(),
  ) {}

  connect(): void {
    this.stopped = false;
    if (this.socket || this.reconnectTimer) return;
    this.openSocket();
  }

  disconnect(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.clearSnapshotTimer();
    const socket = this.socket;
    this.socket = undefined;
    if (socket) {
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      socket.close();
      this.onConnectionChanged(false);
    }
    this.reconnectAttempt = 0;
  }

  private clearSnapshotTimer(): void {
    clearTimeout(this.snapshotTimer);
    this.snapshotTimer = undefined;
  }

  private openSocket(): void {
    if (this.stopped || this.socket) return;
    const socket = new WebSocket(this.url);
    this.socket = socket;
    let snapshotAt: number | undefined;
    let failed = false;
    let snapshotTimedOut = false;
    debugMetrics.communicationEvent('fermentation-gateway', 'connecting', {attempt: this.reconnectAttempt + 1});
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.snapshotTimer = setTimeout(() => {
        snapshotTimedOut = true;
        socket.close(4000, 'Initial snapshot timeout');
      }, snapshotTimeoutMs);
      debugMetrics.communicationEvent('fermentation-gateway', 'open');
      this.onConnectionChanged(true);
    };
    socket.onmessage = event => {
      if (this.socket !== socket) return;
      const message = parseFermentationGatewayMessage(event.data);
      if (!message) return;
      if (message.type === 'FERMENTATION_GATEWAY_SNAPSHOT') {
        if (snapshotAt !== undefined) return;
        this.clearSnapshotTimer();
        snapshotAt = performance.now();
        debugMetrics.communicationEvent('fermentation-gateway', 'snapshot', {sensors: message.sensors.length});
      }
      this.onMessage(message);
    };
    socket.onerror = () => { failed = true; };
    socket.onclose = event => {
      if (this.socket !== socket) return;
      this.clearSnapshotTimer();
      this.socket = undefined;
      this.onConnectionChanged(false);
      if (snapshotAt !== undefined && performance.now() - snapshotAt >= stableConnectionMs) this.reconnectAttempt = 0;
      const reason = snapshotTimedOut ? 'snapshot-timeout' : failed ? 'transport-error' : 'peer-close';
      debugMetrics.communicationEvent('fermentation-gateway', 'closed', {code: event?.code, reason});
      this.scheduleReconnect(reason);
    };
  }

  private scheduleReconnect(reason: string): void {
    if (this.reconnectTimer || this.stopped) return;
    const delay = reconnectDelays[Math.min(this.reconnectAttempt, reconnectDelays.length - 1)];
    this.reconnectAttempt += 1;
    debugMetrics.communicationEvent('fermentation-gateway', 'retry', {reason, delayMs: delay, attempt: this.reconnectAttempt});
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.openSocket();
    }, delay);
  }
}
