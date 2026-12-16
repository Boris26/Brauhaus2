import React from 'react';
import {fireEvent, render, screen, waitForElementToBeRemoved, within} from '@testing-library/react';
import {eBrewState} from '../../../../enums/eBrewState';
import {FinishedBrew} from '../../../../model/FinishedBrew';
import {FermentationGuidance, FermentationPhaseHistory} from '../../../../model/Fermentation';
import {FermentationJournalSection, FermentationPhaseGuidance, FermentationTransitionDialog} from './FermentationGuidance';

const brew: FinishedBrew = {
  id: 'brew-1', name: 'Dorfbräu', startDate: '2026-12-01', liters: 20, originalwort: 12,
  residual_extract: 4, note: '', active: true, state: eBrewState.DIACETYL_REST,
};

const run = (overrides: Partial<FermentationPhaseHistory> = {}): FermentationPhaseHistory => ({
  id: 1, finishedBeerId: brew.id, state: 'FERMENTATION', startedAt: '2026-12-01T10:00:00Z', endedAt: '2026-12-09T10:00:00Z',
  targetTemperature: 12, plannedDurationDays: 10, note: null, actualDurationSeconds: 8 * 86400, temperatureChanges: [], ...overrides,
});

const guidance = (overrides: Partial<FermentationGuidance> = {}): FermentationGuidance => ({
  recipe: {status: 'loaded', data: {phases: [
    {state: 'FERMENTATION', targetTemperature: 12, plannedDurationDays: 10},
    {state: 'DIACETYL_REST', targetTemperature: 18, plannedDurationDays: 3},
  ]}},
  plan: {status: 'loaded', data: [
    {state: 'FERMENTATION', targetTemperature: 12, plannedDurationDays: 10, note: null},
    {state: 'DIACETYL_REST', targetTemperature: 18, plannedDurationDays: 3, note: 'Kontrolle'},
    {state: 'MATURATION', targetTemperature: 4, plannedDurationDays: 28, note: null},
  ]},
  phases: {status: 'loaded', data: [
    run(),
    run({id: 2, state: 'DIACETYL_REST', startedAt: '2026-12-09T10:00:00Z', endedAt: null, targetTemperature: 18, plannedDurationDays: 3, actualDurationSeconds: null, note: 'Buttergeschmack'}),
  ]},
  journal: {status: 'loaded', data: []},
  ...overrides,
});

const callbacks = () => ({
  savePlan: jest.fn(), startPhase: jest.fn(), addTemperatureChange: jest.fn(), updatePhaseNote: jest.fn(),
  createJournalEntry: jest.fn(), updateJournalEntry: jest.fn(), deleteJournalEntry: jest.fn(),
});

it('can plan a primary phase with a duration and no target temperature', () => {
  const onSavePlan = jest.fn();
  render(<FermentationTransitionDialog open target="FERMENTATION" plan={[]} pending={false} planPending={false}
    onClose={jest.fn()} onStart={jest.fn()} onSavePlan={onSavePlan}/>);
  fireEvent.change(screen.getByLabelText('Geplante Dauer (Tage, optional)'), {target: {value: '14'}});
  fireEvent.click(screen.getByRole('button', {name: 'Nur einplanen'}));
  expect(onSavePlan).toHaveBeenCalledWith([
    {state: 'FERMENTATION', targetTemperature: null, plannedDurationDays: 14, note: null},
  ]);
});

it('opens phase details from the rail without causing a status transition', () => {
  const actions = callbacks();
  render(<FermentationPhaseGuidance brew={brew} guidance={guidance()} pendingIds={[]} writeErrors={{}} {...actions}/>);

  const rail = screen.getByLabelText('Gärphasen');
  expect(screen.queryByRole('button', {name: /Plan bearbeiten/})).not.toBeInTheDocument();
  expect(within(rail).getByRole('button', {name: /Hauptgärung/})).toHaveTextContent('Abgeschlossen');
  expect(within(rail).getByRole('button', {name: /Diacetylrast/})).toHaveTextContent('Aktiv');
  expect(within(rail).getByRole('button', {name: /Reifung/})).toHaveTextContent('Geplant');
  fireEvent.click(within(rail).getByRole('button', {name: /Diacetylrast/}));

  expect(screen.getByRole('dialog')).toHaveTextContent('Aktueller Durchlauf');
  expect(screen.getByLabelText('Neue Solltemperatur °C')).toHaveValue(18);
  expect(screen.queryByRole('button', {name: /^(Erneut starten|Starten)$/})).not.toBeInTheDocument();
  expect(screen.queryByText('Ursprünglicher Sollwert')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', {name: 'Plan bearbeiten'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button', {name: 'Aus Planung entfernen'})).not.toBeInTheDocument();
  expect(actions.startPhase).not.toHaveBeenCalled();
});

