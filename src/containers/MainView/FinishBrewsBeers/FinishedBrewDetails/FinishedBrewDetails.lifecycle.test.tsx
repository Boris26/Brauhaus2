import {fireEvent, render, screen, within} from '@testing-library/react';
import {FinishedBrewDetailsView} from './FinishedBrewDetails';
import {eBrewState} from '../../../../enums/eBrewState';

const brew: any = {
  id: 'brew-1',
  name: 'West Coast IPA',
  startDate: '2026-09-01',
  fermentationStartedAt: '2026-09-01T12:00:00+02:00',
  liters: 20,
  originalwort: 13.2,
  residual_extract: null,
  note: '',
  active: true,
  state: eBrewState.FERMENTATION,
};

const base: any = {
  brew,
  details: {measurements: [], actions: [], devices: []},
  guidance: {
    recipe: {status: 'loaded', data: {phases: [{state: 'FERMENTATION', targetTemperature: 12, plannedDurationDays: 10}]}},
    plan: {status: 'loaded', data: [
      {state: 'FERMENTATION', targetTemperature: 12, plannedDurationDays: 10},
      {state: 'DIACETYL_REST', targetTemperature: 18, plannedDurationDays: 3},
      {state: 'COLD_CRASH', targetTemperature: 1, plannedDurationDays: 2},
      {state: 'MATURATION', targetTemperature: 4, plannedDurationDays: 28},
    ]},
    phases: {status: 'loaded', data: []}, journal: {status: 'loaded', data: []},
  },
  guidancePendingIds: [], guidanceWriteErrors: {},
  bubbleActivity: [],
  bubbleActivityRange: '24h',
  bubbleActivityLoading: false,
  loading: false,
  saving: false,
  savingLifecycle: false,
  completing: [],
  completeActionErrors: {},
  dismissCompleteError: jest.fn(),
  skipping: [],
  assigning: [],
  unassigning: [],
  updatingDeviceDisplayNames: [],
  deviceDisplayNameErrors: {},
  sensorsByDeviceUid: {},
  load: jest.fn(),
  loadGuidance: jest.fn(),
  loadBubbleActivity: jest.fn(),
  save: jest.fn(),
  transition: jest.fn(),
  savePlan: jest.fn(),
  addTemperatureChange: jest.fn(),
  updatePhaseNote: jest.fn(),
  createJournalEntry: jest.fn(),
  updateJournalEntry: jest.fn(),
  deleteJournalEntry: jest.fn(),
  complete: jest.fn(),
  skip: jest.fn(),
  assign: jest.fn(),
  unassign: jest.fn(),
  updateDeviceDisplayName: jest.fn(),
};

