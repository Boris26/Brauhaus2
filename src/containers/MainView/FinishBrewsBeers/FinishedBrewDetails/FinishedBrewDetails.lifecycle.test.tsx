import {fireEvent, render, screen, waitFor, within} from '@testing-library/react';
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

  it('starts a new run from phase details, preserves the draft on error and closes on canonical success', async () => {
    const transition = jest.fn();
    const savePlan = jest.fn();
    const updatePhaseNote = jest.fn();
    const props = {
      ...base, sensorControl: null, transition, savePlan, updatePhaseNote,
      details: {...base.details, measurements: [{id: 'm1', finishedBeerId: brew.id, measuredAt: '2026-09-02T18:00:00Z', source: 'SENSOR', beerTemperatureC: 18.1}]},
      guidance: {...base.guidance, plan: {...base.guidance.plan, data: base.guidance.plan.data.map((entry: any) =>
        entry.state === eBrewState.DIACETYL_REST ? {...entry, note: 'Aus dem Sudplan'} : entry)}},
    };
    const {rerender, container} = render(<FinishedBrewDetailsView {...props} />);
    const chart = screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato'});
    fireEvent.click(screen.getByRole('button', {name: /Diacetylrast.*Geplant/}));
    const dialog = within(screen.getByRole('dialog'));
    const start = dialog.getByRole('button', {name: 'Starten'});
    expect(start).toHaveClass('brauhaus-button-primary');
    expect(dialog.getByRole('button', {name: 'Schließen'})).toHaveClass('brauhaus-button-secondary');
    const temperature = dialog.getByLabelText('Solltemperatur °C');
    const duration = dialog.getByLabelText('Geplante Dauer (Tage, optional)');
    const comment = dialog.getByLabelText('Kommentar');
    expect(temperature).toHaveValue(18);
    expect(duration).toHaveValue(3);
    expect(comment).toHaveValue('Aus dem Sudplan');

    fireEvent.change(temperature, {target: {value: '19.5'}});
    fireEvent.change(duration, {target: {value: '-1'}});
    fireEvent.click(start);
    expect(dialog.getByRole('alert')).toHaveTextContent('gültige Plandauer');
    expect(transition).not.toHaveBeenCalled();
    fireEvent.change(duration, {target: {value: '2.5'}});
    fireEvent.change(comment, {target: {value: '  Neuer Durchlauf  '}});
    fireEvent.click(start);
    fireEvent.click(start);
    expect(transition).toHaveBeenCalledTimes(1);
    expect(transition).toHaveBeenLastCalledWith({...brew, state: eBrewState.DIACETYL_REST}, {
      targetTemperature: 19.5, plannedDurationDays: 2.5, note: 'Neuer Durchlauf',
    });
    expect(savePlan).not.toHaveBeenCalled();
    expect(updatePhaseNote).not.toHaveBeenCalled();

    rerender(<FinishedBrewDetailsView {...props} savingLifecycle />);
    expect(start).toBeDisabled();
    expect(dialog.getByRole('button', {name: 'Schließen'})).toBeDisabled();
    rerender(<FinishedBrewDetailsView {...props} lifecycleError="Wechsel fehlgeschlagen" />);
    expect(dialog.getByRole('alert')).toHaveTextContent('Wechsel fehlgeschlagen');
    expect(temperature).toHaveValue(19.5);
    expect(duration).toHaveValue(2.5);
    expect(comment).toHaveValue('  Neuer Durchlauf  ');
    fireEvent.click(start);
    expect(transition).toHaveBeenCalledTimes(2);

    const canonical = {...brew, name: 'Kanonischer Sud', state: eBrewState.DIACETYL_REST};
    const newRun = {id: 3, finishedBeerId: brew.id, state: eBrewState.DIACETYL_REST, startedAt: '2026-09-03T18:00:00Z',
      endedAt: null, targetTemperature: 19.5, plannedDurationDays: 2.5, actualDurationSeconds: null, note: 'Neuer Durchlauf', temperatureChanges: []};
    const guidance = {...props.guidance, phases: {status: 'loaded', data: [newRun]}};
    rerender(<FinishedBrewDetailsView {...props} brew={canonical} guidance={guidance} />);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Messdaten · Kanonischer Sud')).toBeInTheDocument();
    expect(container.querySelector('[aria-label="Zeitlicher Verlauf von Temperatur und Plato"]')).toBe(chart);
    fireEvent.click(screen.getByRole('button', {name: /Diacetylrast.*Aktiv/}));
    expect(screen.getByLabelText('Phasenkommentar')).toHaveValue('Neuer Durchlauf');
    expect(screen.queryByRole('button', {name: /^(Erneut starten|Starten)$/})).not.toBeInTheDocument();
  });

  it('offers restart for a completed phase and hides start for terminal and waiting brews', () => {
    const previousRun = {id: 1, finishedBeerId: brew.id, state: eBrewState.FERMENTATION, startedAt: '2026-09-01T10:00:00Z',
      endedAt: '2026-09-02T10:00:00Z', note: 'Früherer Kommentar', temperatureChanges: []};
    const guidance = {...base.guidance, phases: {status: 'loaded', data: [previousRun]}};
    const props = {...base, sensorControl: null, guidance};
    const {rerender} = render(<FinishedBrewDetailsView {...props} brew={{...brew, state: eBrewState.DIACETYL_REST}} />);
    fireEvent.click(screen.getByRole('button', {name: /Hauptgärung.*Abgeschlossen/}));
    expect(screen.getByRole('button', {name: 'Erneut starten'})).toBeEnabled();
    expect(screen.getByLabelText('Phasenkommentar')).toHaveValue('Früherer Kommentar');
    expect(screen.getByLabelText('Kommentar')).toHaveValue('');
    for (const state of [eBrewState.FINISHED, eBrewState.WAITING_FOR_FERMENTATION]) {
      rerender(<FinishedBrewDetailsView {...props} brew={{...brew, state}} />);
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.queryByRole('button', {name: /^(Erneut starten|Starten)$/})).not.toBeInTheDocument();
    }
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


it('captures measured original wort while waiting for the sensor without starting fermentation or inserting a measurement', () => {
  const transition = jest.fn();
  const save = jest.fn();
  const waiting = {...brew, state: eBrewState.WAITING_FOR_FERMENTATION, originalwort: 0, fermentationStartedAt: null};
  const {rerender} = render(<FinishedBrewDetailsView {...base} brew={waiting} transition={transition} save={save} sensorControl={null}/>);
  fireEvent.click(screen.getByRole('button', {name: 'Stammwürze erfassen'}));
  const dialog = screen.getByRole('dialog');
  const submit = within(dialog).getByRole('button', {name: 'Speichern'});
  expect(submit).toBeDisabled();
  fireEvent.change(within(dialog).getByLabelText('Gemessene Stammwürze °P'), {target: {value: '13.4'}});
  fireEvent.click(submit);
  expect(transition).toHaveBeenCalledWith({id: waiting.id, originalwort: 13.4});
  expect(save).not.toHaveBeenCalled();
  rerender(<FinishedBrewDetailsView {...base} brew={{...waiting, originalwort: 13.4}} transition={transition} save={save} sensorControl={null}/>);
  expect(screen.queryByRole('button', {name: 'Stammwürze erfassen'})).not.toBeInTheDocument();
});

it('shows a finished brew estimate and its actual input values', () => {
  const finished = {...brew, state: eBrewState.FINISHED, originalwort: 13, residual_extract: 3};
  const {rerender} = render(<FinishedBrewDetailsView {...base} brew={finished} sensorControl={null}/>);
  expect(screen.getByText('Geschätzt ≈ 5 % vol')).toBeInTheDocument();
  expect(screen.getByText('Stammwürze 13 °P · Scheinbarer Restextrakt 3 °P')).toBeInTheDocument();
  rerender(<FinishedBrewDetailsView {...base} brew={{...finished, residual_extract: null}} sensorControl={null}/>);
  expect(screen.getByText(/Für die Schätzung fehlen/)).toBeInTheDocument();
});