it('shows the active run duration, then the new phase plan after a phase change', () => {
  const primary = run({startedAt: '2025-12-16T14:22:00Z', endedAt: null, actualDurationSeconds: null, plannedDurationDays: 14});
  const secondary = run({id: 2, state: 'DIACETYL_REST', endedAt: null, actualDurationSeconds: null, plannedDurationDays: null});
  const values = guidance({plan: {status: 'loaded', data: [
    {state: 'FERMENTATION', targetTemperature: 12, plannedDurationDays: 12},
    {state: 'DIACETYL_REST', targetTemperature: 18, plannedDurationDays: 2},
  ]}, phases: {status: 'loaded', data: [primary]}});
  const base = {pendingIds: [], writeErrors: {}, ...callbacks()};
  const {rerender} = render(<FermentationPhaseGuidance {...base} brew={{...brew, state: eBrewState.FERMENTATION}} guidance={values}/>);
  const rail = screen.getByLabelText('Gärphasen');
  fireEvent.click(within(rail).getByRole('button', {name: /Hauptgärung/}));
  expect(screen.getByText('Geplante Dauer').nextElementSibling).toHaveTextContent('14 Tage');
  fireEvent.click(screen.getByRole('button', {name: 'Schließen'}));

  rerender(<FermentationPhaseGuidance {...base} brew={brew} guidance={{
    ...values, phases: {status: 'loaded', data: [{...primary, endedAt: secondary.startedAt}, secondary]},
  }}/>);
  fireEvent.click(within(rail).getByRole('button', {name: /Diacetylrast/}));
  expect(screen.getByText('Geplante Dauer').nextElementSibling).toHaveTextContent('2 Tage');
});

it.each([[9, '9 Tage'], [null, 'Unbekannt']])('shows the recipe fallback in a legacy active phase without an inferred runtime (%s)', (days, expected) => {
  const values = guidance({
    recipe: {status: 'loaded', data: {phases: [{state: 'FERMENTATION', targetTemperature: null, plannedDurationDays: days}]}},
    plan: {status: 'loaded', data: []},
    phases: {status: 'loaded', data: []},
  });
  render(<FermentationPhaseGuidance {...callbacks()} brew={{...brew, state: eBrewState.FERMENTATION}} guidance={values} pendingIds={[]} writeErrors={{}}/>);
  fireEvent.click(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Hauptgärung/}));
  expect(screen.getByText('Geplante Dauer').nextElementSibling).toHaveTextContent(expected);
  expect(screen.getByText('Beginn').nextElementSibling).toHaveTextContent('Unbekannt');
  expect(screen.getByText('Bisherige Dauer').nextElementSibling).toHaveTextContent('Unbekannt');
});

it('sizes the rail from its visible phase count and renders every phase status', () => {
  const actions = callbacks();
  const onePhase = guidance({
    recipe: {status: 'loaded', data: {phases: [{state: 'FERMENTATION', targetTemperature: 12, plannedDurationDays: 10}]}},
    plan: {status: 'loaded', data: []},
    phases: {status: 'loaded', data: []},
  });
  const {rerender} = render(<FermentationPhaseGuidance brew={{...brew, state: eBrewState.FERMENTATION}} guidance={onePhase} pendingIds={[]} writeErrors={{}} {...actions}/>);
  expect(screen.getByRole('button', {name: /Hauptgärung/})).toHaveClass('is-highlight');

  rerender(<FermentationPhaseGuidance brew={brew} guidance={guidance()} pendingIds={[]} writeErrors={{}} {...actions}/>);
  expect(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Hauptgärung/})).toHaveClass('is-success');
  expect(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Diacetylrast/})).toHaveClass('is-highlight');
  expect(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Reifung/})).toHaveClass('is-neutral');

  const finished = guidance({phases: {status: 'loaded', data: [run()]}});
  rerender(<FermentationPhaseGuidance brew={{...brew, state: eBrewState.FINISHED}} guidance={finished} pendingIds={[]} writeErrors={{}} {...actions}/>);
  expect(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Diacetylrast/})).toHaveClass('is-dashed');
});

