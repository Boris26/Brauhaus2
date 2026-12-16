import {act, fireEvent, render, screen, waitForElementToBeRemoved, within} from '@testing-library/react';
import {FinishedBrewDetailsView as Dashboard} from './FinishedBrewDetails';
import {FermentationSensorControlView} from './FermentationSensorControl';
import {assignedDeviceForBeer} from '../../../../utils/fermentation';
import {eBrewState} from '../../../../enums/eBrewState';
import {FermentationActions} from '../../../../actions/fermentation.actions';
import {fermentationReducer, initialFermentationState} from '../../../../reducers/fermentationReducer';
import {TriggerType} from '../../../../model/FermentationRecipeAction';

const brew: any = {id: 'brew-1', name: 'West Coast IPA', startDate: '2026-09-01', fermentationStartedAt: '2026-09-01T12:00:00+02:00', liters: 20, originalwort: 13.2, residual_extract: null, note: '', active: true, state: eBrewState.FERMENTATION};
const base: any = {brew, details: {measurements: [], actions: [], devices: []}, guidance: {recipe: {status: 'loaded', data: {phases: []}}, plan: {status: 'loaded', data: []}, phases: {status: 'loaded', data: []}, journal: {status: 'loaded', data: []}}, guidancePendingIds: [], guidanceWriteErrors: {}, bubbleActivity: [], bubbleActivityRange: '24h', bubbleActivityLoading: false, activeBrews: [brew], loading: false, saving: false, savingLifecycle: false, startingFermentation: false, completing: [], completeActionErrors: {}, dismissCompleteError: jest.fn(), skipping: [], assigning: [], unassigning: [], updatingDeviceDisplayNames: [], deviceDisplayNameErrors: {}, sensorsByDeviceUid: {}, load: jest.fn(), loadGuidance: jest.fn(), loadBubbleActivity: jest.fn(), save: jest.fn(), complete: jest.fn(), skip: jest.fn(), transition: jest.fn(), startFermentation: jest.fn(), savePlan: jest.fn(), addTemperatureChange: jest.fn(), updatePhaseNote: jest.fn(), createJournalEntry: jest.fn(), updateJournalEntry: jest.fn(), deleteJournalEntry: jest.fn(), assign: jest.fn(), unassign: jest.fn(), updateDeviceDisplayName: jest.fn()};

const FinishedBrewDetailsView = (props: typeof base) => {
  const devices = props.details?.devices ?? [];
  const assignedDevice = assignedDeviceForBeer(devices, props.brew.id);
  return <Dashboard {...props} sensorControl={<FermentationSensorControlView {...props} key={props.brew.id}
    brewId={props.brew.id} brewState={props.brew.state} assignedDevice={assignedDevice} devices={devices}
    gatewayConnected={props.gatewayConnected ?? true} gatewaySnapshotReady={props.gatewaySnapshotReady ?? true}
    assignedGatewayStatus={assignedDevice && props.sensorsByDeviceUid[assignedDevice.deviceUid]}
    freeDeviceStatuses={props.sensorsByDeviceUid} />} />;
};
const openSensor = () => fireEvent.click(within(screen.getByRole('banner')).getByRole('button', {name: /Gärsensor|Sensor|Gärtank|FERM-/}));

it('loads the fermentation aggregate only when it is not already in Redux', () => {
  const load = jest.fn();
  const {rerender} = render(<FinishedBrewDetailsView {...base} details={undefined} load={load} />);
  expect(load).toHaveBeenCalledTimes(1);
  rerender(<FinishedBrewDetailsView {...base} details={{measurements: [], actions: [], devices: []}} load={load} />);
  expect(load).toHaveBeenCalledTimes(1);
});

