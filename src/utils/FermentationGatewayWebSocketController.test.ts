import {buildFermentationGatewayWebSocketUrl, FermentationGatewayWebSocketController, parseFermentationGatewayMessage} from './FermentationGatewayWebSocketController';

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: {data: string}) => void) | null = null;
  close = jest.fn(() => this.onclose?.());
  constructor(public url: string) { MockWebSocket.instances.push(this); }
}

describe('FermentationGatewayWebSocketController', () => {
  beforeEach(() => { jest.useFakeTimers(); MockWebSocket.instances = []; (global as any).WebSocket = MockWebSocket; });
  afterEach(() => jest.useRealTimers());

  it('builds same-origin ws and wss URLs without a LAN address', () => {
    expect(buildFermentationGatewayWebSocketUrl({protocol: 'http:', host: 'localhost:3000'} as Location)).toBe('ws://localhost:3000/api/fermentation/ui');
    expect(buildFermentationGatewayWebSocketUrl({protocol: 'https:', host: 'brauhaus.example'} as Location)).toBe('wss://brauhaus.example/api/fermentation/ui');
    expect(buildFermentationGatewayWebSocketUrl({protocol: 'https:', host: 'brauhaus.example'} as Location)).not.toMatch(/192\.168\./);
  });

  it('parses snapshots and status changes and ignores unknown messages', () => {
    expect(parseFermentationGatewayMessage(JSON.stringify({type: 'FERMENTATION_GATEWAY_SNAPSHOT', sensors: []}))).toEqual({type: 'FERMENTATION_GATEWAY_SNAPSHOT', sensors: []});
    expect(parseFermentationGatewayMessage(JSON.stringify({type: 'FERMENTATION_SENSOR_STATUS_CHANGED', sensor: {deviceUid: 'a', status: 'ASSIGNED'}}))?.type).toBe('FERMENTATION_SENSOR_STATUS_CHANGED');
    expect(parseFermentationGatewayMessage('{"type":"UNKNOWN"}')).toBeUndefined();
    expect(parseFermentationGatewayMessage('invalid')).toBeUndefined();
  });

  it('parses fermentation data invalidations and validates their contract', () => {
    expect(parseFermentationGatewayMessage(JSON.stringify({type: 'FERMENTATION_DATA_CHANGED', beerId: 'brew-a', change: 'STATE'}))).toEqual({type: 'FERMENTATION_DATA_CHANGED', beerId: 'brew-a', change: 'STATE'});
    expect(parseFermentationGatewayMessage(JSON.stringify({type: 'FERMENTATION_DATA_CHANGED', beerId: 'brew-a', change: 'MEASUREMENT'}))).toEqual({type: 'FERMENTATION_DATA_CHANGED', beerId: 'brew-a', change: 'MEASUREMENT'});
    const actions = {type: 'FERMENTATION_DATA_CHANGED', beerId: 'brew-a', change: 'RECIPE_ACTIONS'};
    expect(parseFermentationGatewayMessage(JSON.stringify(actions))).toEqual(actions);
    expect(parseFermentationGatewayMessage(JSON.stringify({...actions, beerId: ''}))).toBeUndefined();
    expect(parseFermentationGatewayMessage(JSON.stringify({type: 'FERMENTATION_DATA_CHANGED', beerId: '', change: 'STATE'}))).toBeUndefined();
    expect(parseFermentationGatewayMessage(JSON.stringify({type: 'FERMENTATION_DATA_CHANGED', beerId: 'brew-a', change: 'UNKNOWN'}))).toBeUndefined();
  });

  it('parses persisted measurement and bubble payloads for incremental updates', () => {
    const measurement = {type: 'FERMENTATION_MEASUREMENT_RECORDED', beerId: 'brew-a', measurement: {id: 'm1', finishedBeerId: 'brew-a', measuredAt: '2026-09-17T10:00:00Z', source: 'SENSOR'}};
    const activity = {type: 'FERMENTATION_BUBBLE_ACTIVITY_RECORDED', beerId: 'brew-a', activity: {deviceId: 'sensor-a', sequence: 4, bubbleCount: 1, windowSeconds: 60, windowEndedAt: '2026-09-17T10:00:00Z'}};
    expect(parseFermentationGatewayMessage(JSON.stringify(measurement))).toEqual(measurement);
    const created = {...measurement, type: 'FERMENTATION_MEASUREMENT_CREATED', measurement: {...measurement.measurement, id: 42, beerId: 'brew-a'}};
    expect(parseFermentationGatewayMessage(JSON.stringify(created))).toEqual(created);
    expect(parseFermentationGatewayMessage(JSON.stringify({...measurement, measurement: {...measurement.measurement, finishedBeerId: 'other'}}))).toBeUndefined();
    expect(parseFermentationGatewayMessage(JSON.stringify(activity))).toEqual(activity);
    const persistedMeasurement = {...created, measurement: {...created.measurement, createdAt: '2026-09-17T10:20:00.123456Z'}};
    const changed = {...activity, type: 'FERMENTATION_DATA_CHANGED', change: 'BUBBLE_ACTIVITY'};
    expect(parseFermentationGatewayMessage(JSON.stringify(persistedMeasurement))).toEqual(persistedMeasurement);
    expect(parseFermentationGatewayMessage(JSON.stringify(changed))).toEqual(changed);
    const envelopeMeasurement = {id: 42, measuredAt: measurement.measurement.measuredAt, source: 'SENSOR'};
    const envelopeOnly = {...persistedMeasurement, measurement: envelopeMeasurement};
    expect(parseFermentationGatewayMessage(envelopeOnly)).toEqual(envelopeOnly);
    expect(parseFermentationGatewayMessage({...envelopeOnly, measurement: {...envelopeMeasurement, measuredAt: 'invalid'}})).toBeUndefined();
    expect(parseFermentationGatewayMessage({...persistedMeasurement, beerId: 'other-brew'})).toBeUndefined();
    expect(parseFermentationGatewayMessage({...changed, activity: {...changed.activity, windowSeconds: 0}})).toBeUndefined();
  });

  it.each(['RUNNING', 'PAUSED', 'IDLE'] as const)('parses the %s measurement runtime state', measurementState => {
    const message = {type: 'FERMENTATION_SENSOR_RUNTIME_CHANGED', deviceUid: 'sensor-a', measurementState, updatedAt: '2026-09-14T10:00:00Z'};
    expect(parseFermentationGatewayMessage(JSON.stringify(message))).toEqual(message);
  });

  it('ignores invalid measurement runtime messages', () => {
    const runtime = {type: 'FERMENTATION_SENSOR_RUNTIME_CHANGED', deviceUid: 'sensor-a', measurementState: 'RUNNING', updatedAt: '2026-09-14T10:00:00Z'};
    expect(parseFermentationGatewayMessage(JSON.stringify({...runtime, measurementState: 'STARTED'}))).toBeUndefined();
    expect(parseFermentationGatewayMessage(JSON.stringify({...runtime, deviceUid: ''}))).toBeUndefined();
    expect(parseFermentationGatewayMessage(JSON.stringify({...runtime, updatedAt: ''}))).toBeUndefined();
  });

  it('forwards valid data changes and keeps unknown events non-fatal', () => {
    const onMessage = jest.fn();
    const controller = new FermentationGatewayWebSocketController(onMessage, jest.fn(), 'ws://host/api/fermentation/ui');
    controller.connect();
    expect(() => MockWebSocket.instances[0].onmessage?.({data: '{"type":"UNKNOWN"}'})).not.toThrow();
    MockWebSocket.instances[0].onmessage?.({data: '{"type":"FERMENTATION_DATA_CHANGED","beerId":"brew-a","change":"STATE"}'});
    expect(onMessage).toHaveBeenCalledWith({type: 'FERMENTATION_DATA_CHANGED', beerId: 'brew-a', change: 'STATE'});
    controller.disconnect();
  });

  it('keeps increasing backoff through quick open/snapshot/close cycles and resets only after a stable subscription', () => {
    const states: boolean[] = [];
    const controller = new FermentationGatewayWebSocketController(jest.fn(), connected => states.push(connected), 'ws://host/api/fermentation/ui');
    const snapshot = {data: JSON.stringify({type: 'FERMENTATION_GATEWAY_SNAPSHOT', sensors: []})};
    controller.connect();
    expect(MockWebSocket.instances).toHaveLength(1);
    const first = MockWebSocket.instances[0];
    first.onopen?.();
    first.onmessage?.(snapshot);
    first.onclose?.();
    jest.advanceTimersByTime(1999);
    expect(MockWebSocket.instances).toHaveLength(1);
    jest.advanceTimersByTime(1);
    const second = MockWebSocket.instances[1];
    second.onopen?.();
    second.onmessage?.(snapshot);
    second.onclose?.();
    jest.advanceTimersByTime(4999);
    expect(MockWebSocket.instances).toHaveLength(2);
    jest.advanceTimersByTime(1);
    const third = MockWebSocket.instances[2];
    third.onopen?.();
    third.onmessage?.(snapshot);
    jest.advanceTimersByTime(30_000);
    third.onclose?.();
    jest.advanceTimersByTime(2000);
    expect(MockWebSocket.instances).toHaveLength(4);
    expect(states).toContain(true);
    controller.disconnect();
    jest.advanceTimersByTime(30_000);
    expect(MockWebSocket.instances).toHaveLength(4);
  });

  it('closes a socket that opens without a subscription snapshot and clears timers on cleanup', () => {
    const controller = new FermentationGatewayWebSocketController(jest.fn(), jest.fn(), 'ws://host/api/fermentation/ui');
    controller.connect();
    const socket = MockWebSocket.instances[0];
    socket.onopen?.();
    jest.advanceTimersByTime(9999);
    expect(socket.close).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(socket.close).toHaveBeenCalledWith(4000, 'Initial snapshot timeout');
    controller.disconnect();
    jest.advanceTimersByTime(30_000);
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('ignores a queued event from an obsolete socket after reconnect', () => {
    const onMessage = jest.fn();
    const controller = new FermentationGatewayWebSocketController(onMessage, jest.fn(), 'ws://host/api/fermentation/ui');
    controller.connect();
    const old = MockWebSocket.instances[0];
    old.onclose?.();
    jest.advanceTimersByTime(2000);
    const data = JSON.stringify({type: 'FERMENTATION_GATEWAY_SNAPSHOT', sensors: []});
    old.onmessage?.({data});
    expect(onMessage).not.toHaveBeenCalled();
    MockWebSocket.instances[1].onmessage?.({data});
    expect(onMessage).toHaveBeenCalledTimes(1);
    controller.disconnect();
  });
});