it('shows repeated runs individually and permits only supported historical edits', () => {
  const actions = callbacks();
  const repeated = guidance({phases: {status: 'loaded', data: [
    run({id: 2, state: 'DIACETYL_REST', targetTemperature: 18, plannedDurationDays: 3, note: 'Erster Lauf'}),
    run({id: 3, state: 'DIACETYL_REST', startedAt: '2026-12-14T10:00:00Z', endedAt: null, actualDurationSeconds: null, targetTemperature: 19, plannedDurationDays: 1, note: 'Zweiter Lauf', temperatureChanges: [{changedAt: '2026-12-14T12:00:00Z', targetTemperature: 19.5}]}),
  ]}});
  render(<FermentationPhaseGuidance brew={brew} guidance={repeated} pendingIds={[]} writeErrors={{}} {...actions}/>);
  fireEvent.click(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Diacetylrast/}));

  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('Aktueller Durchlauf')).toBeInTheDocument();
  const past = within(dialog).getByText(/^Durchlauf 1 ·/).closest('details')!;
  expect(past).not.toHaveAttribute('open');
  fireEvent.click(past.querySelector('summary')!);
  expect(past).toHaveAttribute('open');
  expect(within(past).queryByRole('button', {name: 'Ändern'})).not.toBeInTheDocument();
  expect(within(dialog).getByText('Solltemperaturänderungen')).toBeInTheDocument();
  const temperature = within(dialog).getByLabelText('Neue Solltemperatur °C');
  expect(temperature).toHaveValue(19.5);
  expect(within(dialog).getByRole('button', {name: 'Ändern'})).toBeDisabled();
  fireEvent.change(temperature, {target: {value: '-274'}});
  expect(within(dialog).getByRole('button', {name: 'Ändern'})).toBeDisabled();
  fireEvent.change(temperature, {target: {value: '20'}});
  fireEvent.click(within(dialog).getByRole('button', {name: /Ändern/}));
  expect(actions.addTemperatureChange).toHaveBeenCalledWith('brew-1', 3, 20);
  const historicalNote = within(past).getByRole('button', {name: 'Kommentar speichern'});
  expect(historicalNote).toBeDisabled();
  fireEvent.change(within(past).getByLabelText('Phasenkommentar'), {target: {value: ''}});
  fireEvent.click(historicalNote);
  expect(actions.updatePhaseNote).toHaveBeenCalledWith('brew-1', 2, null);
});

it('edits an individual plan from phase details and preserves the other plan entries', () => {
  const actions = callbacks();
  render(<FermentationPhaseGuidance brew={{...brew, state: eBrewState.FERMENTATION}} guidance={guidance()} pendingIds={[]} writeErrors={{}} {...actions}/>);
  fireEvent.click(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Diacetylrast/}));
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', {name: 'Plan bearbeiten'}));
  fireEvent.change(within(dialog).getByLabelText('Solltemperatur °C'), {target: {value: '19'}});
  fireEvent.change(within(dialog).getByLabelText('Geplante Dauer (Tage, optional)'), {target: {value: '4'}});
  fireEvent.change(within(dialog).getByLabelText('Kommentar'), {target: {value: 'Kontrolle geändert'}});
  fireEvent.click(within(dialog).getByRole('button', {name: 'Plan speichern'}));

  expect(actions.savePlan).toHaveBeenCalledWith('brew-1', [
    {state: 'FERMENTATION', targetTemperature: 12, plannedDurationDays: 10, note: null},
    {state: 'DIACETYL_REST', targetTemperature: 19, plannedDurationDays: 4, note: 'Kontrolle geändert'},
    {state: 'MATURATION', targetTemperature: 4, plannedDurationDays: 28, note: null},
  ]);
  expect(actions.startPhase).not.toHaveBeenCalled();
});

