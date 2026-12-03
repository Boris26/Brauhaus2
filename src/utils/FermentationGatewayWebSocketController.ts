import {BubbleActivityDTO, FermentationGatewaySensorStatus, FermentationMeasurementDTO, FermentationMeasurementRuntimeState} from '../model/Fermentation';

export type FermentationGatewayMessage =
  | {type: 'FERMENTATION_GATEWAY_SNAPSHOT'; sensors: FermentationGatewaySensorStatus[]}
  | {type: 'FERMENTATION_SENSOR_STATUS_CHANGED'; sensor: FermentationGatewaySensorStatus}
  | {type: 'FERMENTATION_SENSOR_RUNTIME_CHANGED'; deviceUid: string; measurementState: FermentationMeasurementRuntimeState; updatedAt: string}
  | {type: 'FERMENTATION_DATA_CHANGED'; beerId: string; change: 'MEASUREMENT' | 'BUBBLE_ACTIVITY' | 'STATE'}
  | {type: 'FERMENTATION_MEASUREMENT_RECORDED' | 'FERMENTATION_MEASUREMENT_CREATED'; beerId: string; measurement: FermentationMeasurementDTO}
  | {type: 'FERMENTATION_BUBBLE_ACTIVITY_RECORDED'; beerId: string; activity: BubbleActivityDTO};

type TemperatureRequestResult = {type: 'FERMENTATION_TEMPERATURE_REQUEST_RESULT'; beerId: string; requestId: string}
  & ({measurement: FermentationMeasurementDTO} | {error: string});

type PendingTemperatureRequest = {
  beerId: string;
  finish: (result: {measurement: FermentationMeasurementDTO} | {error: string}) => void;
};

export const buildFermentationGatewayWebSocketUrl = (location: Pick<Location, 'protocol' | 'host'> = window.location): string =>
  `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/fermentation/ui`;

export const parseFermentationGatewayMessage = (data: unknown): FermentationGatewayMessage | TemperatureRequestResult | undefined => {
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
    if (value?.type === 'FERMENTATION_DATA_CHANGED'
      && typeof value.beerId === 'string'
      && value.beerId.length > 0
      && ['MEASUREMENT', 'BUBBLE_ACTIVITY', 'STATE'].includes(value.change)) return value;
    if (['FERMENTATION_MEASUREMENT_RECORDED', 'FERMENTATION_MEASUREMENT_CREATED'].includes(value?.type)
      && typeof value.beerId === 'string' && value.measurement?.id) return value;
    if (value?.type === 'FERMENTATION_BUBBLE_ACTIVITY_RECORDED' && typeof value.beerId === 'string' && value.activity?.deviceId && Number.isFinite(value.activity?.sequence)) return value;
    if (value?.type === 'FERMENTATION_TEMPERATURE_REQUEST_RESULT'
      && typeof value.beerId === 'string' && typeof value.requestId === 'string'
      && (typeof value.error === 'string' || (value.measurement?.id
        && value.measurement.source === 'SENSOR'
        && Number.isFinite(value.measurement.beerTemperatureC)
        && Number.isFinite(Date.parse(value.measurement.measuredAt))))) return value;
  } catch (_) {
    // Malformed and unknown gateway messages are deliberately non-fatal.
  }
  return undefined;
};

const reconnectDelays = [2000, 5000, 10000, 20000, 30000];
const temperatureRequestTimeoutMs = 25_000;

export class FermentationGatewayWebSocketController {
  private socket?: WebSocket;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private reconnectAttempt = 0;
  private stopped = true;
  private readonly temperatureRequests = new Map<string, PendingTemperatureRequest>();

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
    this.failTemperatureRequests();
    socket?.close();
    this.onConnectionChanged(false);
  }

  requestTemperature(beerId: string): Promise<FermentationMeasurementDTO> {
    return new Promise((resolve, reject) => {
      const socket = this.socket;
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        reject(new Error('GATEWAY_DISCONNECTED'));
        return;
      }
      const requestId = crypto.randomUUID();
      const finish: PendingTemperatureRequest['finish'] = result => {
        clearTimeout(timer);
        this.temperatureRequests.delete(requestId);
        if ('error' in result) reject(new Error(result.error));
        else resolve(result.measurement);
      };
      const timer = setTimeout(() => finish({error: 'TEMPERATURE_TIMEOUT'}), temperatureRequestTimeoutMs);
      this.temperatureRequests.set(requestId, {beerId, finish});
      try {
        socket.send(JSON.stringify({type: 'REQUEST_TEMPERATURE_MEASUREMENT', beerId, requestId}));
      } catch (_) {
        finish({error: 'GATEWAY_DISCONNECTED'});
      }
    });
  }

  private failTemperatureRequests(): void {
    this.temperatureRequests.forEach(request => request.finish({error: 'GATEWAY_DISCONNECTED'}));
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
      if (message?.type === 'FERMENTATION_TEMPERATURE_REQUEST_RESULT') {
        const request = this.temperatureRequests.get(message.requestId);
        if (request?.beerId === message.beerId) request.finish(message);
      } else if (message) this.onMessage(message);
      else if (process.env.NODE_ENV === 'development') console.debug('Unbekannte Nachricht vom Gärsensor-Gateway ignoriert.');
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      this.failTemperatureRequests();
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
