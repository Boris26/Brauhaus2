import {actionAmountLabel, actionDueLabel, actionTriggerLabel, actionTypeLabel, approximateAlcohol, assignedDeviceForBeer, attenuation, bubbleRate, canCompleteAction, contactStatus, contactTimeLabel, freeFermentationDevices, isDeviceOnline, isFermentationDeviceOnline, latestFermentationReadings, missingPlatoDays, temperatureDelta} from './fermentation';
import {TriggerType, TriggerUnit} from '../model/FermentationRecipeAction';

describe('fermentation domain helpers', () => {
  it('uses server bubble rate and otherwise derives bubbles per minute centrally', () => {
    expect(bubbleRate({id: '1', deviceId: 'd', measuredAt: '', bubbleRatePerMinute: 4})).toBe(4);
    expect(bubbleRate({id: '1', deviceId: 'd', measuredAt: '', bubbleCount: 17, windowSeconds: 300})).toBeCloseTo(3.4);
  });
  it('derives temperature delta only where needed', () => expect(temperatureDelta({id: '1', deviceId: 'd', measuredAt: '', beerTemperature: 18.3, ambientTemperature: 17.6})).toBeCloseTo(.7));
  it('uses only the backend due projection', () => {
    const action: any = {status: 'PENDING'};
    expect(actionDueLabel(action)).toMatchObject({label: 'Trigger offen', severity: 'future'});
    expect(actionDueLabel({...action, due: true})).toMatchObject({label: 'Fällig', severity: 'due'});
  });
  it.each([
    [TriggerUnit.MINUTES, '4 Minuten nach Gärbeginn'],
    [TriggerUnit.HOURS, '4 Stunden nach Gärbeginn'],
    [TriggerUnit.DAYS, '4 Tage nach Gärbeginn'],
  ])('labels TIME_OFFSET in %s', (triggerUnit, label) => {
    expect(actionTriggerLabel({triggerType: TriggerType.TIME_OFFSET, triggerValue: 4, triggerUnit} as any)).toBe(label);
  });
  it('allows only backend-due or manual pending actions to complete', () => {
    expect(canCompleteAction({status: 'PENDING', due: true} as any)).toBe(true);
    expect(canCompleteAction({status: 'PENDING', due: false, triggerType: TriggerType.MANUAL} as any)).toBe(true);
    expect(canCompleteAction({status: 'PENDING', due: false} as any)).toBe(false);
    expect(canCompleteAction({status: 'SKIPPED', due: true, triggerType: TriggerType.MANUAL} as any)).toBe(false);
  });
  it('keeps triggers separate from contact time and uses server contact timestamps', () => {
    const action: any = {status: 'COMPLETED', triggerType: TriggerType.PLATO_THRESHOLD, triggerValue: 5, contactTime: 3, contactTimeUnit: 'DAYS', contactEndsAt: '2026-09-07T00:00:00Z'};
    expect(actionTriggerLabel(action)).toBe('bei ≤ 5 °P');
    expect(contactTimeLabel(action)).toBe('3 Tage');
    expect(contactStatus(action, Date.parse('2026-09-06'))).toBe('running');
    expect(contactStatus(action, Date.parse('2026-09-08'))).toBe('ended');
    expect(actionTriggerLabel({} as any)).toBe('Kein Zugabe-Trigger definiert');
  });
  it('presents action types, amounts and durations without exposing wire labels', () => {
    expect(actionTypeLabel('dry_hop')).toBe('Hopfen');
    expect(actionTypeLabel('ADDITIONAL_INGREDIENT')).toBe('Zutat');
    expect(actionAmountLabel(50, 'GRAMS')).toBe('50 g');
    expect(actionAmountLabel(3011.55, 'GRAMS')).toBe('3.012 g');
    expect(actionAmountLabel(1, 'PIECES')).toBe('1 Stück');
    expect(actionAmountLabel(12.345, 'ML')).toBe('12,345 ml');
    expect(actionAmountLabel(12.345, 'g/l')).toBe('12,345 g/l');
    expect(contactTimeLabel({contactTime: 48, contactTimeUnit: 'HOURS'} as any)).toBe('2 Tage');
  });
  it('handles missing Plato, online state and approximate metrics', () => {
    expect(missingPlatoDays([{id: '1', finishedBeerId: 'b', measuredAt: '2026-09-01T00:00:00Z', plato: 4, source: 'MANUAL'}], Date.parse('2026-09-04T00:00:00Z'))).toBe(3);
    expect(isDeviceOnline('2026-09-04T11:50:00Z', Date.parse('2026-09-04T12:00:00Z'))).toBe(true);
    expect(attenuation(13.2, 3)).toBeCloseTo(77.27);
    expect(approximateAlcohol(13.2, 3)).toBeCloseTo(5.406);
  });
  it('keeps BeerDataStore assignment truth separate from gateway online state', () => {
    const devices = [
      {deviceUid: 'mine', deviceName: 'Keller', activeAssignment: {beerId: 'brew-a'}},
      {deviceUid: 'other', deviceName: 'Garage', activeAssignment: {beerId: 'brew-b'}},
      {deviceUid: 'free', deviceName: 'Frei', activeAssignment: null},
    ];
    expect(assignedDeviceForBeer(devices, 'brew-a')?.deviceUid).toBe('mine');
    expect(freeFermentationDevices(devices).map(device => device.deviceUid)).toEqual(['free']);
    expect(freeFermentationDevices(devices)).not.toContain(devices[0]);
    expect(isFermentationDeviceOnline(devices[0], {deviceUid: 'mine', beerId: 'wrong-beer', status: 'DISCONNECTED', updatedAt: ''})).toBe(false);
    expect(assignedDeviceForBeer(devices, 'wrong-beer')).toBeUndefined();
  });
  it('selects each newest valid value from the backend-unified measurement history regardless of source', () => {
    const readings = latestFermentationReadings([
      {id: 'm1', finishedBeerId: 'b', measuredAt: '2026-09-03T10:00:00Z', beerTemperatureC: 18.1, plato: 4.2, source: 'MANUAL'},
      {id: 's1', finishedBeerId: 'b', measuredAt: '2026-09-04T10:00:00Z', beerTemperatureC: 18.6, ambientTemperatureC: 16.4, source: 'SENSOR'},
      {id: 'm2', finishedBeerId: 'b', measuredAt: '2026-09-05T11:00:00Z', beerTemperatureC: null, ambientTemperatureC: 16.1, plato: null, source: 'MANUAL'},
      {id: 'invalid', finishedBeerId: 'b', measuredAt: 'invalid', beerTemperatureC: 99, plato: 99, source: 'SENSOR'},
    ]);

    expect(readings).toEqual({beerTemperature: 18.6, ambientTemperature: 16.1, plato: 4.2});
    expect(latestFermentationReadings()).toEqual({beerTemperature: undefined, ambientTemperature: undefined, plato: undefined});
  });
});