it('can add a plan entry for an already active spontaneous phase without restarting it', () => {
  const actions = callbacks();
  const withoutActivePlan = guidance({plan: {status: 'loaded', data: [
    {state: 'FERMENTATION', targetTemperature: 12, plannedDurationDays: 10, note: null},
    {state: 'MATURATION', targetTemperature: 4, plannedDurationDays: 28, note: null},
  ]}});
  render(<FermentationPhaseGuidance brew={brew} guidance={withoutActivePlan} pendingIds={[]} writeErrors={{}} {...actions}/>);
  fireEvent.click(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Diacetylrast/}));
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', {name: 'Individuelle Planung hinzufügen'}));
  fireEvent.change(within(dialog).getByLabelText('Solltemperatur °C'), {target: {value: '18'}});
  fireEvent.change(within(dialog).getByLabelText('Kommentar'), {target: {value: 'Gärverlauf beobachten'}});
  fireEvent.click(within(dialog).getByRole('button', {name: 'Plan speichern'}));

  expect(actions.savePlan).toHaveBeenCalledWith('brew-1', [
    {state: 'FERMENTATION', targetTemperature: 12, plannedDurationDays: 10, note: null},
    {state: 'MATURATION', targetTemperature: 4, plannedDurationDays: 28, note: null},
    {state: 'DIACETYL_REST', targetTemperature: 18, plannedDurationDays: null, note: 'Gärverlauf beobachten'},
  ]);
  expect(dialog).toHaveTextContent('Aktueller Durchlauf');
  expect(actions.startPhase).not.toHaveBeenCalled();
});

it('removes only the selected plan entry and leaves its actual runs visible', () => {
  const actions = callbacks();
  render(<FermentationPhaseGuidance brew={brew} guidance={guidance()} pendingIds={[]} writeErrors={{}} {...actions}/>);
  fireEvent.click(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Hauptgärung/}));
  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveTextContent('Frühere Durchläufe');
  fireEvent.click(within(dialog).getByRole('button', {name: 'Aus Planung entfernen'}));

  expect(actions.savePlan).toHaveBeenCalledWith('brew-1', [
    {state: 'DIACETYL_REST', targetTemperature: 18, plannedDurationDays: 3, note: 'Kontrolle'},
    {state: 'MATURATION', targetTemperature: 4, plannedDurationDays: 28, note: null},
  ]);
  expect(dialog).toHaveTextContent('Frühere Durchläufe');
  expect(actions.startPhase).not.toHaveBeenCalled();
});

it('marks an unknown recipe basis with a subtle hint', () => {
  const actions = callbacks();
  const unknown = guidance({recipe: {status: 'loaded', data: {phases: null}}});
  render(<FermentationPhaseGuidance brew={brew} guidance={unknown} pendingIds={[]} writeErrors={{}} {...actions}/>);
  expect(screen.queryByText('Rezeptbasis unbekannt')).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Diacetylrast/}));
  expect(screen.getByText('Rezeptbasis unbekannt')).toHaveClass('fermentation-basis-hint');
});

it('keeps a failed recipe or history resource visibly unavailable instead of treating it as empty', () => {
  const actions = callbacks();
  const partial = guidance({recipe: {status: 'error', error: 'HTTP 404'}, plan: {status: 'error', error: 'HTTP 404'}, phases: {status: 'error', error: 'Ungültige Antwort'}});
  render(<FermentationPhaseGuidance brew={brew} guidance={partial} pendingIds={[]} writeErrors={{}} {...actions}/>);
  expect(screen.getByRole('status')).toHaveTextContent('nicht verfügbar');
  fireEvent.click(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Diacetylrast/}));
  expect(screen.getByRole('dialog')).toHaveTextContent(/tatsächlichen Durchläufe sind nicht verfügbar/);
  expect(screen.queryByRole('button', {name: 'Plan bearbeiten'})).not.toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'Schließen'}));
});

it('prefills a planned phase and starts only the concrete run with its parameters', () => {
  const onStart = jest.fn();
  render(<FermentationTransitionDialog open target="DIACETYL_REST" plan={[{state: 'DIACETYL_REST', targetTemperature: 18, plannedDurationDays: 3, note: 'Kontrolle'}]} pending={false} planPending={false} onClose={jest.fn()} onStart={onStart} onSavePlan={jest.fn()}/>);
  expect(screen.getByLabelText('Solltemperatur °C')).toHaveValue(18);
  expect(screen.getByLabelText('Geplante Dauer (Tage, optional)')).toHaveValue(3);
  fireEvent.change(screen.getByLabelText('Solltemperatur °C'), {target: {value: '19'}});
  fireEvent.click(screen.getByRole('button', {name: 'Phase starten'}));
  expect(onStart).toHaveBeenCalledWith({targetTemperature: 19, plannedDurationDays: 3, note: 'Kontrolle'});
});