describe('measurement dashboard brew lifecycle controls', () => {
  it('offers the other phases and switches directly to maturation', () => {
    const transition = jest.fn();
    render(<FinishedBrewDetailsView sensorControl={null} {...base} transition={transition} />);

    const select = screen.getByRole('combobox', {name: 'Gärphase wechseln'});
    expect(within(select).queryByRole('option', {name: 'Gärung'})).not.toBeInTheDocument();
    expect(within(select).getByRole('option', {name: 'Diacetylrast'})).toBeInTheDocument();
    expect(within(select).getByRole('option', {name: 'Cold Crash'})).toBeInTheDocument();
    expect(within(select).getByRole('option', {name: 'Bier fertig'})).toBeInTheDocument();
    fireEvent.change(select, {target: {value: eBrewState.MATURATION}});
    fireEvent.click(screen.getByRole('button', {name: 'Phase starten'}));

    expect(transition).toHaveBeenCalledWith(expect.objectContaining({
      id: 'brew-1',
      state: eBrewState.MATURATION,
      active: true,
    }), {targetTemperature: 4, plannedDurationDays: 28, note: null});
  });

  it('lets an unplanned phase be planned without changing the current lifecycle state', () => {
    const savePlan = jest.fn();
    const transition = jest.fn();
    const unplanned = {
      ...base.guidance,
      plan: {status: 'loaded', data: base.guidance.plan.data.filter((entry: any) => entry.state !== eBrewState.COLD_CRASH)},
    };
    render(<FinishedBrewDetailsView sensorControl={null} {...base} guidance={unplanned} savePlan={savePlan} transition={transition} />);

    const select = screen.getByRole('combobox', {name: 'Gärphase wechseln'});
    expect(within(select).getByRole('option', {name: /Cold Crash · noch nicht geplant/})).toBeInTheDocument();
    fireEvent.change(select, {target: {value: eBrewState.COLD_CRASH}});
    fireEvent.change(screen.getByLabelText('Solltemperatur °C'), {target: {value: '2'}});
    fireEvent.change(screen.getByLabelText('Geplante Dauer (Tage, optional)'), {target: {value: '2'}});
    fireEvent.change(screen.getByLabelText('Kommentar'), {target: {value: 'Kalt stellen'}});
    fireEvent.click(screen.getByRole('button', {name: 'Nur einplanen'}));

    expect(savePlan).toHaveBeenCalledWith('brew-1', [
      {state: eBrewState.FERMENTATION, targetTemperature: 12, plannedDurationDays: 10},
      {state: eBrewState.DIACETYL_REST, targetTemperature: 18, plannedDurationDays: 3},
      {state: eBrewState.MATURATION, targetTemperature: 4, plannedDurationDays: 28},
      {state: eBrewState.COLD_CRASH, targetTemperature: 2, plannedDurationDays: 2, note: 'Kalt stellen'},
    ]);
    expect(transition).not.toHaveBeenCalled();
  });

  it('allows direct finish from fermentation and applies the finished invariant', () => {
    const transition = jest.fn();
    render(<FinishedBrewDetailsView sensorControl={null} {...base} transition={transition} />);

    fireEvent.change(screen.getByRole('combobox', {name: 'Gärphase wechseln'}), {target: {value: eBrewState.FINISHED}});
    expect(screen.getByText(/Reifung übersprungen/)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'Bier fertig'}));

    expect(transition).toHaveBeenCalledWith(expect.objectContaining({
      id: 'brew-1',
      state: eBrewState.FINISHED,
      active: false,
      endDate: expect.any(String),
    }));
  });

  it('offers backward transitions in maturation and no lifecycle action after finish', () => {
    const {rerender} = render(<FinishedBrewDetailsView sensorControl={null} {...base} brew={{...brew, state: eBrewState.MATURATION}} />);

    const select = screen.getByRole('combobox', {name: 'Gärphase wechseln'});
    expect(within(select).queryByRole('option', {name: 'Reifung'})).not.toBeInTheDocument();
    expect(within(select).getByRole('option', {name: 'Gärung'})).toBeInTheDocument();
    expect(within(select).getByRole('option', {name: 'Bier fertig'})).toBeInTheDocument();

    rerender(<FinishedBrewDetailsView sensorControl={null} {...base} brew={{...brew, state: eBrewState.FINISHED, active: false}} />);
    expect(screen.queryByRole('combobox', {name: 'Gärphase wechseln'})).not.toBeInTheDocument();
  });

  it('locks lifecycle and measurement actions while a status change is being saved', () => {
    render(<FinishedBrewDetailsView sensorControl={null} {...base} savingLifecycle />);

    expect(screen.getByRole('combobox', {name: 'Gärphase wechseln'})).toBeDisabled();
    expect(screen.getByRole('button', {name: 'Neue Messung'})).toBeDisabled();
  });

  it.each([
    [eBrewState.FERMENTATION, eBrewState.COLD_CRASH],
    [eBrewState.COLD_CRASH, eBrewState.DIACETYL_REST],
    [eBrewState.MATURATION, eBrewState.FERMENTATION],
    [eBrewState.DIACETYL_REST, eBrewState.FERMENTATION],
  ])('switches from %s to %s', (from, to) => {
    const transition = jest.fn();
    render(<FinishedBrewDetailsView sensorControl={null} {...base} brew={{...brew, state: from}} transition={transition} />);
    fireEvent.change(screen.getByRole('combobox', {name: 'Gärphase wechseln'}), {target: {value: to}});
    fireEvent.click(screen.getByRole('button', {name: 'Phase starten'}));
    expect(transition).toHaveBeenCalledWith(expect.objectContaining({state: to}), expect.objectContaining({targetTemperature: expect.any(Number)}));
  });
});
