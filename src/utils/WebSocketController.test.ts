import { io } from 'socket.io-client';
import { WebSocketController } from './WebSocketController';

jest.mock('socket.io-client', () => ({
  io: jest.fn(),
}));

type SocketListener = (data?: any) => void;

describe('WebSocketController', () => {
  let controllers: WebSocketController[] = [];
  const createController = (url: string) => {
    const controller = new WebSocketController(url);
    controllers.push(controller);
    return controller;
  };
  afterEach(() => {controllers.forEach(controller => controller.disconnect()); controllers = [];});
  const listeners: Record<string, SocketListener> = {};
  const socket = {
    id: undefined as string | undefined,
    on: jest.fn((event: string, listener: SocketListener) => {
      listeners[event] = listener;
    }),
    disconnect: jest.fn(),
    connect: jest.fn(),
    removeAllListeners: jest.fn(),
    io: {on: jest.fn(), off: jest.fn(), reconnection: jest.fn()},
  };

  it('requests read synchronization after an OS-clock gap and cleans up its local monitor', () => {
    jest.useFakeTimers();
    const controller = createController('/api/controller');
    const messages = jest.fn();
    controller.onMessage(messages);
    controller.connect();
    jest.setSystemTime(Date.now() + 60_000);
    jest.advanceTimersByTime(2000);
    expect(messages).toHaveBeenCalledWith({event: 'resume'});
    controller.disconnect();
    expect(jest.getTimerCount()).toBe(0);
    jest.useRealTimers();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    Object.keys(listeners).forEach((event) => delete listeners[event]);
    socket.on.mockImplementation((event: string, listener: SocketListener) => {listeners[event] = listener;});
    (io as jest.Mock).mockReturnValue(socket);
    socket.id = undefined;
  });

  it('uses the current origin and default namespace for a relative REST prefix', () => {
    const controller = createController('/api/controller');

    controller.connect();

    expect(io).toHaveBeenCalledWith(expect.objectContaining({path: '/socket.io', reconnectionDelayMax: 30000}));
  });

  it('keeps an explicit absolute socket server URL while using the standard transport path', () => {
    const controller = createController('ws://controller');

    controller.connect();

    expect(io).toHaveBeenCalledWith('ws://controller', expect.objectContaining({path: '/socket.io'}));
  });

  it('registers overheat and brew-session-running on the existing socket connection', () => {
    const controller = createController('ws://controller');

    controller.connect();
    controller.connect();

    expect(io).toHaveBeenCalledTimes(1);
    expect(socket.on).toHaveBeenCalledWith('overheat', expect.any(Function));
    expect(socket.on).toHaveBeenCalledWith('brew-session-running', expect.any(Function));
    expect(socket.on).toHaveBeenCalledWith('heating-running-changed', expect.any(Function));
    expect(socket.on).toHaveBeenCalledWith('agitator-state-changed', expect.any(Function));
    expect(socket.on).toHaveBeenCalledWith('alarm-state-changed', expect.any(Function));
    expect(socket.on).toHaveBeenCalledWith('warning-state-changed', expect.any(Function));
    expect(socket.on).toHaveBeenCalledWith('temperature-sensor-state-changed', expect.any(Function));
    expect(socket.on).toHaveBeenCalledWith('agitator-defaults-changed', expect.any(Function));
    expect(socket.on).toHaveBeenCalledWith('brew-recovery-state-changed', expect.any(Function));
  });

  it('forwards recovery true and false snapshots on the same connection', () => {
    const handler = jest.fn();
    const controller = createController('/api/controller');
    controller.onMessage(handler);
    controller.connect();
    const active = {available: true, recovery: {version: 1}};
    listeners['brew-recovery-state-changed'](active);
    listeners['brew-recovery-state-changed']({available: false, recovery: null});
    expect(handler).toHaveBeenNthCalledWith(1, {event: 'brew-recovery-state-changed', data: active});
    expect(handler).toHaveBeenNthCalledWith(2, {event: 'brew-recovery-state-changed', data: {available: false, recovery: null}});
    expect(io).toHaveBeenCalledTimes(1);
  });

  it('forwards brew-session-running with its payload to the message handler', () => {
    const handler = jest.fn();
    const controller = createController('ws://controller');
    controller.onMessage(handler);
    controller.connect();

    listeners['brew-session-running']({session: 'active'});

    expect(handler).toHaveBeenCalledWith({event: 'brew-session-running', data: {session: 'active'}});
  });

  it('forwards brew-session-running when the server sends no payload', () => {
    const handler = jest.fn();
    const controller = createController('ws://controller');
    controller.onMessage(handler);
    controller.connect();

    listeners['brew-session-running']();

    expect(handler).toHaveBeenCalledWith({event: 'brew-session-running', data: undefined});
  });

  it('forwards complete warning snapshots on the shared connection', () => {
    const handler = jest.fn();
    const controller = createController('ws://controller');
    controller.onMessage(handler);
    controller.connect();
    const snapshot = {warnings: [{type: 'TEMPERATURE_SENSOR', active: true, details: {health: 'MISSING'}}]};

    listeners['warning-state-changed'](snapshot);

    expect(handler).toHaveBeenCalledWith({event: 'warning-state-changed', data: snapshot});
  });

  it('forwards complete temperature snapshots on the shared connection', () => {
    const handler = jest.fn();
    const controller = createController('ws://controller');
    controller.onMessage(handler);
    controller.connect();
    const snapshot = {current: null, health: 'MISSING', sensorId: '28-1'};

    listeners['temperature-sensor-state-changed'](snapshot);

    expect(handler).toHaveBeenCalledWith({event: 'temperature-sensor-state-changed', data: snapshot});
  });


  it('forwards complete agitator defaults snapshots on the shared connection', () => {
    const handler = jest.fn();
    const controller = createController('/api/controller');
    controller.onMessage(handler);
    controller.connect();
    const snapshot = {speed: 75, intervalOnMinutes: 5, intervalOffMinutes: 2};

    listeners['agitator-defaults-changed'](snapshot);

    expect(handler).toHaveBeenCalledWith({event: 'agitator-defaults-changed', data: snapshot});
    expect(io).toHaveBeenCalledTimes(1);
  });

  it('forwards connect and disconnect with the current technical socket id', () => {
    const handler = jest.fn();
    const controller = createController('ws://controller');
    controller.onMessage(handler);
    controller.connect();
    socket.id = 'abc123';
    listeners.connect();
    listeners.disconnect();

    expect(handler).toHaveBeenNthCalledWith(1, {event: 'connection-status', data: {connected: true, socketId: 'abc123'}});
    expect(handler).toHaveBeenNthCalledWith(2, {event: 'connection-status', data: {connected: false, socketId: undefined}});
  });

  it('uses only the new socket id after a reconnect', () => {
    const handler = jest.fn();
    const controller = createController('ws://controller');
    controller.onMessage(handler);
    controller.connect();
    socket.id = 'abc123';
    listeners.connect();
    listeners.disconnect();
    socket.id = 'xyz789';
    listeners.connect();

    expect(handler).toHaveBeenLastCalledWith({event: 'connection-status', data: {connected: true, socketId: 'xyz789'}});
  });
  it('reports connect_error and cleans up listeners and stale callbacks', () => {
    const handler = jest.fn();
    const controller = createController('/api/controller');
    controller.onMessage(handler);
    controller.connect();
    listeners.connect_error();
    expect(handler).toHaveBeenLastCalledWith({event: 'connection-error'});
    const oldSnapshot = listeners['brewing-status-changed'];
    controller.disconnect();
    handler.mockClear();
    oldSnapshot({revision: 1});
    expect(handler).not.toHaveBeenCalled();
    expect(socket.removeAllListeners).toHaveBeenCalledTimes(1);
    expect(socket.io.off).toHaveBeenCalledWith('reconnect_attempt', expect.any(Function));
  });

  it('pauses retry after an access denial and reports the rejecting boundary once', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const handler = jest.fn();
    const controller = createController('/api/controller');
    controller.onMessage(handler);
    controller.connect();
    const denied = {description: 403, context: {status: 403, getResponseHeader: () => 'request-boundary'}};
    listeners.connect_error(denied);
    listeners.connect_error(denied);
    expect(socket.io.reconnection).toHaveBeenCalledTimes(1);
    expect(socket.io.reconnection).toHaveBeenCalledWith(false);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({event: 'connection-error', data: {status: 403}});
    expect(warn).toHaveBeenCalledWith('[controller-communication]', {event: 'socket-access-denied', status: 403, boundary: 'request-boundary'});
    window.dispatchEvent(new Event('online'));
    expect(socket.io.reconnection).toHaveBeenLastCalledWith(true);
    expect(socket.connect).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it.each([401, 403])('retries HTTP %s with backoff and recovers in the same open tab', status => {
    jest.useFakeTimers();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const handler = jest.fn();
    const controller = createController('/api/controller');
    controller.onMessage(handler);
    controller.connect();
    const denied = {description: status};
    listeners.connect_error(denied);
    jest.advanceTimersByTime(19_999);
    expect(socket.connect).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(socket.connect).toHaveBeenCalledTimes(1);
    listeners.connect_error(denied);
    jest.advanceTimersByTime(39_999);
    expect(socket.connect).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(socket.connect).toHaveBeenCalledTimes(2);
    listeners.connect();
    jest.advanceTimersByTime(120_000);
    expect(socket.connect).toHaveBeenCalledTimes(2);
    expect(io).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenLastCalledWith({
      event: 'connection-status', data: {connected: true, socketId: undefined},
    });
    controller.disconnect();
    expect(jest.getTimerCount()).toBe(0);
    warn.mockRestore();
    jest.useRealTimers();
  });

  it('keeps transport retry after ordinary connection errors and emits one lifecycle signal', () => {
    const handler = jest.fn();
    const controller = createController('/api/controller');
    controller.onMessage(handler);
    controller.connect();
    listeners.connect_error({description: 502});
    listeners.connect_error({description: 502});
    expect(handler).toHaveBeenCalledTimes(1);
    expect(socket.io.reconnection).not.toHaveBeenCalled();
  });

  it('handles browser offline/online without creating a second connection', () => {
    const controller = createController('/api/controller');
    controller.connect();
    window.dispatchEvent(new Event('offline'));
    window.dispatchEvent(new Event('online'));
    expect(socket.disconnect).toHaveBeenCalledTimes(1);
    expect(socket.connect).toHaveBeenCalledTimes(1);
    expect(io).toHaveBeenCalledTimes(1);
    controller.disconnect();
    window.dispatchEvent(new Event('online'));
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

});
