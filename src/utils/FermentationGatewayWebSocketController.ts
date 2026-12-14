import {BubbleActivityDTO, FermentationGatewaySensorStatus, FermentationMeasurementDTO, FermentationMeasurementRuntimeState} from '../model/Fermentation';

export type FermentationGatewayMessage =
  | {type: 'FERMENTATION_GATEWAY_SNAPSHOT'; sensors: FermentationGatewaySensorStatus[]}
  | {type: 'FERMENTATION_SENSOR_STATUS_CHANGED'; sensor: FermentationGatewaySensorStatus}
  | {type: 'FERMENTATION_SENSOR_RUNTIME_CHANGED'; deviceUid: string; measurementState: FermentationMeasurementRuntimeState; updatedAt: string}
  | {type: 'FERMENTATION_DATA_CHANGED'; beerId: string; change: 'MEASUREMENT' | 'BUBBLE_ACTIVITY' | 'STATE' | 'RECIPE_ACTIONS'}
  | {type: 'FERMENTATION_DATA_CHANGED'; beerId: string; change: 'BUBBLE_ACTIVITY'; activity: BubbleActivityDTO}
  | {type: 'FERMENTATION_MEASUREMENT_RECORDED'; beerId: string; measurement: FermentationMeasurementDTO}
  | {type: 'FERMENTATION_MEASUREMENT_CREATED'; beerId: string; measurement: FermentationMeasurementDTO}
  | {type: 'FERMENTATION_BUBBLE_ACTIVITY_RECORDED'; beerId: string; activity: BubbleActivityDTO};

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
        && (beerId ?? finishedBeerId ?? value.beerId) === value.beerId) return value;
    }
    if (value.type === 'FERMENTATION_BUBBLE_ACTIVITY_RECORDED' && validActivity(value.activity)) return value;
  } catch (_) {
    // Malformed and unknown gateway messages are deliberately non-fatal.
  }
  return undefined;
};

const reconnectDelays = [2000, 5000, 10000, 20000, 30000];

export class FermentationGatewayWebSocketController {
  private socket?: WebSocket;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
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
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
    this.onConnectionChanged(false);
  }

  private openSocket(): void {
    if (this.stopped || this.socket) return;
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.reconnectAttempt = 0;
      this.onConnectionChanged(true);
    };
    socket.onmessage = event => {
      if (this.socket !== socket) return;
      const message = parseFermentationGatewayMessage(event.data);
      if (message) this.onMessage(message);
      else if (process.env.NODE_ENV === 'development') console.debug('Unbekannte Nachricht vom Gärsensor-Gateway ignoriert.');
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      this.onConnectionChanged(false);
      if (!this.stopped) this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.stopped) return;
    const delay = reconnectDelays[Math.min(this.reconnectAttempt, reconnectDelays.length - 1)];
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.openSocket();
    }, delay);
  }
}