it('keeps plan-only and spontaneous start as separate operations', () => {
  const onStart = jest.fn(); const onSavePlan = jest.fn();
  const {rerender} = render(<FermentationTransitionDialog open target="COLD_CRASH" plan={[]} pending={false} planPending={false} onClose={jest.fn()} onStart={onStart} onSavePlan={onSavePlan}/>);
  fireEvent.change(screen.getByLabelText('Solltemperatur °C'), {target: {value: '2'}});
  fireEvent.change(screen.getByLabelText('Geplante Dauer (Tage, optional)'), {target: {value: '2'}});
  fireEvent.click(screen.getByRole('button', {name: 'Nur einplanen'}));
  expect(onSavePlan).toHaveBeenCalledWith([{state: 'COLD_CRASH', targetTemperature: 2, plannedDurationDays: 2, note: null}]);
  expect(onStart).not.toHaveBeenCalled();

  rerender(<FermentationTransitionDialog open target="COLD_CRASH" plan={[]} pending={false} planPending={false} onClose={jest.fn()} onStart={onStart} onSavePlan={onSavePlan}/>);
  fireEvent.click(screen.getByRole('button', {name: 'Hinzufügen und starten'}));
  expect(onStart).toHaveBeenCalledWith({targetTemperature: 2, plannedDurationDays: 2, note: null});
  expect(onSavePlan).toHaveBeenCalledTimes(1);
});

it('creates, edits, and deletes journal entries even for a finished brew', async () => {
  const actions = callbacks();
  const finished = {...brew, state: eBrewState.FINISHED, active: false};
  const journalGuidance = guidance({journal: {status: 'loaded', data: [{
    id: 5, finishedBeerId: brew.id, phaseHistoryId: 2, observedAt: '2026-12-11T18:00:00Z', note: 'Diacetylrast erfolgreich.',
    createdAt: '2026-12-11T18:00:00Z', updatedAt: '2026-12-11T18:00:00Z',
  }]}});
  render(<FermentationJournalSection brew={finished} guidance={journalGuidance} pendingIds={[]} writeErrors={{}} {...actions}/>);
  expect(screen.getByText('Diacetylrast erfolgreich.')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', {name: /Beobachtung$/}));
  fireEvent.change(screen.getByLabelText('Datum'), {target: {value: '2026-12-11'}});
  fireEvent.change(screen.getByLabelText('Uhrzeit'), {target: {value: '19:30'}});
  fireEvent.change(screen.getByLabelText('Beobachtung'), {target: {value: 'Bier deutlich klarer.'}});
  fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));
  expect(actions.createJournalEntry).toHaveBeenCalledWith('brew-1', expect.objectContaining({
    observedAt: expect.stringMatching(/^2026-12-11T19:30:00(?:Z|[+-]\d{2}:\d{2})$/), note: 'Bier deutlich klarer.', phaseHistoryId: null,
  }));
  const createDialog = screen.getByRole('dialog');
  fireEvent.click(within(createDialog).getByRole('button', {name: 'Abbrechen'}));
  await waitForElementToBeRemoved(createDialog);

  fireEvent.click(screen.getByRole('button', {name: 'Beobachtung bearbeiten'}));
  fireEvent.change(screen.getByLabelText('Beobachtung'), {target: {value: 'Diacetyl nicht mehr feststellbar.'}});
  fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));
  expect(actions.updateJournalEntry).toHaveBeenCalledWith('brew-1', 5, expect.objectContaining({note: 'Diacetyl nicht mehr feststellbar.', phaseHistoryId: 2}));
  const editDialog = screen.getByRole('dialog');
  fireEvent.click(within(editDialog).getByRole('button', {name: 'Abbrechen'}));
  await waitForElementToBeRemoved(editDialog);

  fireEvent.click(screen.getByRole('button', {name: 'Beobachtung löschen'}));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'Löschen'}));
  expect(actions.deleteJournalEntry).toHaveBeenCalledWith('brew-1', 5);
});

it('does not present unavailable journal endpoints as a successfully empty journal', () => {
  const actions = callbacks();
  render(<FermentationJournalSection brew={brew} guidance={guidance({journal: {status: 'error', error: 'HTTP 404'}})} pendingIds={[]} writeErrors={{}} {...actions}/>);
  expect(screen.getByRole('alert')).toHaveTextContent('nicht verfügbar');
  expect(screen.queryByText('Noch keine Beobachtungen erfasst.')).not.toBeInTheDocument();
  expect(screen.getByRole('button', {name: /Beobachtung$/})).toBeDisabled();
});
