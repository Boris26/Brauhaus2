import {api} from './BaseRepository';
import {FermentationRepository} from './FermentationRepository';

jest.mock('./BaseRepository', () => {
  const get = jest.fn(); const post = jest.fn(); const put = jest.fn(); const patch = jest.fn(); const remove = jest.fn();
  return {api: {get, post, put, patch, delete: remove}, BaseRepository: class {
    protected static async get<T>(url: string): Promise<T> { return (await get(url)).data; }
    protected static async post<T>(url: string, body: unknown): Promise<T> { return (await post(url, body)).data; }
    protected static async put<T>(url: string, body: unknown): Promise<T> { return (await put(url, body)).data; }
    protected static async patch<T>(url: string, body: unknown): Promise<T> { return (await patch(url, body)).data; }
    protected static async delete(url: string): Promise<void> { await remove(url); }
  }};
});
const mocked = api as unknown as {get: jest.Mock; post: jest.Mock; put: jest.Mock; patch: jest.Mock; delete: jest.Mock};

describe('FermentationRepository BeerDataStore routes', () => {
  beforeEach(() => { mocked.get.mockReset(); mocked.post.mockReset(); mocked.put.mockReset(); mocked.patch.mockReset(); mocked.delete.mockReset(); });
  it('combines actual action and measurement APIs instead of an aggregate endpoint', async () => {
    mocked.get.mockResolvedValue({data: []});
    await FermentationRepository.getDetails('brew/a');
    expect(mocked.get).toHaveBeenCalledWith('fermentation/beers/brew%2Fa/recipe-actions');
    expect(mocked.get).toHaveBeenCalledWith('fermentation/beers/brew%2Fa/measurements');
    expect(mocked.get).not.toHaveBeenCalledWith(expect.stringContaining('sensor-measurements'));
    expect(mocked.get).toHaveBeenCalledTimes(3);
    expect(mocked.get).not.toHaveBeenCalledWith(expect.stringContaining('finishedbeers'));
  });
  it('maps nullable API trigger fields without renaming actionId', async () => {
    mocked.get
      .mockResolvedValueOnce({data: [{actionId: 'action', sourceType: 'HOP', status: 'PENDING', triggerType: 'MANUAL', triggerValue: null, triggerUnit: null}]})
      .mockResolvedValue({data: []});
    const details = await FermentationRepository.getDetails('brew');
    expect(details.actions[0]).toMatchObject({actionId: 'action', status: 'PENDING', triggerValue: null, triggerUnit: null});
    expect(details.actions[0]).not.toHaveProperty('id');
  });
  it('maps the legacy temperatureC response alias into the unified model', async () => {
    mocked.get
      .mockResolvedValueOnce({data: []})
      .mockResolvedValueOnce({data: [{id: 'm', finishedBeerId: 'brew', measuredAt: '2026-09-05T12:00:00Z', temperatureC: 18.2, ambientTemperatureC: 16.8, source: 'SENSOR'}]})
      .mockResolvedValue({data: []});
    const details = await FermentationRepository.getDetails('brew');
    expect(details.measurements[0]).toMatchObject({beerTemperatureC: 18.2, ambientTemperatureC: 16.8, source: 'SENSOR'});
  });
  it('loads measurements after the complete persistence cursor for reconnect recovery', async () => {
    mocked.get.mockResolvedValue({data: [{id: 'm2', finishedBeerId: 'brew/a', measuredAt: '2026-09-05T12:01:00Z', temperatureC: 18.3, source: 'SENSOR'}]});
    const measurements = await FermentationRepository.getMeasurementsAfter('brew/a', {id: '9007199254740993', createdAt: '2026-09-05T12:00:00.123456Z'});
    expect(mocked.get).toHaveBeenCalledWith('fermentation/beers/brew%2Fa/measurements?afterTimestamp=2026-09-05T12%3A00%3A00.123456Z&afterId=9007199254740993');
    expect(measurements[0].beerTemperatureC).toBe(18.3);
  });
  it('maps the backend assignment DTO to the UI active assignment', async () => {
    mocked.get.mockResolvedValue({data: [{deviceUid: 'sensor-1', name: 'Keller', assignment: {beerId: 'brew', assignmentType: 'manual', assignedAt: '2026-09-13T15:20:00Z'}}]});
    const devices = await FermentationRepository.getDevices();
    expect(devices).toEqual([{deviceUid: 'sensor-1', deviceName: 'Keller', displayName: undefined, firmwareVersion: undefined, capabilities: undefined, status: undefined, lastSeenAt: undefined, activeAssignment: {beerId: 'brew', assignmentType: 'manual', assignedAt: '2026-09-13T15:20:00Z'}}]);
  });
  it('maps supported capabilities from the registered device', async () => {
    mocked.get.mockResolvedValue({data: [{deviceUid: 'sensor', capabilities: ['beer_temperature', 'temperature_request']}, {deviceUid: 'legacy'}]});
    expect((await FermentationRepository.getDevices()).map(device => device.capabilities)).toEqual([['beer_temperature', 'temperature_request'], undefined]);
  });
  it('requests a temperature and maps the canonical BeerDataStore measurement', async () => {
    mocked.post.mockResolvedValue({data: {requestId: 'req', supported: true, status: 'COMPLETED', measurement: {
      id: 123, beerId: 'brew/a', measuredAt: '2026-09-05T12:00:00Z', source: 'SENSOR', sensorId: 7,
      beerTemperatureC: 18.4, ambientTemperatureC: 17.1, plato: null, note: null,
    }}});
    const result = await FermentationRepository.requestTemperature('brew/a');
    expect(mocked.post).toHaveBeenCalledWith('fermentation/beers/brew%2Fa/temperature-request', undefined);
    expect(mocked.post).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({id: '123', finishedBeerId: 'brew/a', source: 'SENSOR', sensorId: '7', beerTemperatureC: 18.4, ambientTemperatureC: 17.1});
  });
  it.each([null, {}, {id: 5, beerId: 'other', measuredAt: '2026-09-05T12:00:00Z', source: 'SENSOR'}])('rejects unusable successful temperature responses', async measurement => {
    mocked.post.mockResolvedValue({data: {requestId: 'req', supported: true, status: 'COMPLETED', measurement}});
    await expect(FermentationRepository.requestTemperature('brew/a')).rejects.toThrow('Ungültige Antwort');
  });
  it('maps each device firmware version, including null and absent values', async () => {
    mocked.get.mockResolvedValue({data: [
      {deviceUid: 'one', firmwareVersion: '1.2.3'},
      {deviceUid: 'two', firmwareVersion: '2.0.0'},
      {deviceUid: 'three', firmwareVersion: null},
      {deviceUid: 'four'},
    ]});
    const devices = await FermentationRepository.getDevices();
    expect(mocked.get).toHaveBeenCalledTimes(1);
    expect(mocked.get).toHaveBeenCalledWith('fermentation/devices');
    expect(devices.map(device => [device.deviceUid, device.firmwareVersion])).toEqual([
      ['one', '1.2.3'], ['two', '2.0.0'], ['three', null], ['four', undefined],
    ]);
  });
  it('maps a null backend assignment to a free UI device', async () => {
    mocked.get.mockResolvedValue({data: [{deviceUid: 'sensor-free', deviceName: 'Frei', assignment: null}]});
    const devices = await FermentationRepository.getDevices();
    expect(devices[0].activeAssignment).toBeNull();
  });
  it('patches and maps a device display name without using registration', async () => {
    mocked.patch.mockResolvedValue({data: {deviceUid: 'sensor/a', deviceName: 'FERM-1', displayName: 'Garage', assignment: null}});
    const device = await FermentationRepository.updateDeviceDisplayName('sensor/a', 'Garage');
    expect(mocked.patch).toHaveBeenCalledWith('fermentation/devices/sensor%2Fa', {displayName: 'Garage'});
    expect(mocked.post).not.toHaveBeenCalled();
    expect(device).toMatchObject({deviceUid: 'sensor/a', deviceName: 'FERM-1', displayName: 'Garage'});
  });
  it('uses finished beer and action identity for complete and skip', async () => {
    const skipped = {actionId: 'action/b', sourceType: 'DRY_HOP', status: 'SKIPPED', skippedAt: '2026-09-11T10:22:00Z'};
    mocked.post.mockResolvedValueOnce({data: {}}).mockResolvedValueOnce({data: skipped});
    await FermentationRepository.completeAction('brew/a', 'action/b');
    expect(await FermentationRepository.skipAction('brew/a', 'action/b')).toMatchObject(skipped);
    expect(mocked.get).not.toHaveBeenCalled();
    expect(mocked.post).toHaveBeenNthCalledWith(1, 'fermentation/beers/brew%2Fa/recipe-actions/action%2Fb/complete', {});
    expect(mocked.post).toHaveBeenNthCalledWith(2, 'fermentation/beers/brew%2Fa/recipe-actions/action%2Fb/skip', {});
  });
  it('reads only the runtime actions after an acknowledgement-only skip response', async () => {
    const skipped = {actionId: 'action/b', sourceType: 'DRY_HOP', status: 'SKIPPED'};
    mocked.post.mockResolvedValue({data: {}});
    mocked.get.mockResolvedValue({data: [skipped]});
    expect(await FermentationRepository.skipAction('brew/a', 'action/b')).toMatchObject(skipped);
    expect(mocked.get).toHaveBeenCalledTimes(1);
    expect(mocked.get).toHaveBeenCalledWith('fermentation/beers/brew%2Fa/recipe-actions');
  });
  it('posts measurements below the finished beer resource', async () => {
    const value = {finishedBeerId: 'brew/a', measuredAt: '2026-09-05T12:00:00Z', beerTemperatureC: 18.4, ambientTemperatureC: 17.1, plato: 5};
    mocked.post.mockResolvedValue({data: {...value, id: 'm'}});
    await FermentationRepository.createMeasurement(value);
    expect(mocked.post).toHaveBeenCalledWith('fermentation/beers/brew%2Fa/measurements', {measuredAt: value.measuredAt, plato: 5, beerTemperatureC: 18.4, ambientTemperatureC: 17.1});
  });
  it('loads bubble activity by finished beer with ISO time filters', async () => {
    mocked.get.mockResolvedValue({data: [
      {deviceId: 'sensor', sequence: 1, bubbleCount: 8, windowSeconds: 60, averagePressureDeltaPa: 1.42, windowEndedAt: '2026-09-11T10:00:00Z'},
      {deviceId: 'sensor', sequence: 2, bubbleCount: 0, windowSeconds: 60, averagePressureDeltaPa: 0, windowEndedAt: '2026-09-11T10:01:00Z'},
      {deviceId: 'sensor', sequence: 3, bubbleCount: 1, windowSeconds: 60, averagePressureDeltaPa: -0.2, windowEndedAt: '2026-09-11T10:02:00Z'},
      {deviceId: 'sensor', sequence: 4, bubbleCount: 1, windowSeconds: 60, averagePressureDeltaPa: null, windowEndedAt: '2026-09-11T10:03:00Z'},
      {deviceId: 'legacy', sequence: 5, bubbleCount: 1, windowSeconds: 60, windowEndedAt: '2026-09-11T10:04:00Z'},
    ]});
    const result = await FermentationRepository.getBubbleActivity('brew/a', '2026-09-10T10:00:00.000Z', '2026-09-11T10:00:00.000Z');
    expect(mocked.get).toHaveBeenCalledWith('fermentation/beers/brew%2Fa/bubble-activity?from=2026-09-10T10%3A00%3A00.000Z&to=2026-09-11T10%3A00%3A00.000Z');
    expect(result.map(value => value.averagePressureDeltaPa)).toEqual([1.42, 0, -0.2, null, undefined]);
    expect(result[4]).not.toHaveProperty('averagePressureDeltaPa');
  });
  it('loads all bubble activity without unnecessary filters', async () => {
    mocked.get.mockResolvedValue({data: []});
    await FermentationRepository.getBubbleActivity('brew');
    expect(mocked.get).toHaveBeenCalledWith('fermentation/beers/brew/bubble-activity');
  });
  it('uses the current assignment and unassignment contracts with an encoded device uid', async () => {
    mocked.post.mockResolvedValue({data: {deviceUid: 'sensor/a', deviceName: 'Keller', assignment: {beerId: 'brew-1', assignmentType: 'manual'}}});
    mocked.delete.mockResolvedValue({data: undefined});
    const assigned = await FermentationRepository.assignDevice('sensor/a', 'brew-1');
    await FermentationRepository.unassignDevice('sensor/a');
    expect(mocked.post).toHaveBeenCalledWith('fermentation/devices/sensor%2Fa/assignment', {beerId: 'brew-1'});
    expect(mocked.put).not.toHaveBeenCalled();
    expect(mocked.delete).toHaveBeenCalledWith('fermentation/devices/sensor%2Fa/assignment');
    expect(assigned.activeAssignment).toEqual({beerId: 'brew-1', assignmentType: 'manual'});
  });
  it('uses the finished-beer fermentation guidance read contracts with encoded ids', async () => {
    const primary = {state: 'FERMENTATION', targetTemperature: null, plannedDurationDays: 14, note: null};
    mocked.get
      .mockResolvedValueOnce({data: {phases: null}})
      .mockResolvedValueOnce({data: [primary]})
      .mockResolvedValueOnce({data: []})
      .mockResolvedValueOnce({data: []});

    await expect(FermentationRepository.getRecipeGuidance('brew/a')).resolves.toEqual({phases: null});
    await expect(FermentationRepository.getPlan('brew/a')).resolves.toEqual([primary]);
    await FermentationRepository.getPhaseHistory('brew/a');
    await FermentationRepository.getJournal('brew/a');

    expect(mocked.get.mock.calls.map(call => call[0])).toEqual([
      'finishedbeer/brew%2Fa/fermentation-recipe',
      'finishedbeer/brew%2Fa/fermentation-plan',
      'finishedbeer/brew%2Fa/fermentation-phases',
      'finishedbeer/brew%2Fa/fermentation-journal',
    ]);
  });
  it('replaces the complete fermentation plan and adopts the canonical response', async () => {
    const primary = {state: 'FERMENTATION' as const, targetTemperature: null, plannedDurationDays: 14, note: null};
    const rest = {state: 'DIACETYL_REST' as const, targetTemperature: 18, plannedDurationDays: null, note: null};
    const requested = [primary, rest];
    const canonical = [primary, {...rest, plannedDurationDays: 3}];
    mocked.put.mockResolvedValue({data: canonical});

    await expect(FermentationRepository.replacePlan('brew/a', requested)).resolves.toEqual(canonical);

    expect(mocked.put).toHaveBeenCalledWith('finishedbeer/brew%2Fa/fermentation-plan', requested);
  });
  it('writes temperature changes and nullable notes to the selected historical run', async () => {
    mocked.post.mockResolvedValue({data: {changedAt: '2026-12-11T10:00:00Z', targetTemperature: 19}});
    mocked.patch.mockResolvedValue({data: {note: null}});

    await FermentationRepository.addTemperatureChange('brew/a', 42, 19);
    await FermentationRepository.updatePhaseNote('brew/a', 42, null);

    expect(mocked.post).toHaveBeenCalledWith('finishedbeer/brew%2Fa/fermentation-phases/42/temperature-changes', {targetTemperature: 19});
    expect(mocked.patch).toHaveBeenCalledWith('finishedbeer/brew%2Fa/fermentation-phases/42/note', {note: null});
  });
  it('uses the journal CRUD contracts without changing null phase assignments', async () => {
    const payload = {observedAt: '2026-12-11T18:30:00+01:00', note: 'Bier wird klarer.', phaseHistoryId: null};
    const canonical = {id: 7, finishedBeerId: 'brew/a', ...payload, createdAt: '2026-12-11T17:30:00Z', updatedAt: '2026-12-11T17:30:00Z'};
    mocked.post.mockResolvedValue({data: canonical});
    mocked.put.mockResolvedValue({data: canonical});
    mocked.delete.mockResolvedValue({data: undefined});

    await FermentationRepository.createJournalEntry('brew/a', payload);
    await FermentationRepository.updateJournalEntry('brew/a', 7, payload);
    await FermentationRepository.deleteJournalEntry('brew/a', 7);

    expect(mocked.post).toHaveBeenCalledWith('finishedbeer/brew%2Fa/fermentation-journal', payload);
    expect(mocked.put).toHaveBeenCalledWith('finishedbeer/brew%2Fa/fermentation-journal/7', payload);
    expect(mocked.delete).toHaveBeenCalledWith('finishedbeer/brew%2Fa/fermentation-journal/7');
  });
  it('rejects malformed guidance responses instead of presenting them as empty domain data', async () => {
    mocked.get
      .mockResolvedValueOnce({data: {phases: [{state: 'DIACETYL_REST', targetTemperature: '18', plannedDurationDays: 3}]}})
      .mockResolvedValueOnce({data: [{state: 'DIACETYL_REST', targetTemperature: 18}, {state: 'DIACETYL_REST', targetTemperature: 19}]})
      .mockResolvedValueOnce({data: [{id: 1, state: 'FERMENTATION'}]})
      .mockResolvedValueOnce({data: [{id: 1, note: 'ohne Zeit'}]});

    await expect(FermentationRepository.getRecipeGuidance('brew')).rejects.toThrow('Ungültige Antwort');
    await expect(FermentationRepository.getPlan('brew')).rejects.toThrow('Ungültige Antwort');
    await expect(FermentationRepository.getPhaseHistory('brew')).rejects.toThrow('Ungültige Antwort');
    await expect(FermentationRepository.getJournal('brew')).rejects.toThrow('Ungültige Antwort');
  });
});
