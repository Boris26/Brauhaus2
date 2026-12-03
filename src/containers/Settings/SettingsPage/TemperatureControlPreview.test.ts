import {temperaturePreview} from './TemperatureControlPreview';

it('updates the displayed boundaries and distinguishes heat-up from holding', () => {
    const holding = temperaturePreview(65, 1, 0.5, true);
    expect([holding.on, holding.off]).toEqual([63.5, 64.5]);
    expect(holding.points.map(point => point.heater)).toEqual([1, 0, 0, 1, 0]);
    const heatUp = temperaturePreview(70, 0.5, 1, false);
    expect([heatUp.on, heatUp.off]).toEqual([68.5, 69]);
    expect(heatUp.points.map(point => point.heater)).toEqual([1, 0, 0, 0, 0]);
});