describe('fermentation measurement dashboard', () => {
  it('waits for the gateway to confirm a new beer assignment before displaying runtime or allowing on-demand', () => {
    const requestTemperature = jest.fn();
    const details = {measurements: [], actions: [], devices: [{deviceUid: 'mine', capabilities: [], activeAssignment: {beerId: 'brew-1'}}]};
    const status = {deviceUid: 'mine', capabilities: ['temperature_request'], status: 'ASSIGNED', beerId: 'previous-brew', measurementState: 'RUNNING', updatedAt: ''};
    const {rerender} = render(<FinishedBrewDetailsView {...base} details={details} sensorsByDeviceUid={{mine: status}} requestTemperature={requestTemperature} temperatureRequests={{}}/>);
    openSensor();
    expect(screen.getAllByText('Zuordnung wird bestätigt').length).toBeGreaterThan(0);
    expect(within(screen.getByRole('dialog', {name: 'Gärsensor'})).queryByText('Aktiv')).not.toBeInTheDocument();
    expect(screen.getByRole('button', {name: 'Temperatur jetzt messen'})).toBeDisabled();
    fireEvent.click(screen.getByRole('button', {name: 'Temperatur jetzt messen'}));
    expect(requestTemperature).not.toHaveBeenCalled();
    rerender(<FinishedBrewDetailsView {...base} details={details} sensorsByDeviceUid={{mine: {...status, beerId: 'brew-1'}}} requestTemperature={requestTemperature} temperatureRequests={{}}/>);
    expect(within(screen.getByRole('dialog', {name: 'Gärsensor'})).getByText('Aktiv')).toBeInTheDocument();
    expect(screen.getByRole('button', {name: 'Temperatur jetzt messen'})).toBeEnabled();
    rerender(<FinishedBrewDetailsView {...base} details={details} sensorsByDeviceUid={{mine: {...status, beerId: undefined}}} requestTemperature={requestTemperature} temperatureRequests={{}}/>);
    expect(screen.getByRole('button', {name: 'Temperatur jetzt messen'})).toBeEnabled();
  });
  it.each([eBrewState.WAITING_FOR_FERMENTATION, eBrewState.FERMENTATION, eBrewState.DIACETYL_REST, eBrewState.COLD_CRASH])('offers an on-demand temperature request in %s even while idle', state => {
    const requestTemperature = jest.fn();
    const details = {measurements: [], actions: [], devices: [{deviceUid: 'mine', capabilities: ['temperature_request'], activeAssignment: {beerId: 'brew-1'}}]};
    render(<FinishedBrewDetailsView {...base} brew={{...brew, state}} details={details} gatewayConnected gatewaySnapshotReady sensorsByDeviceUid={{mine: {deviceUid: 'mine', status: 'ASSIGNED', measurementState: 'IDLE', updatedAt: ''}}} requestTemperature={requestTemperature} temperatureRequests={{}} />);
    openSensor();
    const button = screen.getByRole('button', {name: 'Temperatur jetzt messen'});
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('title', 'Temperatur jetzt messen');
    fireEvent.click(button);
    expect(requestTemperature).toHaveBeenCalledWith('brew-1', 'mine');
  });

  it('hides unsupported sensors and disables supported disconnected or ineligible sensors', () => {
    const device = {deviceUid: 'mine', capabilities: ['temperature_request'], activeAssignment: {beerId: 'brew-1'}};
    const details = {measurements: [], actions: [], devices: [device]};
    const gateway = {mine: {deviceUid: 'mine', status: 'ASSIGNED', updatedAt: ''}};
    const {rerender} = render(<FinishedBrewDetailsView {...base} details={{...details, devices: [{...device, capabilities: []}]}} gatewayConnected sensorsByDeviceUid={gateway} />);
    openSensor();
    expect(screen.queryByRole('button', {name: 'Temperatur jetzt messen'})).not.toBeInTheDocument();
    rerender(<FinishedBrewDetailsView {...base} details={{...details, devices: [{deviceUid: 'mine', activeAssignment: {beerId: 'brew-1'}}]}} gatewayConnected sensorsByDeviceUid={gateway} />);
    expect(screen.queryByRole('button', {name: 'Temperatur jetzt messen'})).not.toBeInTheDocument();
    rerender(<FinishedBrewDetailsView {...base} details={details} gatewayConnected={false} sensorsByDeviceUid={gateway} />);
    expect(screen.getByRole('button', {name: 'Temperatur jetzt messen'})).toBeDisabled();
    rerender(<FinishedBrewDetailsView {...base} details={details} gatewayConnected gatewaySnapshotReady={false} sensorsByDeviceUid={gateway} />);
    expect(screen.getByRole('button', {name: 'Temperatur jetzt messen'})).toBeDisabled();
    rerender(<FinishedBrewDetailsView {...base} details={details} gatewayConnected gatewaySnapshotReady sensorsByDeviceUid={{mine: {...gateway.mine, status: 'DISCONNECTED'}}} />);
    expect(screen.getByRole('button', {name: 'Temperatur jetzt messen'})).toBeDisabled();
    rerender(<FinishedBrewDetailsView {...base} details={details} gatewayConnected gatewaySnapshotReady sensorsByDeviceUid={{}} />);
    expect(screen.getByRole('button', {name: 'Temperatur jetzt messen'})).toBeDisabled();
    rerender(<FinishedBrewDetailsView {...base} brew={{...brew, state: eBrewState.MATURATION}} details={details} gatewayConnected gatewaySnapshotReady sensorsByDeviceUid={gateway} />);
    expect(screen.getByRole('button', {name: 'Temperatur jetzt messen'})).toBeDisabled();
    rerender(<FinishedBrewDetailsView {...base} details={{...details, devices: []}} gatewayConnected sensorsByDeviceUid={gateway} />);
    expect(screen.queryByRole('button', {name: 'Temperatur jetzt messen'})).not.toBeInTheDocument();
  });

  it('renders pending, retryable errors and updated values without remounting the chart or changing brew state', () => {
    const device = {deviceUid: 'mine', capabilities: ['temperature_request'], activeAssignment: {beerId: 'brew-1'}};
    const details = {measurements: [{id: 'old', finishedBeerId: 'brew-1', measuredAt: '2026-09-01T10:00:00Z', source: 'SENSOR' as const, beerTemperatureC: 18}], actions: [], devices: [device]};
    const gateway = {mine: {deviceUid: 'mine', status: 'ASSIGNED', measurementState: 'IDLE', updatedAt: ''}};
    const requestTemperature = jest.fn();
    const transition = jest.fn();
    const props = {...base, details, gatewayConnected: true, gatewaySnapshotReady: true, sensorsByDeviceUid: gateway, requestTemperature, transition};
    const {rerender} = render(<FinishedBrewDetailsView {...props} temperatureRequests={{}} />);
    openSensor();
    const chart = screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato', hidden: true});
    rerender(<FinishedBrewDetailsView {...props} temperatureRequests={{'brew-1': 'mine'}} />);
    expect(screen.getByRole('button', {name: 'Temperatur jetzt messen'})).toBeDisabled();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    rerender(<FinishedBrewDetailsView {...props} temperatureRequests={{}} temperatureRequestError="Die Temperaturmessung hat zu lange gedauert." />);
    expect(screen.getByRole('alert')).toHaveTextContent('Die Temperaturmessung hat zu lange gedauert.');
    expect(screen.getByRole('button', {name: 'Temperatur jetzt messen'})).toBeEnabled();
    const updated = {...details, measurements: [...details.measurements, {id: 'new', finishedBeerId: 'brew-1', measuredAt: '2026-09-02T10:00:00Z', source: 'SENSOR' as const, beerTemperatureC: 20.1, ambientTemperatureC: 19.2}]};
    rerender(<FinishedBrewDetailsView {...props} details={updated} temperatureRequests={{}} />);
    expect(screen.getByText('20,1 °C')).toBeInTheDocument();
    expect(screen.getByText('19,2 °C')).toBeInTheDocument();
    expect(screen.getByText('Letzte Messung').parentElement).toHaveTextContent('02.09.26');
    expect(screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato', hidden: true})).toBe(chart);
    expect(transition).not.toHaveBeenCalled();
    expect(brew.state).toBe(eBrewState.FERMENTATION);
  });

  it('shows measurement loading only before details exist', () => {
    const {rerender} = render(<FinishedBrewDetailsView {...base} details={undefined} loading />);
    expect(screen.getByText('Messdaten werden geladen …')).toHaveAttribute('role', 'status');

    rerender(<FinishedBrewDetailsView {...base} loading />);
    expect(screen.queryByText('Messdaten werden geladen …')).not.toBeInTheDocument();
    expect(screen.getByText('Biertemperatur')).toBeInTheDocument();
  });

  it('keeps the temperature chart mounted during a background refresh', () => {
    const details: any = {measurements: [{id: 'm1', finishedBeerId: 'brew-1', measuredAt: '2026-09-02T18:00:00Z', beerTemperatureC: 18.1, source: 'SENSOR'}], actions: [], devices: []};
    const {rerender} = render(<FinishedBrewDetailsView {...base} details={details} />);
    const chart = screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato'});

    rerender(<FinishedBrewDetailsView {...base} details={details} loading />);

    expect(screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato'})).toBe(chart);
    expect(screen.queryByText('Messdaten werden geladen …')).not.toBeInTheDocument();
  });

  it('keeps the existing charts mounted when only phase guidance changes', () => {
    const emptyGuidance: any = {
      recipe: {status: 'loaded', data: {phases: []}}, plan: {status: 'loaded', data: []},
      phases: {status: 'loaded', data: []}, journal: {status: 'loaded', data: []},
    };
    const guidanceProps = {savePlan: jest.fn(), addTemperatureChange: jest.fn(), updatePhaseNote: jest.fn(), createJournalEntry: jest.fn(), updateJournalEntry: jest.fn(), deleteJournalEntry: jest.fn()};
    const chartDetails: any = {measurements: [{id: 'm1', finishedBeerId: 'brew-1', measuredAt: '2026-09-02T18:00:00Z', beerTemperatureC: 18.1, source: 'SENSOR'}], actions: [], devices: []};
    const {rerender} = render(<FinishedBrewDetailsView {...base} {...guidanceProps} details={chartDetails} guidance={emptyGuidance}/>);
    const chart = screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato'});
    const updatedGuidance = {...emptyGuidance, phases: {status: 'loaded', data: [{
      id: 1, finishedBeerId: 'brew-1', state: 'FERMENTATION', startedAt: '2026-09-01T10:00:00Z', endedAt: null,
      targetTemperature: 18, plannedDurationDays: 7, actualDurationSeconds: null, note: null, temperatureChanges: [],
    }]}};

    rerender(<FinishedBrewDetailsView {...base} {...guidanceProps} details={chartDetails} guidance={updatedGuidance}/>);

    expect(screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato'})).toBe(chart);
    expect(screen.getByLabelText('Gärphasen')).toHaveTextContent('Aktiv');
  });

  it('moves full histories and measurement entry to the separate measurements view', async () => {
    const save = jest.fn(); const closeMeasurements = jest.fn();
    render(<FinishedBrewDetailsView {...base} save={save} closeMeasurements={closeMeasurements} />);

    expect(screen.getByText('Messdaten · West Coast IPA')).toBeInTheDocument();
    expect(screen.getByText('Aktueller Zustand')).toBeInTheDocument();
    expect(screen.getByText('Messwertverlauf')).toBeInTheDocument();
    expect(screen.getByText('Gäraktivität')).toBeInTheDocument();
    expect(screen.getByText('Keine Gäraktivitätsdaten im gewählten Zeitraum.')).toBeInTheDocument();
    expect(screen.queryByText('Messhistorie')).not.toBeInTheDocument();
    expect(screen.queryByText('Gärsensor-Messungen')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Neue Messung')); fireEvent.click(screen.getByText('Speichern'));
    expect(screen.getByText('Mindestens eine Temperatur oder Plato ist erforderlich.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Datum / Uhrzeit'), {target: {value: '2026-09-04T18:30'}});
    fireEvent.change(screen.getByLabelText('Biertemperatur °C'), {target: {value: '18.3'}});
    fireEvent.click(screen.getByText('Speichern'));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({finishedBeerId: 'brew-1', beerTemperatureC: 18.3, ambientTemperatureC: undefined, plato: undefined, measuredAt: expect.stringContaining('2026-09-04')}));
    fireEvent.change(screen.getByLabelText('Biertemperatur °C'), {target: {value: ''}});
    fireEvent.change(screen.getByLabelText('Außentemperatur °C'), {target: {value: '17.2'}});
    fireEvent.click(screen.getByText('Speichern'));
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({beerTemperatureC: undefined, ambientTemperatureC: 17.2, plato: undefined}));
    fireEvent.click(screen.getByRole('button', {name: 'Abbrechen'}));
    const back = await screen.findByRole('button', {name: 'Zur Übersicht'});
    expect(back).toHaveClass('brauhaus-button-secondary');
    fireEvent.click(back);
    expect(closeMeasurements).toHaveBeenCalledTimes(1);
  });

  it('keeps measurement entry visible but disabled in MATURATION', () => {
    const state = eBrewState.MATURATION;
    render(<FinishedBrewDetailsView {...base} brew={{...brew, state}} />);

    expect(screen.getByRole('button', {name: 'Neue Messung'})).toBeDisabled();
    expect(screen.getByRole('button', {name: 'Neue Messung'})).toHaveAttribute('title', 'Messungen können nur während der Gärung erfasst werden.');
  });

  it('opens the non-finished journal in a dialog without remounting charts and supports editing', () => {
    const updateJournalEntry = jest.fn();
    const entry = {id: 5, finishedBeerId: brew.id, phaseHistoryId: null, observedAt: '2026-09-02T18:00:00Z', note: 'Mostprobe'};
    const guidance = {...base.guidance, journal: {status: 'loaded' as const, data: [entry]}};
    const details = {measurements: [{id: 'm1', finishedBeerId: brew.id, measuredAt: '2026-09-02T18:00:00Z', source: 'SENSOR' as const, beerTemperatureC: 18}], actions: [], devices: []};
    const {container} = render(<FinishedBrewDetailsView {...base} details={details} guidance={guidance} updateJournalEntry={updateJournalEntry}/>);
    const chart = screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato'});

    expect(screen.queryByText('Mostprobe')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Tagebuch'}));
    const journalDialog = screen.getByRole('dialog', {name: 'Tagebuch'});
    expect(within(journalDialog).getByText('Mostprobe')).toBeInTheDocument();
    fireEvent.click(within(journalDialog).getByRole('button', {name: 'Beobachtung bearbeiten'}));
    fireEvent.change(screen.getByLabelText('Beobachtung'), {target: {value: 'Schaum stabil.'}});
    fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));

    expect(updateJournalEntry).toHaveBeenCalledWith('brew-1', 5, expect.objectContaining({note: 'Schaum stabil.'}));
    expect(container.querySelector('[role="img"][aria-label="Zeitlicher Verlauf von Temperatur und Plato"]')).toBe(chart);
  });

  it('renders FINISHED as a historical view without operational actions or sensor controls', () => {
    const updatePhaseNote = jest.fn();
    const updateJournalEntry = jest.fn();
    const finishedBrew = {...brew, state: eBrewState.FINISHED, active: false};
    const details = {
      measurements: [{id: 'm1', finishedBeerId: brew.id, measuredAt: '2026-09-02T18:00:00Z', source: 'SENSOR' as const, beerTemperatureC: 18}],
      actions: [{actionId: 'a1', status: 'PENDING' as const, due: true, sourceType: 'DRY_HOP' as const, triggerType: TriggerType.MANUAL, name: 'Citra', amount: 80, unit: 'GRAMS'}],
      devices: [{deviceUid: 'sensor-1', capabilities: ['temperature_request'], activeAssignment: {beerId: brew.id}}],
    };
    const history = {id: 7, finishedBeerId: brew.id, state: 'FERMENTATION' as const, startedAt: '2026-09-01T10:00:00Z', endedAt: null, targetTemperature: 18, plannedDurationDays: 7, actualDurationSeconds: null, note: null, temperatureChanges: []};
    const entry = {id: 8, finishedBeerId: brew.id, phaseHistoryId: 7, observedAt: '2026-09-02T18:00:00Z', note: 'Historische Beobachtung'};
    const guidance = {...base.guidance, phases: {status: 'loaded' as const, data: [history]}, journal: {status: 'loaded' as const, data: [entry]}};
    render(<FinishedBrewDetailsView {...base} brew={finishedBrew} details={details} guidance={guidance} updatePhaseNote={updatePhaseNote} updateJournalEntry={updateJournalEntry}/>);

    expect(screen.getByText('Historische Beobachtung')).toBeInTheDocument();
    expect(screen.getByRole('heading', {name: 'Historische Gärungsaktionen'})).toBeInTheDocument();
    expect(screen.getByRole('button', {name: /Citra · 80 g/})).toBeInTheDocument();
    expect(screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato'})).toBeInTheDocument();
    expect(screen.queryByRole('heading', {name: 'Gärsensor'})).not.toBeInTheDocument();
    expect(screen.queryByRole('button', {name: 'Tagebuch'})).not.toBeInTheDocument();
    expect(screen.queryByRole('button', {name: 'Neue Messung'})).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', {name: 'Gärphase wechseln'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: /Citra · 80 g/}));
    const historicalAction = screen.getByRole('dialog', {name: 'Citra'});
    expect(within(historicalAction).queryByRole('button', {name: 'Zugabe bestätigen'})).not.toBeInTheDocument();
    expect(within(historicalAction).queryByRole('button', {name: 'Überspringen'})).not.toBeInTheDocument();
    fireEvent.click(within(historicalAction).getByRole('button', {name: 'Schließen'}));
    expect(screen.queryByRole('button', {name: 'Überspringen'})).not.toBeInTheDocument();

    fireEvent.click(within(screen.getByLabelText('Gärphasen')).getByRole('button', {name: /Hauptgärung/}));
    const phaseDialog = screen.getByRole('dialog', {name: 'Hauptgärung'});
    expect(within(phaseDialog).queryByLabelText('Neue Solltemperatur °C')).not.toBeInTheDocument();
    expect(within(phaseDialog).queryByRole('button', {name: 'Plan bearbeiten'})).not.toBeInTheDocument();
    fireEvent.change(within(phaseDialog).getByLabelText('Phasenkommentar'), {target: {value: 'Historisch ergänzt'}});
    fireEvent.click(within(phaseDialog).getByRole('button', {name: /Kommentar speichern/}));
    expect(updatePhaseNote).toHaveBeenCalledWith('brew-1', 7, 'Historisch ergänzt');
    fireEvent.click(within(phaseDialog).getByRole('button', {name: 'Schließen'}));

    fireEvent.click(screen.getByRole('button', {name: 'Beobachtung bearbeiten'}));
    fireEvent.change(screen.getByLabelText('Beobachtung'), {target: {value: 'Journal bearbeitet'}});
    fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));
    expect(updateJournalEntry).toHaveBeenCalledWith('brew-1', 8, expect.objectContaining({note: 'Journal bearbeitet'}));
  });

  it('places full-width actions between guidance and the existing charts', () => {
    const details: any = {
      measurements: [
        {id: 'm1', finishedBeerId: 'brew-1', measuredAt: '2026-09-02T18:00:00Z', beerTemperatureC: 18.1, ambientTemperatureC: 17.4, plato: 7.2, source: 'MANUAL'},
        {id: 'm2', finishedBeerId: 'brew-1', measuredAt: '2026-09-04T18:00:00Z', beerTemperatureC: 18.3, ambientTemperatureC: 17.6, plato: 4.2, source: 'SENSOR'},
      ],
      actions: [{actionId: 'a', status: 'PENDING', due: true, sourceType: 'DRY_HOP', name: 'Citra', amount: 80, unit: 'GRAMS'}],
      devices: [{deviceUid: 'mine', deviceName: 'Sensor Keller', activeAssignment: {beerId: 'brew-1'}}],
          };
    const bubbleActivity: any[] = [{deviceId: 'mine', sequence: 1, bubbleCount: 4, windowSeconds: 60, averagePressureDeltaPa: 2, windowEndedAt: '2026-09-04T18:00:00Z'}];
    const {container} = render(<FinishedBrewDetailsView {...base} brew={{...brew, brewValues: JSON.stringify({groupedData: {}})}} details={details} bubbleActivity={bubbleActivity} />);

    const currentValues = container.querySelector('.fermentation-current-grid') as HTMLElement;
    expect(currentValues.children).toHaveLength(4);
    expect(screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato'})).toBeInTheDocument();
    expect(screen.getByRole('img', {name: /Zeitlicher Verlauf der Gäraktivität/})).toBeInTheDocument();

    const actions = screen.getByRole('region', {name: 'Gärungsaktionen'});
    expect(screen.getByRole('region', {name: 'Gärführung'}).nextElementSibling).toBe(actions);
    expect(actions.nextElementSibling).toContainElement(screen.getByRole('heading', {name: 'Messwertverlauf'}));
    expect(actions.compareDocumentPosition(screen.getByRole('heading', {name: 'Messwertverlauf'})) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(actions).queryByText('Auslöser')).not.toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByRole('button', {name: /Sensor Keller/})).toBeInTheDocument();
    expect(screen.getByRole('heading', {name: 'Analyse des Brauprozesses'})).toBeInTheDocument();
  });

  it.each([
    ['RUNNING', 'Aktiv', 'is-connected'],
    ['PAUSED', 'Pausiert', 'is-paused'],
    ['IDLE', 'Bereit', 'is-connected'],
  ])('shows assigned %s measurement runtime independently from connectivity', (measurementState, label, cssClass) => {
    const details = {measurements: [], actions: [], devices: [
      {deviceUid: 'mine', deviceName: 'Sensor Keller', activeAssignment: {beerId: 'brew-1'}},
    ]};
    render(<FinishedBrewDetailsView {...base} details={details} sensorsByDeviceUid={{mine: {
      deviceUid: 'mine', status: 'ASSIGNED', beerId: 'brew-1', measurementState, updatedAt: new Date().toISOString(),
    }}} />);
    const sensor = within(screen.getByRole('banner')).getByRole('button', {name: /Sensor Keller Verbunden/});
    expect(sensor).toHaveClass(cssClass);
    openSensor();
    const dialog = screen.getByRole('dialog', {name: 'Gärsensor'});
    expect(within(dialog).getByText('Verbindung').nextSibling).toHaveTextContent('Verbunden');
    expect(within(dialog).getByText('Messung').nextSibling).toHaveTextContent(label);
  });

  it('ignores cached status during gateway loss and until a new snapshot', () => {
    const details = {measurements: [], actions: [], devices: [
      {deviceUid: 'mine', deviceName: 'Sensor Keller', status: 'ONLINE', activeAssignment: {beerId: 'brew-1'}},
    ]};
    const sensorsByDeviceUid = {mine: {deviceUid: 'mine', status: 'ASSIGNED', measurementState: 'PAUSED', updatedAt: ''}};
    const props = {...base, details, sensorsByDeviceUid};
    const {rerender} = render(<FinishedBrewDetailsView {...props} gatewayConnected={false} />);
    expect(screen.getByRole('button', {name: /Sensor Keller Gateway nicht erreichbar/})).toHaveClass('is-disconnected');

    rerender(<FinishedBrewDetailsView {...props} gatewayConnected gatewaySnapshotReady={false} />);
    expect(screen.getByRole('button', {name: /Sensor Keller Unbekannt/})).toHaveClass('is-unknown');

    rerender(<FinishedBrewDetailsView {...props} gatewayConnected gatewaySnapshotReady sensorsByDeviceUid={{}} />);
    expect(screen.getByRole('button', {name: /Sensor Keller Unbekannt/})).toHaveClass('is-unknown');
    openSensor();
    expect(screen.getByText('Messung').nextSibling).toHaveTextContent('Unbekannt');
  });

  it('uses backend assignments, offers only free devices and dispatches assignment', () => {
    const assign = jest.fn();
    const details: any = {measurements: [], actions: [], devices: [
      {deviceUid: 'other', deviceName: 'Sensor Fremdbier', activeAssignment: {beerId: 'brew-2'}, lastSeenAt: new Date().toISOString()},
      {deviceUid: 'free', deviceName: 'Sensor Keller', activeAssignment: null},
    ]};
    render(<FinishedBrewDetailsView {...base} details={details} assign={assign} sensorsByDeviceUid={{other: {deviceUid: 'other', status: 'ASSIGNED', beerId: 'brew-1', updatedAt: new Date().toISOString()}, free: {deviceUid: 'free', status: 'REGISTERED', updatedAt: new Date().toISOString()}}} />);
    openSensor();
    expect(screen.getByText('Kein Sensor zugeordnet.')).toBeInTheDocument();
    expect(screen.getByRole('option', {name: 'Sensor Keller · Verbunden'})).toBeInTheDocument();
    expect(screen.queryByRole('option', {name: /Sensor Fremdbier/})).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Sensor auswählen'), {target: {value: 'free'}});
    fireEvent.click(screen.getByRole('button', {name: 'Sensor zuweisen'}));
    expect(assign).toHaveBeenCalledWith('free', 'brew-1');
  });

  it('shows only the assigned sensor online status and confirms separation', async () => {
    const unassign = jest.fn();
    const details: any = {measurements: [], actions: [], devices: [
      {deviceUid: 'mine', deviceName: 'Sensor Keller', activeAssignment: {beerId: 'brew-1', assignedAt: '2026-09-13T15:20:00Z'}},
      {deviceUid: 'free', deviceName: 'Freier Sensor', activeAssignment: null},
    ]};
    const {rerender} = render(<FinishedBrewDetailsView {...base} details={details} unassign={unassign} sensorsByDeviceUid={{mine: {deviceUid: 'mine', status: 'DISCONNECTED', updatedAt: ''}, free: {deviceUid: 'free', status: 'REGISTERED', updatedAt: ''}}} />);
    openSensor();
    expect(screen.getByText('Verbindung').nextSibling).toHaveTextContent('Nicht erreichbar');
    fireEvent.click(screen.getByRole('button', {name: 'Sensor trennen'}));
    const dialog = screen.getByRole('dialog', {name: 'Sensor trennen?'});
    expect(dialog).toHaveTextContent(/Bereits gespeicherte Messwerte bleiben erhalten/);
    fireEvent.click(within(dialog).getByRole('button', {name: 'Abbrechen'}));
    await waitForElementToBeRemoved(dialog);
    expect(unassign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: 'Sensor trennen'}));
    const confirmation = screen.getByRole('dialog', {name: 'Sensor trennen?'});
    fireEvent.click(within(confirmation).getByRole('button', {name: 'Sensor trennen'}));
    await waitForElementToBeRemoved(confirmation);
    expect(unassign).toHaveBeenCalledWith('mine', 'brew-1');
    rerender(<FinishedBrewDetailsView {...base} details={details} unassign={unassign} unassigning={['mine']} />);
    expect(screen.getByRole('button', {name: 'Wird getrennt …'})).toBeDisabled();
  });

  it.each([undefined, null])('shows unknown firmware for an assigned sensor with version %s', firmwareVersion => {
    const details = {measurements: [], actions: [], devices: [{deviceUid: 'mine', firmwareVersion, activeAssignment: {beerId: 'brew-1'}}]};
    render(<FinishedBrewDetailsView {...base} details={details} />);
    openSensor();
    expect(screen.getByText('Firmwareversion').nextSibling).toHaveTextContent('Unbekannt');
  });

  it('shows the assigned sensor firmware and updates it when devices are refreshed', () => {
    const devices = [
      {deviceUid: 'mine', firmwareVersion: '1.2.3', activeAssignment: {beerId: 'brew-1'}},
      {deviceUid: 'other', firmwareVersion: '2.0.0', activeAssignment: {beerId: 'brew-2'}},
    ];
    const loaded = fermentationReducer(initialFermentationState, FermentationActions.loadSuccess('brew-1', {measurements: [], actions: [], devices}));
    const {rerender} = render(<FinishedBrewDetailsView {...base} details={loaded.byBrewId['brew-1']} />);
    openSensor();
    expect(screen.getByText('Firmwareversion').nextSibling).toHaveTextContent('1.2.3');
    expect(screen.queryByText('2.0.0')).not.toBeInTheDocument();

    const refreshed = fermentationReducer(loaded, FermentationActions.refreshDevicesSuccess([
      {...devices[0], firmwareVersion: '1.2.4'}, devices[1],
    ]));
    rerender(<FinishedBrewDetailsView {...base} details={refreshed.byBrewId['brew-1']} />);
    expect(screen.getByText('Firmwareversion').nextSibling).toHaveTextContent('1.2.4');
    expect(screen.queryByText('1.2.3')).not.toBeInTheDocument();

    rerender(<FinishedBrewDetailsView {...base} brew={{...brew, id: 'brew-2'}} details={refreshed.byBrewId['brew-1']} />);
    openSensor();
    expect(screen.getByText('Firmwareversion').nextSibling).toHaveTextContent('2.0.0');
  });

  it('edits and resets the sensor alias inline without exposing its device UID', () => {
    const updateDeviceDisplayName = jest.fn();
    const deviceUid = '307528d6-76af-4616-a0c1-568e471ff77e';
    const details: any = {measurements: [], actions: [], devices: [
      {deviceUid, deviceName: 'FERM-1FF77E', displayName: 'Gärtank Garage', activeAssignment: {beerId: 'brew-1', assignedAt: '2026-09-13T15:20:00Z'}},
    ]};
    render(<FinishedBrewDetailsView {...base} details={details} updateDeviceDisplayName={updateDeviceDisplayName} sensorsByDeviceUid={{[deviceUid]: {deviceUid, status: 'ASSIGNED', beerId: 'brew-1', updatedAt: new Date().toISOString()}}} />);
    openSensor();

    expect(within(screen.getByRole('dialog', {name: 'Gärsensor'})).getByText('Gärtank Garage')).toBeInTheDocument();
    expect(screen.queryByText('FERM-1FF77E')).not.toBeInTheDocument();
    expect(screen.queryByText(deviceUid)).not.toBeInTheDocument();
    expect(screen.getByText('Verbindung').nextSibling).toHaveTextContent('Verbunden');
    expect(screen.getByText('Zugeordnet seit')).toBeInTheDocument();
    const edit = screen.getByRole('button', {name: 'Sensor-Alias bearbeiten'});

    fireEvent.click(edit);
    const input = screen.getByRole('textbox', {name: 'Sensor-Alias'});
    expect(input).toHaveValue('Gärtank Garage');
    expect(input).toHaveFocus();
    fireEvent.keyDown(input, {key: 'Escape'});
    expect(screen.queryByRole('textbox', {name: 'Sensor-Alias'})).not.toBeInTheDocument();
    expect(updateDeviceDisplayName).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', {name: 'Sensor-Alias bearbeiten'}));
    fireEvent.change(screen.getByRole('textbox', {name: 'Sensor-Alias'}), {target: {value: '   '}});
    fireEvent.keyDown(screen.getByRole('textbox', {name: 'Sensor-Alias'}), {key: 'Enter'});
    expect(screen.getByRole('alert')).toHaveTextContent('Bitte einen Sensornamen eingeben.');
    expect(updateDeviceDisplayName).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox', {name: 'Sensor-Alias'}), {target: {value: ' Gärtank Garage '}});
    fireEvent.click(screen.getByRole('button', {name: 'Sensor-Alias speichern'}));
    expect(updateDeviceDisplayName).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox', {name: 'Sensor-Alias'})).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', {name: 'Sensor-Alias bearbeiten'}));
    fireEvent.change(screen.getByRole('textbox', {name: 'Sensor-Alias'}), {target: {value: ' Sensor Keller '}});
    fireEvent.click(screen.getByRole('button', {name: 'Sensor-Alias speichern'}));
    expect(updateDeviceDisplayName).toHaveBeenCalledWith(deviceUid, 'brew-1', 'Sensor Keller');
    fireEvent.click(screen.getByRole('button', {name: 'Technischen Namen verwenden'}));
    expect(updateDeviceDisplayName).toHaveBeenLastCalledWith(deviceUid, 'brew-1', null);
  });

  it('prefills the technical name when no alias exists and keeps editing open on save errors', () => {
    const details: any = {measurements: [], actions: [], devices: [{deviceUid: 'mine', deviceName: 'FERM-01', displayName: null, activeAssignment: {beerId: 'brew-1'}}]};
    const {rerender} = render(<FinishedBrewDetailsView {...base} details={details} />);
    openSensor();
    fireEvent.click(screen.getByRole('button', {name: 'Sensor-Alias bearbeiten'}));
    expect(screen.getByRole('textbox', {name: 'Sensor-Alias'})).toHaveValue('FERM-01');
    rerender(<FinishedBrewDetailsView {...base} details={details} deviceDisplayNameErrors={{mine: 'Sensor-Alias konnte nicht gespeichert werden.'}} />);
    expect(screen.getByRole('textbox', {name: 'Sensor-Alias'})).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Sensor-Alias konnte nicht gespeichert werden.');
  });

  it.each([eBrewState.MATURATION, eBrewState.FINISHED])('does not offer new assignments in %s', state => {
    const details: any = {measurements: [], actions: [], devices: [{deviceUid: 'free', deviceName: 'Frei', activeAssignment: null}]};
    render(<FinishedBrewDetailsView {...base} brew={{...brew, state}} details={details} />);
    if (state === eBrewState.MATURATION) openSensor();
    expect(screen.queryByLabelText('Sensor auswählen')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', {name: 'Sensor zuweisen'})).not.toBeInTheDocument();
  });

  it.each([eBrewState.DIACETYL_REST, eBrewState.COLD_CRASH])('allows manual measurement and sensor assignment in %s', state => {
    const details: any = {measurements: [], actions: [], devices: [{deviceUid: 'free', deviceName: 'Frei', activeAssignment: null}]};
    const assign = jest.fn();
    render(<FinishedBrewDetailsView {...base} brew={{...brew, state}} details={details} assign={assign} />);
    expect(screen.getByRole('button', {name: 'Neue Messung'})).toBeEnabled();
    openSensor();
    fireEvent.change(screen.getByLabelText('Sensor auswählen'), {target: {value: 'free'}});
    fireEvent.click(screen.getByRole('button', {name: 'Sensor zuweisen'}));
    expect(assign).toHaveBeenCalledWith('free', 'brew-1');
  });

  it('reports when no free sensor is available and preserves request-specific errors', () => {
    const details: any = {measurements: [], actions: [], devices: [{deviceUid: 'other', deviceName: 'Belegt', activeAssignment: {beerId: 'brew-2'}}]};
    render(<FinishedBrewDetailsView {...base} details={details} assignmentError="HTTP 409" />);
    openSensor();
    expect(screen.getByText('Kein freier Sensor verfügbar.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Der Sensor konnte nicht zugeordnet werden. HTTP 409');
  });

  it('keeps the common activity time axis mounted while initially loading', () => {
    const loadBubbleActivity = jest.fn();
    render(<FinishedBrewDetailsView {...base} loadBubbleActivity={loadBubbleActivity} bubbleActivityLoading />);
    expect(loadBubbleActivity).toHaveBeenCalledWith('brew-1', '6h');
    expect(screen.getByText('Gäraktivität wird geladen …')).toBeInTheDocument();
    expect(screen.getByRole('img', {name: /Zeitlicher Verlauf der Gäraktivität/})).toBeInTheDocument();
  });

  it.each([
    [eBrewState.FERMENTATION, '6h', '6 h'],
    [eBrewState.DIACETYL_REST, '6h', '6 h'],
    [eBrewState.COLD_CRASH, '6h', '6 h'],
    [eBrewState.MATURATION, '6h', '6 h'],
    [eBrewState.FINISHED, '6h', '6 h'],
  ])('initializes both chart ranges for %s', (state, range, label) => {
    const loadBubbleActivity = jest.fn();
    render(<FinishedBrewDetailsView {...base} brew={{...brew, state}} loadBubbleActivity={loadBubbleActivity} bubbleActivityRange={range as any} />);

    expect(loadBubbleActivity).toHaveBeenCalledWith('brew-1', range);
    expect(screen.getAllByRole('button', {name: label}).every(button => button.getAttribute('aria-pressed') === 'true')).toBe(true);
  });

  it('changes each range independently and filters pressure without any history request', () => {
    const loadBubbleActivity = jest.fn();
    const load = jest.fn();
    render(<FinishedBrewDetailsView {...base} load={load} loadBubbleActivity={loadBubbleActivity}/>);
    const temperature = screen.getByRole('group', {name: 'Zeitraum des Temperaturverlaufs'});
    const activity = screen.getByRole('group', {name: 'Zeitraum der Gäraktivität'});
    const initialLoads = load.mock.calls.length;
    fireEvent.click(within(temperature).getByText('7 Tage'));
    expect(within(activity).getByText('6 h')).toHaveAttribute('aria-pressed', 'true');
    expect(loadBubbleActivity).toHaveBeenCalledTimes(1);
    fireEvent.click(within(activity).getByText('24 h'));
    expect(within(temperature).getByText('7 Tage')).toHaveAttribute('aria-pressed', 'true');
    expect(loadBubbleActivity).toHaveBeenLastCalledWith('brew-1', '24h');
    fireEvent.click(screen.getByRole('button', {name: 'Ungeglättet'}));
    expect(screen.getByRole('button', {name: 'Ungeglättet'})).toHaveAttribute('aria-pressed', 'true');
    expect(loadBubbleActivity).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledTimes(initialLoads);
  });

  it('preserves the mounted chart and selected range on phase changes', () => {
    const loadBubbleActivity = jest.fn();
    const details: any = {measurements: [{id: 'm1', finishedBeerId: 'brew-1', measuredAt: '2026-09-02T18:00:00Z', beerTemperatureC: 18.1, source: 'SENSOR'}], actions: [], devices: []};
    const {rerender} = render(<FinishedBrewDetailsView {...base} details={details} loadBubbleActivity={loadBubbleActivity} />);
    const chart = screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato'});
    fireEvent.click(within(screen.getByRole('group', {name: 'Zeitraum der Gäraktivität'})).getByText('7 Tage'));
    rerender(<FinishedBrewDetailsView {...base} brew={{...brew, state: eBrewState.MATURATION}} details={details} loadBubbleActivity={loadBubbleActivity} />);
    expect(screen.getByRole('img', {name: 'Zeitlicher Verlauf von Temperatur und Plato'})).toBe(chart);
    expect(within(screen.getByRole('group', {name: 'Zeitraum der Gäraktivität'})).getByText('7 Tage')).toHaveAttribute('aria-pressed', 'true');
    expect(loadBubbleActivity).toHaveBeenCalledTimes(2);
  });

  it('keeps existing bubble activity mounted while loading another range', () => {
    const loadBubbleActivity = jest.fn();
    const activity: any[] = [{deviceId: 'sensor', sequence: 1, bubbleCount: 4, windowSeconds: 60, windowEndedAt: '2026-09-04T18:00:00Z'}];
    const {rerender} = render(<FinishedBrewDetailsView {...base} loadBubbleActivity={loadBubbleActivity} bubbleActivity={activity} />);
    const chart = screen.getByRole('img', {name: /Zeitlicher Verlauf der Gäraktivität/});

    fireEvent.click(within(screen.getByRole('group', {name: 'Zeitraum der Gäraktivität'})).getByText('24 h'));
    expect(loadBubbleActivity).toHaveBeenCalledWith('brew-1', '24h');
    rerender(<FinishedBrewDetailsView {...base} loadBubbleActivity={loadBubbleActivity} bubbleActivity={activity} bubbleActivityRange="24h" bubbleActivityLoading />);
    expect(loadBubbleActivity).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('img', {name: /Zeitlicher Verlauf der Gäraktivität/})).toBe(chart);
    expect(screen.getByRole('status')).toHaveTextContent('Aktualisiere …');

    for (const [label, range] of [['7 Tage', '7d'], ['Alles', 'all']]) {
      fireEvent.click(within(screen.getByRole('group', {name: 'Zeitraum der Gäraktivität'})).getByText(label)); expect(loadBubbleActivity).toHaveBeenCalledWith('brew-1', range);
    }
  });

  it('shows existing bubble activity without a loading hint after loading', () => {
    const activity: any[] = [{deviceId: 'sensor', sequence: 1, bubbleCount: 4, windowSeconds: 60, windowEndedAt: '2026-09-04T18:00:00Z'}];
    render(<FinishedBrewDetailsView {...base} bubbleActivity={activity} />);
    expect(screen.getByRole('img', {name: /Zeitlicher Verlauf der Gäraktivität/})).toBeInTheDocument();
    expect(screen.queryByText('Aktualisiere …')).not.toBeInTheDocument();
  });

  it('keeps existing bubble activity visible next to a refresh error', () => {
    const activity: any[] = [{deviceId: 'sensor', sequence: 1, bubbleCount: 4, windowSeconds: 60, windowEndedAt: '2026-09-04T18:00:00Z'}];
    render(<FinishedBrewDetailsView {...base} bubbleActivity={activity} bubbleActivityError="HTTP 500" />);
    expect(screen.getByRole('img', {name: /Zeitlicher Verlauf der Gäraktivität/})).toBeInTheDocument();
    expect(screen.getByText('Die Gäraktivität konnte nicht geladen werden.')).toBeInTheDocument();
  });

  it('shows an empty bubble activity state after a successful empty load', () => {
    render(<FinishedBrewDetailsView {...base} />);
    expect(screen.getByText('Keine Gäraktivitätsdaten im gewählten Zeitraum.')).toBeInTheDocument();
  });

  it('offers measurement and activity retry controls even without any cached data', () => {
    const recoverMeasurements = jest.fn();
    const loadBubbleActivity = jest.fn();
    const load = jest.fn();
    render(<FinishedBrewDetailsView {...base} details={undefined} error="offline" load={load}
      recovery={{loading: false, error: 'HTTP 503'}} recoverMeasurements={recoverMeasurements}
      bubbleActivityError="HTTP 503" loadBubbleActivity={loadBubbleActivity}/>);
    fireEvent.click(screen.getByRole('button', {name: 'Nachholung erneut versuchen'}));
    fireEvent.click(screen.getByRole('button', {name: 'Gäraktivität erneut laden'}));
    fireEvent.click(screen.getByRole('button', {name: 'Messdaten erneut laden'}));
    expect(recoverMeasurements).toHaveBeenCalledWith('brew-1');
    expect(loadBubbleActivity).toHaveBeenLastCalledWith('brew-1', '6h');
    expect(load).toHaveBeenCalledWith('brew-1');
  });

  it('keeps definition order across completion, skip and reload with several due actions', () => {
    const definitions = [
      {actionId: 'planned', name: 'Cascade', status: 'PENDING' as const, triggerType: TriggerType.PLATO_THRESHOLD, sourceType: 'DRY_HOP'},
      {actionId: 'first', name: 'Citra', status: 'PENDING' as const, due: true, sourceType: 'DRY_HOP'},
      {actionId: 'second', name: 'Simcoe', status: 'PENDING' as const, due: true, sourceType: 'DRY_HOP'},
    ];
    const [planned, first, second] = definitions;
    const batch = {...brew, fermentationActions: definitions};
    const details = {...base.details, actions: [second, first, planned]};
    const order = () => within(screen.getByRole('group', {name: 'Gärungsaktionen'})).getAllByRole('button')
      .map(button => button.getAttribute('aria-label')?.split(' · ')[0]);
    const loaded = fermentationReducer(initialFermentationState, FermentationActions.loadSuccess(brew.id, details));
    const {rerender, unmount} = render(<FinishedBrewDetailsView {...base} brew={batch} details={details} />);

    expect(order()).toEqual(['Cascade', 'Citra', 'Simcoe']);
    expect(screen.getAllByRole('button', {name: /Jetzt fällig/})).toHaveLength(2);
    expect(screen.getAllByTitle('Jetzt fällig')).toHaveLength(2);
    expect(screen.getByRole('button', {name: 'Cascade · Geplant'})).toHaveClass('is-neutral');

    const confirmed = fermentationReducer(loaded, FermentationActions.completeActionSuccess(brew.id, {...first, status: 'COMPLETED', due: false}));
    rerender(<FinishedBrewDetailsView {...base} brew={batch} details={confirmed.byBrewId[brew.id]} />);
    expect(order()).toEqual(['Cascade', 'Citra', 'Simcoe']);
    expect(screen.getByRole('button', {name: 'Citra · Bestätigt'})).toHaveClass('is-success');

    const skipped = fermentationReducer(confirmed, FermentationActions.skipActionSuccess(brew.id, {...second, status: 'SKIPPED', due: false}));
    rerender(<FinishedBrewDetailsView {...base} brew={batch} details={skipped.byBrewId[brew.id]} />);
    expect(order()).toEqual(['Cascade', 'Citra', 'Simcoe']);
    expect(screen.getByRole('button', {name: 'Simcoe · Übersprungen'})).toHaveClass('is-dashed');

    unmount();
    const refreshedDetails = {...details, actions: [...skipped.byBrewId[brew.id].actions].reverse()};
    render(<FinishedBrewDetailsView {...base} brew={batch} details={refreshedDetails} />);
    expect(order()).toEqual(['Cascade', 'Citra', 'Simcoe']);
  });

  it('updates warning and due states in place while the action dialog is open', () => {
    const first = {actionId: 'first', name: 'Citra', sourceType: 'DRY_HOP', status: 'PENDING' as const, triggerType: TriggerType.TIME_OFFSET};
    const second = {...first, actionId: 'second', name: 'Simcoe', warningActive: false};
    const details = {
      ...base.details, actions: [first, second],
      measurements: [{id: 'm1', finishedBeerId: brew.id, measuredAt: '2026-09-02T18:00:00Z', beerTemperatureC: 18.1, source: 'SENSOR'}],
    };
    let state = fermentationReducer(initialFermentationState, FermentationActions.loadSuccess(brew.id, details));
    const {rerender, container} = render(<FinishedBrewDetailsView {...base} details={details} />);
    const rail = screen.getByRole('group', {name: 'Gärungsaktionen'});
    const buttons = within(rail).getAllByRole('button');
    const chart = container.querySelector('[aria-label="Zeitlicher Verlauf von Temperatur und Plato"]');
    expect(chart).toBeInTheDocument();
    fireEvent.click(within(rail).getByRole('button', {name: 'Citra · Geplant'}));
    const dialog = screen.getByRole('dialog');
    const update = (action: Parameters<typeof FermentationActions.refreshActionsSuccess>[1][number], secondWarned = false) => {
      state = fermentationReducer(state, FermentationActions.refreshActionsSuccess(brew.id, [{...second, warningActive: secondWarned}, action]));
      rerender(<FinishedBrewDetailsView {...base} details={state.byBrewId[brew.id]} />);
      expect(within(rail).getAllByRole('button', {hidden: true})[0]).toBe(buttons[0]);
      expect(within(rail).getAllByRole('button', {hidden: true})[1]).toBe(buttons[1]);
      expect(screen.getByRole('dialog')).toBe(dialog);
      expect(container.querySelector('[aria-label="Zeitlicher Verlauf von Temperatur und Plato"]')).toBe(chart);
    };

    expect(within(dialog).getByText('Geplant')).toBeInTheDocument();
    update({...first, warningActive: true}, true);
    expect(buttons[0]).toHaveAttribute('aria-label', 'Citra · Bald fällig');
    expect(buttons[1]).toHaveAttribute('aria-label', 'Simcoe · Bald fällig');
    expect(within(rail).getAllByTitle('Bald fällig')).toEqual(buttons);
    expect(buttons[0]).toHaveClass('is-warning');
    expect(within(dialog).getByText('Bald fällig')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', {name: 'Zugabe bestätigen'})).not.toBeInTheDocument();

    update({...first, warningActive: false});
    expect(within(dialog).getByText('Geplant')).toBeInTheDocument();
    update({...first, warningActive: true});
    update({...first, warningActive: true, due: true});
    expect(buttons[0]).toHaveClass('is-highlight');
    expect(within(dialog).getByText('Jetzt fällig')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', {name: 'Zugabe bestätigen'})).toBeEnabled();

    update({...first, status: 'COMPLETED', warningActive: true, due: true});
    expect(buttons[0]).toHaveClass('is-success');
    expect(within(dialog).getByText('Bestätigt')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', {name: 'Überspringen'})).not.toBeInTheDocument();
  });

  it('allows MANUAL + PENDING without due and never offers skipped actions', () => {
    const complete = jest.fn();
    const skip = jest.fn();
    const details: any = {measurements: [], devices: [], actions: [
      {actionId: 'manual', status: 'PENDING', due: false, triggerType: 'MANUAL', sourceType: 'ZUGABE'},
      {actionId: 'skipped', status: 'SKIPPED', due: true, triggerType: 'MANUAL', sourceType: 'ZUGABE'},
    ]};
    render(<FinishedBrewDetailsView {...base} details={details} complete={complete} skip={skip} />);
    const rail = screen.getByRole('group', {name: 'Gärungsaktionen'});
    expect(screen.queryByRole('button', {name: 'Zugabe bestätigen'})).not.toBeInTheDocument();
    fireEvent.click(within(rail).getByRole('button', {name: /Übersprungen/}));
    expect(screen.queryByRole('button', {name: 'Überspringen'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Schließen'}));
    fireEvent.click(within(rail).getByRole('button', {name: /Geplant/}));
    expect(complete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: 'Zugabe bestätigen'}));
    expect(complete).toHaveBeenCalledWith(brew.id, 'manual');
    expect(screen.getAllByText('Überspringen')).toHaveLength(1);
    fireEvent.click(screen.getByText('Überspringen'));
    expect(skip).toHaveBeenCalledWith(brew.id, 'manual');
  });
  it('disables only the action whose completion request is pending', () => {
    const details: any = {measurements: [], devices: [], actions: [
      {actionId: 'first', status: 'PENDING', due: true, triggerType: 'TIME_OFFSET', triggerValue: 4, triggerUnit: 'DAYS', sourceType: 'DRY_HOP', name: 'Cascade', amount: 50, unit: 'GRAMS'},
      {actionId: 'second', status: 'PENDING', due: true, triggerType: 'MANUAL', sourceType: 'ADDITIONAL_INGREDIENT', name: 'Orange', amount: 35, unit: 'GRAMS'},
    ]};
    render(<FinishedBrewDetailsView {...base} details={details} completing={['brew-1/first']} />);
    fireEvent.click(screen.getByRole('button', {name: /Cascade/}));
    expect(screen.getByRole('button', {name: 'Wird gespeichert …'})).toBeDisabled();
    expect(screen.getByRole('button', {name: 'Überspringen'})).toBeDisabled();
    fireEvent.click(screen.getByRole('button', {name: 'Schließen'}));
    fireEvent.click(screen.getByRole('button', {name: /Orange/}));
    expect(screen.getByRole('button', {name: 'Zugabe bestätigen'})).toBeEnabled();
  });
  it('keeps a failed action open and uses the existing error dialog', () => {
    const dismissCompleteError = jest.fn();
    const details: any = {measurements: [], devices: [], actions: [
      {actionId: 'failed', status: 'PENDING', due: true, triggerType: 'PLATO_THRESHOLD', triggerValue: 5, triggerUnit: 'PLATO', sourceType: 'DRY_HOP', name: 'Cascade', amount: 50, unit: 'GRAMS'},
    ]};
    const {rerender} = render(<FinishedBrewDetailsView {...base} details={details} completeActionErrors={{'brew-1/failed': 'HTTP 409'}} dismissCompleteError={dismissCompleteError} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Zugabe konnte nicht bestätigt werden');
    expect(dialog).toHaveTextContent('HTTP 409');
    fireEvent.click(within(dialog).getByRole('button', {name: 'Ok'}));
    expect(dismissCompleteError).toHaveBeenCalledWith('brew-1', 'failed');
    rerender(<FinishedBrewDetailsView {...base} details={details} completeActionErrors={{}} dismissCompleteError={dismissCompleteError} />);
    fireEvent.click(screen.getByRole('button', {name: /Cascade/}));
    expect(screen.getByRole('button', {name: 'Zugabe bestätigen'})).toBeEnabled();
  });
  it('shows localized pending and completed fermentation actions with backend timestamps', () => {
    const details: any = {measurements: [], devices: [], actions: [
      {actionId: 'hop', status: 'PENDING', due: false, triggerType: 'TIME_OFFSET', triggerValue: 4, triggerUnit: 'DAYS', sourceType: 'DRY_HOP', name: 'Citra', amount: 50, unit: 'GRAMS', contactTime: 72, contactTimeUnit: 'HOURS'},
      {actionId: 'spice', status: 'COMPLETED', triggerType: 'PLATO_THRESHOLD', triggerValue: 5, triggerUnit: 'PLATO', sourceType: 'ADDITIONAL_INGREDIENT', name: 'Koriandersamen', amount: 1, unit: 'PIECES', completedAt: '2026-09-11T10:22:00Z', contactEndsAt: '2026-09-14T10:22:00Z'},
    ]};
    render(<FinishedBrewDetailsView {...base} details={details} />);
    fireEvent.click(screen.getByRole('button', {name: /Citra · 50 g/}));
    expect(screen.getByText('Hopfen')).toBeInTheDocument();
    expect(screen.getByText('4 Tage nach Gärbeginn')).toBeInTheDocument();
    expect(screen.getByText('3 Tage')).toBeInTheDocument();
    expect(screen.getByText('Geplanter Auslösezeitpunkt')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Schließen'}));
    fireEvent.click(screen.getByRole('button', {name: /Koriandersamen · 1 Stück/}));
    expect(screen.getByText('Zutat')).toBeInTheDocument();
    expect(screen.getByText('bei ≤ 5 °P')).toBeInTheDocument();
    const completedAt = new Intl.DateTimeFormat('de-DE', {dateStyle: 'short', timeStyle: 'short'}).format(new Date('2026-09-11T10:22:00Z'));
    expect(screen.getByText(completedAt)).toBeInTheDocument();
    expect(screen.getByText(/Standzeit endet/)).toBeInTheDocument();
    expect(screen.getByText('Bestätigt')).toBeInTheDocument();
    expect(screen.queryAllByRole('button', {name: 'Zugabe bestätigen'})).toHaveLength(0);
  });
  it('does not infer fermentationStartedAt or a fermentation day from legacy startDate', () => {
    render(<FinishedBrewDetailsView {...base} brew={{...brew, fermentationStartedAt: undefined, startDate: '2020-01-01'}} />);
    expect(screen.queryByText(/Gärtag/)).not.toBeInTheDocument();
  });

  it('uses the FinishedBeer action snapshot, including an explicitly empty array', () => {
    const endpointDetails: any = {measurements: [], devices: [], actions: [
      {actionId: 'old', status: 'PENDING', sourceType: 'DRY_HOP', name: 'Altes Rezept', amount: 10, unit: 'GRAMS'},
    ]};
    const snapshot: any[] = [{actionId: 'snapshot', status: 'PENDING', sourceType: 'DRY_HOP', name: 'Sud-Snapshot', amount: 30, unit: 'GRAMS'}];
    const {rerender} = render(<FinishedBrewDetailsView {...base} brew={{...brew, fermentationActions: snapshot}} details={undefined} />);
    expect(screen.getByRole('button', {name: /Sud-Snapshot · 30 g/})).toBeInTheDocument();

    rerender(<FinishedBrewDetailsView {...base} brew={{...brew, fermentationActions: snapshot}} details={endpointDetails} />);
    expect(screen.getByRole('button', {name: /Altes Rezept · 10 g/})).toBeInTheDocument();
    expect(screen.queryByText(/Sud-Snapshot/)).not.toBeInTheDocument();

    rerender(<FinishedBrewDetailsView {...base} brew={{...brew, fermentationActions: snapshot}} details={{...endpointDetails, actions: []}} />);
    expect(screen.queryByRole('region', {name: 'Gärungsaktionen'})).not.toBeInTheDocument();
  });
});

it('hides only confirmed empty actions and retains loading/error states across live updates', () => {
  const {rerender} = render(<FinishedBrewDetailsView {...base} details={undefined} loading />);
  expect(screen.getByRole('region', {name: 'Gärungsaktionen'})).toHaveTextContent('werden geladen');
  rerender(<FinishedBrewDetailsView {...base} error="Offline" />);
  expect(screen.getByRole('region', {name: 'Gärungsaktionen'})).toHaveTextContent('konnten nicht geladen werden');
  rerender(<FinishedBrewDetailsView {...base} />);
  expect(screen.queryByRole('region', {name: 'Gärungsaktionen'})).not.toBeInTheDocument();
  ['PENDING', 'COMPLETED', 'SKIPPED'].forEach(status => {
    rerender(<FinishedBrewDetailsView {...base} details={{...base.details, actions: [{actionId: 'live', name: 'Citra', sourceType: 'DRY_HOP', amount: 10, unit: 'GRAMS', status}]}} />);
    expect(screen.getByRole('region', {name: 'Gärungsaktionen'})).toHaveTextContent('Citra');
  });
  rerender(<FinishedBrewDetailsView {...base} />);
  expect(screen.queryByRole('region', {name: 'Gärungsaktionen'})).not.toBeInTheDocument();
});

it('advances the shared display clock without dispatching additional reads or remounting charts', () => {
  jest.useFakeTimers();
  const load = jest.fn();
  const loadBubbleActivity = jest.fn();
  const loadGuidance = jest.fn();
  const {unmount} = render(<FinishedBrewDetailsView {...base} load={load} loadBubbleActivity={loadBubbleActivity} loadGuidance={loadGuidance}/>);
  const chart = screen.getByRole('img', {name: /Differenzdrucks in Pascal/});
  const calls = [load.mock.calls.length, loadBubbleActivity.mock.calls.length, loadGuidance.mock.calls.length];
  act(() => jest.advanceTimersByTime(120_000));
  expect([load.mock.calls.length, loadBubbleActivity.mock.calls.length, loadGuidance.mock.calls.length]).toEqual(calls);
  expect(screen.getByRole('img', {name: /Differenzdrucks in Pascal/})).toBe(chart);
  unmount();
  jest.useRealTimers();
});

it('adopts the initial history epoch after loading without extra reads, including repeated phase runs', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
  const load = jest.fn(); const loadGuidance = jest.fn(); const loadBubbleActivity = jest.fn();
  const props = {...base, brew: {...brew, fermentationStartedAt: null}, load, loadGuidance, loadBubbleActivity};
  const {rerender} = render(<FinishedBrewDetailsView {...props}/>);
  expect(screen.getByText(/Gärbeginn nicht verfügbar/)).toBeInTheDocument();
  const original = {id: 1, finishedBeerId: brew.id, state: 'FERMENTATION', startedAt: new Date(now - 30 * 60_000).toISOString(), endedAt: new Date(now - 10 * 60_000).toISOString(), temperatureChanges: []};
  const current = {...original, id: 2, startedAt: new Date(now - 10 * 60_000).toISOString(), endedAt: null};
  const calls = [load.mock.calls.length, loadGuidance.mock.calls.length, loadBubbleActivity.mock.calls.length];
  rerender(<FinishedBrewDetailsView {...props} guidance={{...base.guidance, phases: {status: 'loaded', data: [current, original]}}}/>);
  expect(screen.queryByText(/Gärbeginn nicht verfügbar/)).not.toBeInTheDocument();
  fireEvent(window, new Event('resize'));
  expect([load.mock.calls.length, loadGuidance.mock.calls.length, loadBubbleActivity.mock.calls.length]).toEqual(calls);
  clock.mockRestore();
});

it('resizes both real chart containers after action changes without requesting data', () => {
  jest.useFakeTimers();
  const originalObserver = global.ResizeObserver;
  const observers: {callback: ResizeObserverCallback; element?: Element}[] = [];
  global.ResizeObserver = class {
    record: {callback: ResizeObserverCallback; element?: Element};
    constructor(callback: ResizeObserverCallback) { this.record = {callback}; observers.push(this.record); }
    observe(element: Element) { this.record.element = element; }
    unobserve() {} disconnect() {}
  } as any;
  const load = jest.fn(); const loadBubbleActivity = jest.fn(); const loadGuidance = jest.fn();
  const props = {...base, load, loadBubbleActivity, loadGuidance};
  const {container, rerender, unmount} = render(<FinishedBrewDetailsView {...props}/>);
  const calls = [load.mock.calls.length, loadBubbleActivity.mock.calls.length, loadGuidance.mock.calls.length];
  const resize = (width: number, height: number) => {
    act(() => observers.forEach(observer => observer.callback([{target: observer.element, contentRect: {width, height}}] as any, {} as ResizeObserver)));
    act(() => jest.advanceTimersByTime(60));
    const charts = container.querySelectorAll('svg.recharts-surface[role="application"]');
    expect(charts).toHaveLength(2);
    charts.forEach(chart => {expect(chart).toHaveAttribute('width', String(width)); expect(chart).toHaveAttribute('height', String(height));});
  };
  resize(1000, 400);
  rerender(<FinishedBrewDetailsView {...props} details={{...base.details, actions: [{actionId: 'live', name: 'Citra', sourceType: 'DRY_HOP', status: 'PENDING'}]}}/>);
  resize(1000, 300);
  rerender(<FinishedBrewDetailsView {...props}/>);
  resize(800, 176);
  expect([load.mock.calls.length, loadBubbleActivity.mock.calls.length, loadGuidance.mock.calls.length]).toEqual(calls);
  unmount(); global.ResizeObserver = originalObserver; jest.useRealTimers();
});
