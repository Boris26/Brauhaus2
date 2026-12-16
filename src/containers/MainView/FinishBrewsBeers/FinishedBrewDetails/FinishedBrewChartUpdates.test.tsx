import React from 'react';
import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {FinishedBrewDetailsView} from './FinishedBrewDetails';
import {eBrewState} from '../../../../enums/eBrewState';

jest.mock('../FermentationMeasurements/FermentationMeasurementsChart/FermentationMeasurementsChart', () => {
  const React = require('react');
  return {__esModule: true, default: React.memo(jest.fn(({timeWindow, onRangeChange}: any) => <div data-testid="temperature" data-window={JSON.stringify(timeWindow)}><button onClick={() => onRangeChange('all')}>Temperatur alles</button></div>))};
});
jest.mock('../FermentationMeasurements/BubbleActivityChart/BubbleActivityChart', () => {
  const React = require('react');
  return {__esModule: true, default: React.memo(jest.fn(({timeWindow}: any) => <div data-testid="activity" data-window={JSON.stringify(timeWindow)}/>))};
});

it('keeps charts stable through minutes, heartbeats and unrelated status updates, while updating each stream independently', () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-14T12:28:00Z'));
  const temperature = require('../FermentationMeasurements/FermentationMeasurementsChart/FermentationMeasurementsChart').default.type as jest.Mock;
  const activity = require('../FermentationMeasurements/BubbleActivityChart/BubbleActivityChart').default.type as jest.Mock;
  temperature.mockImplementation(({timeWindow, onRangeChange}: any) => <div data-testid="temperature" data-window={JSON.stringify(timeWindow)}><button onClick={() => onRangeChange('all')}>Temperatur alles</button></div>);
  activity.mockImplementation(({timeWindow}: any) => <div data-testid="activity" data-window={JSON.stringify(timeWindow)}/>);
  const load = jest.fn(); const loadGuidance = jest.fn(); const loadBubbleActivity = jest.fn();
  const props: any = {
    brew: {id: 'brew', name: 'Test', state: eBrewState.FERMENTATION, fermentationStartedAt: '2026-12-01T10:00:00Z'},
    details: {measurements: [{id: '1', source: 'SENSOR', measuredAt: '2026-12-14T10:00:00Z', beerTemperatureC: 20}], actions: [], devices: []},
    guidance: {recipe: {status: 'loaded', data: {phases: []}}, plan: {status: 'loaded', data: []}, phases: {status: 'loaded', data: [{
      id: 1, finishedBeerId: 'brew', state: 'FERMENTATION', startedAt: '2026-12-14T11:45:12Z', endedAt: null,
      actualDurationSeconds: null, plannedDurationDays: 14, targetTemperature: null, note: null, temperatureChanges: [],
    }]}, journal: {status: 'loaded', data: []}},
    bubbleActivity: [{deviceId: 'sensor', sequence: 1, bubbleCount: 0, windowSeconds: 60, windowEndedAt: '2026-12-14T09:00:00Z'}],
    bubbleActivityRange: '6h', bubbleActivityLoadedRange: '6h', sensorControl: null,
    completing: [], skipping: [], load, loadGuidance, loadBubbleActivity,
  };
  const {rerender, unmount} = render(<FinishedBrewDetailsView {...props}/>);
  const windowOf = (id: string) => JSON.parse(screen.getByTestId(id).getAttribute('data-window')!);
  const original = windowOf('temperature'); const originalActivity = windowOf('activity');
  expect(original.to).toBe(Date.parse('2026-12-14T10:00:00Z'));
  expect(originalActivity.to).toBe(Date.parse('2026-12-14T09:00:00Z'));
  expect(screen.getByText('vor 2 Stunden')).toBeInTheDocument();
  const phaseButton = screen.getByRole('button', {name: /Hauptgärung.*Ist 42 Minuten/});
  fireEvent.click(phaseButton);
  const dialog = within(screen.getByRole('dialog', {name: 'Hauptgärung'}));
  expect(dialog.getByText('Bisherige Dauer').nextElementSibling).toHaveTextContent('42 Minuten');
  act(() => jest.advanceTimersByTime(12_000));
  expect(phaseButton).toHaveTextContent('Ist 43 Minuten');
  expect(dialog.getByText('Bisherige Dauer').nextElementSibling).toHaveTextContent('43 Minuten');
  expect(temperature).toHaveBeenCalledTimes(1); expect(activity).toHaveBeenCalledTimes(1);
  fireEvent.click(dialog.getByRole('button', {name: 'Schließen'}));
  act(() => jest.advanceTimersByTime(5 * 60_000 - 12_000));
  rerender(<FinishedBrewDetailsView {...props} recovery={{loading: true}}/>);
  expect(temperature).toHaveBeenCalledTimes(1); expect(activity).toHaveBeenCalledTimes(1);
  expect(windowOf('temperature')).toEqual(original); expect(windowOf('activity')).toEqual(originalActivity);
  expect(screen.getByText('vor 3 Stunden')).toBeInTheDocument();
  for (const measurement of [
    {id: '2', source: 'SENSOR', measuredAt: '2026-12-14T11:00:00Z', beerTemperatureC: 20},
    {id: '3', source: 'MANUAL', measuredAt: '2026-12-14T11:30:00Z', plato: 6},
  ]) {
    props.details = {...props.details, measurements: [...props.details.measurements, measurement]};
    rerender(<FinishedBrewDetailsView {...props}/>);
    expect(windowOf('temperature').to).toBe(Date.parse(measurement.measuredAt));
    expect(windowOf('activity')).toEqual(originalActivity);
  }
  expect(activity).toHaveBeenCalledTimes(1);
  props.bubbleActivity = [...props.bubbleActivity, {...props.bubbleActivity[0], sequence: 2, windowEndedAt: '2026-12-14T11:45:00Z'}];
  rerender(<FinishedBrewDetailsView {...props}/>);
  expect(windowOf('activity').to).toBe(Date.parse('2026-12-14T11:45:00Z'));
  expect(temperature).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByRole('button', {name: 'Temperatur alles'}));
  expect(windowOf('temperature').from).toBe(Date.parse(props.brew.fermentationStartedAt));
  const activityWindow = windowOf('activity');
  fireEvent.click(screen.getByRole('button', {name: 'Ungeglättet'}));
  expect(windowOf('activity')).toEqual(activityWindow);
  expect(activity.mock.calls.at(-1)[0].smoothPressure).toBe(false);
  fireEvent.click(within(screen.getByRole('group', {name: 'Zeitraum der Gäraktivität'})).getByRole('button', {name: '24 h'}));
  expect(loadBubbleActivity).toHaveBeenCalledTimes(1);
  expect(loadBubbleActivity).toHaveBeenCalledWith('brew', '24h');
  expect(load).not.toHaveBeenCalled(); expect(loadGuidance).not.toHaveBeenCalled();
  unmount(); jest.useRealTimers();
});
