import React, {useEffect, useMemo, useRef, useState} from 'react';
import {parseRecordedTimelineExport} from '../../../../model/ProcessTimeline';
import {connect} from 'react-redux';
import AddIcon from '@mui/icons-material/Add';
import {Button} from '@mui/material';
import EventNoteIcon from '@mui/icons-material/EventNote';
import {BeerActions} from '../../../../actions/actions';
import {FinishedBrew, FinishedBrewUpdate} from '../../../../model/FinishedBrew';
import {brewStateLabel, eBrewState, FermentationPhases, isActiveFermentation} from '../../../../enums/eBrewState';
import {FermentationActions} from '../../../../actions/fermentation.actions';
import {BubbleActivity, BubbleActivityRange, CreateFermentationMeasurement, FermentationDetails, FermentationGuidance, FermentationJournalWrite, FermentationPhaseState, FermentationPlanEntry, PhaseParameters} from '../../../../model/Fermentation';
import {fermentationDay, latestByDate, latestFermentationReadings} from '../../../../utils/fermentation';
import {canTransitionBrew, transitionFinishedBrew} from '../../../../utils/brewLifecycle';
import BrewProcessChart from '../BrewProcessChart/BrewProcessChart';
import FermentationMeasurementsChart, {FermentationChartRange} from '../FermentationMeasurements/FermentationMeasurementsChart/FermentationMeasurementsChart';
import BubbleActivityChart from '../FermentationMeasurements/BubbleActivityChart/BubbleActivityChart';
import ModalDialog, {DialogType} from '../../../../components/ModalDialog/ModalDialog';
import {ManualMeasurementDialogView} from '../../../../components/ManualMeasurementDialog/ManualMeasurementDialog';
import '../FermentationMeasurements/FermentationDetails.css';
import FermentationActionSection from './FermentationActionSection';
import FermentationSensorControl from './FermentationSensorControl';
import {FermentationJournalSection, FermentationPhaseGuidance, FermentationTransitionDialog} from './FermentationGuidance';
import {measurementChartWindow, fermentationStartTime} from '../../../../utils/fermentationCharts';
import {finishedBrewAlcohol, isOriginalWort, originalWortAnchor} from '../../../../utils/fermentationPlato';
import FormField from '../../../../components/FormField/FormField';
import AppDialog, {DialogCancelButton} from '../../../../components/AppDialog/AppDialog';

interface Props {
  brew: FinishedBrew;
  details?: FermentationDetails;
  guidance?: FermentationGuidance;
  guidancePendingIds?: string[];
  guidanceWriteErrors?: Record<string, string>;
  bubbleActivity: BubbleActivity[];
  bubbleActivityRange: BubbleActivityRange;
  bubbleActivityLoadedRange?: BubbleActivityRange;
  bubbleActivityLoading: boolean;
  bubbleActivityError?: string;
  bubbleActivityWarning?: string;
  recovery?: {loading: boolean; error?: string; warning?: string};
  recoverMeasurements?: (id: string) => void;
  loading: boolean;
  saving: boolean;
  measurementError?: string;
  savingLifecycle: boolean;
  lifecycleError?: string;
  completing: string[];
  completeActionErrors: Record<string, string>;
  skipping: string[];
  skipActionErrors: Record<string, string>;
  sensorControl?: React.ReactNode;
  error?: string;
  load: (id: string) => void;
  openView?: (id: string) => void;
  closeView?: (id: string) => void;
  loadGuidance?: (id: string) => void;
  loadBubbleActivity: (id: string, range: BubbleActivityRange) => void;
  save: (value: CreateFermentationMeasurement) => void;
  transition: (brew: FinishedBrewUpdate, phaseParameters?: PhaseParameters) => void;
  savePlan: (brewId: string, plan: FermentationPlanEntry[]) => void;
  addTemperatureChange: (brewId: string, phaseId: number, targetTemperature: number) => void;
  updatePhaseNote: (brewId: string, phaseId: number, note: string | null) => void;
  createJournalEntry: (brewId: string, entry: FermentationJournalWrite) => void;
  updateJournalEntry: (brewId: string, entryId: number, entry: FermentationJournalWrite) => void;
  deleteJournalEntry: (brewId: string, entryId: number) => void;
  complete: (brewId: string, actionId: string) => void;
  dismissCompleteError: (brewId: string, actionId: string) => void;
  skip: (brewId: string, actionId: string) => void;
  closeMeasurements?: () => void;
}

const number = (value?: number | null, unit = '', maximumFractionDigits = 1) => typeof value === 'number' && Number.isFinite(value) ? `${value.toLocaleString('de-DE', {maximumFractionDigits})}${unit}` : '–';
const date = (value?: string) => value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('de-DE', {dateStyle: 'short', timeStyle: 'short'}).format(new Date(value)) : '–';
const measurementAge = (value?: string): string => {
  if (!value || !Number.isFinite(Date.parse(value))) return '–';
  const elapsedMs = Math.max(0, Date.now() - Date.parse(value));
  const formatter = new Intl.RelativeTimeFormat('de-DE', {numeric: 'always'});
  const minutes = Math.round(elapsedMs / 60_000);
  if (minutes < 60) return formatter.format(-minutes, 'minute');
  const hours = Math.round(elapsedMs / 3_600_000);
  if (hours < 24) return formatter.format(-hours, 'hour');
  const days = Math.max(1, Math.round(elapsedMs / 86_400_000));
  return formatter.format(-days, 'day');
};
export const initialFermentationChartRange = (_state: eBrewState): FermentationChartRange => '6h';
const emptyBubbleActivity: BubbleActivity[] = [];
const emptySkipErrors: Record<string, string> = {};
const emptyDetails: FermentationDetails = {measurements: [], actions: [], devices: []};
const MemoizedBubbleActivityChart = React.memo(BubbleActivityChart);

export const FinishedBrewDetailsView: React.FC<Props> = props => {
  const [wortInput, setWortInput] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [lifecycleTarget, setLifecycleTarget] = useState<eBrewState | null>(null);
  const [phaseTarget, setPhaseTarget] = useState<FermentationPhaseState | null>(null);
  const phaseStart = useRef<{target: eBrewState; pending: boolean; onSuccess: () => void}>();
  useEffect(() => { if (!props.details) props.load(props.brew.id); }, [props.brew.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!props.guidance) props.loadGuidance?.(props.brew.id); }, [props.brew.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setLifecycleTarget(null); setPhaseTarget(null); setWortInput(null); phaseStart.current = undefined; }, [props.brew.id]);
  const initialChartRange = useMemo(() => initialFermentationChartRange(props.brew.state), [props.brew.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [temperatureRange, setTemperatureRange] = useState(initialChartRange);
  const [smoothPressure, setSmoothPressure] = useState(true);
  const [chartRange, setChartRange] = useState(initialChartRange);
  // Refresh age/day/status labels independently of the memoized chart windows.
  const [, refreshStatusTime] = useState(0);
  useEffect(() => { setChartRange(initialChartRange); setTemperatureRange(initialChartRange); setSmoothPressure(true); }, [props.brew.id, initialChartRange]);
  useEffect(() => { const timer = window.setInterval(() => refreshStatusTime(value => value + 1), 30_000); return () => window.clearInterval(timer); }, []);
  useEffect(() => {
    if (props.bubbleActivityLoadedRange !== initialChartRange || props.bubbleActivityRange !== initialChartRange) {
      props.loadBubbleActivity(props.brew.id, initialChartRange);
    }
  }, [props.brew.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const {openView, closeView} = props;
  const brewId = props.brew.id;
  useEffect(() => {
    openView?.(brewId);
    return () => closeView?.(brewId);
  }, [brewId, openView, closeView]);
  const loadedDetails = props.details ?? emptyDetails;
  const guidancePendingIds = props.guidancePendingIds ?? [];
  const guidanceWriteErrors = props.guidanceWriteErrors ?? {};
  const isInitialLoading = props.loading && !props.details;
  // Use the embedded batch snapshot until the dedicated endpoint supplies the
  // canonical runtime actions (including due and completion projections).
  const actions = props.details?.actions ?? props.brew.fermentationActions ?? emptyDetails.actions;
  const {measurements} = loadedDetails;
  const fermentationStart = fermentationStartTime(props.brew, props.guidance);
  const originalWort = useMemo(() => originalWortAnchor(props.brew.originalwort, fermentationStart), [props.brew.originalwort, fermentationStart]);
  const temperatureWindow = useMemo(() => {
    const timestamps = measurements.map(value => Date.parse(value.measuredAt));
    if (originalWort) timestamps.push(originalWort.timestamp);
    return measurementChartWindow(temperatureRange, timestamps, fermentationStart);
  }, [temperatureRange, measurements, fermentationStart, originalWort]);
  const chartWindow = useMemo(() => measurementChartWindow(chartRange, props.bubbleActivity.map(value => Date.parse(value.windowEndedAt)), fermentationStart), [chartRange, props.bubbleActivity, fermentationStart]);
  const visibleBubbleActivity = useMemo(() => props.bubbleActivity.filter(value => Date.parse(value.windowEndedAt) >= chartWindow.from && Date.parse(value.windowEndedAt) <= chartWindow.to), [props.bubbleActivity, chartWindow]);
  const latestMeasurement = useMemo(() => latestByDate(measurements.filter(value => Number.isFinite(Date.parse(value.measuredAt))), value => value.measuredAt), [measurements]);
  const readings = useMemo(() => latestFermentationReadings(measurements), [measurements]);
  const canCreateMeasurement = isActiveFermentation(props.brew.state);
  const isFinished = props.brew.state === eBrewState.FINISHED;
  const measuredOriginalWort = isOriginalWort(props.brew.originalwort) ? props.brew.originalwort : undefined;
  const canRecordWort = !isFinished && measuredOriginalWort === undefined;
  const alcohol = useMemo(() => finishedBrewAlcohol(props.brew, measurements, fermentationStart), [props.brew, measurements, fermentationStart]);
  useEffect(() => { if (!canRecordWort) setWortInput(null); }, [canRecordWort]);
  const lifecycleOptions = [...FermentationPhases, eBrewState.FINISHED].filter(state => canTransitionBrew(props.brew.state, state));
  useEffect(() => {
    const request = phaseStart.current;
    if (!request) return;
    if (props.savingLifecycle) {
      request.pending = true;
      return;
    }
    const started = !props.lifecycleError && props.brew.state === request.target;
    if (request.pending || props.lifecycleError || started) phaseStart.current = undefined;
    if (started) request.onSuccess();
  }, [props.brew.state, props.savingLifecycle, props.lifecycleError]);
  const startPhase = (target: FermentationPhaseState, parameters: PhaseParameters, onSuccess: () => void) => {
    if (props.savingLifecycle || phaseStart.current || guidancePendingIds.includes(`${props.brew.id}/plan`)) return;
    const nextBrew = transitionFinishedBrew(props.brew, target as eBrewState);
    if (nextBrew === props.brew) return;
    phaseStart.current = {target: nextBrew.state, pending: false, onSuccess};
    props.transition(nextBrew, parameters);
  };
  const day = fermentationDay(props.brew.fermentationStartedAt || undefined);
  const confirmLifecycleTransition = () => {
    if (!lifecycleTarget || props.savingLifecycle || props.saving) return;
    const nextBrew = transitionFinishedBrew(props.brew, lifecycleTarget);
    setLifecycleTarget(null);
    if (nextBrew.state !== props.brew.state) props.transition(nextBrew);
  };
  const lifecycleDialogContent = props.brew.state !== eBrewState.MATURATION
      ? 'Das Bier wird direkt als fertig markiert und die Reifung übersprungen. Der Status „Fertig“ ist endgültig.'
      : 'Das Bier wird als fertig markiert. Der Status „Fertig“ ist endgültig.';
  const brewProcessData = useMemo(() => {
    try { return props.brew.brewValues ? JSON.parse(props.brew.brewValues) : undefined; } catch (_) { return undefined; }
  }, [props.brew.brewValues]);
  const groupedData = brewProcessData?.groupedData;
  const recordedTimeline = useMemo(() => parseRecordedTimelineExport(brewProcessData), [brewProcessData]);
  const completeErrorDialogs = Object.entries(props.completeActionErrors ?? {}).map(([requestId, message]) => requestId.startsWith(`${props.brew.id}/`) && <ModalDialog key={requestId} type={DialogType.ERROR} open header="Zugabe konnte nicht bestätigt werden" content={message || 'Bitte erneut versuchen.'} onConfirm={() => props.dismissCompleteError(props.brew.id, requestId.slice(props.brew.id.length + 1))} />);

  const latestMeasurementDate = date(latestMeasurement?.measuredAt);
  const latestMeasurementPrimary = canCreateMeasurement
    ? measurementAge(latestMeasurement?.measuredAt)
    : latestMeasurementDate;
  const showLatestMeasurementDate = canCreateMeasurement && latestMeasurementDate !== '–';
  return <div className="finished-brew-details fermentation-details fermentation-measurements-page">
      <header className="fermentation-page-header">
        <div>
          <button type="button" className="brauhaus-button brauhaus-button-secondary fermentation-back-button" onClick={props.closeMeasurements}>
            <span aria-hidden="true">←</span>Zur Übersicht
          </button>
          <h3>Messdaten · {props.brew.name}</h3>
          <p className="fermentation-phase">{brewStateLabel(props.brew.state)}{day ? ` · Gärtag ${day}` : ''}</p>
        </div>
        <div className="fermentation-page-actions">
          {!isFinished && (props.sensorControl === undefined
            ? <FermentationSensorControl key={props.brew.id} brewId={props.brew.id} brewState={props.brew.state} savingLifecycle={props.savingLifecycle} />
            : props.sensorControl)}
          {!isFinished && <button type="button" className="fermentation-lifecycle-button" onClick={() => setJournalOpen(true)}><EventNoteIcon fontSize="small"/>Tagebuch</button>}
          {!isFinished && lifecycleOptions.length > 0 && <select aria-label="Gärphase wechseln" className="fermentation-lifecycle-select" value="" disabled={props.savingLifecycle} onChange={event => {
            const target = event.target.value as eBrewState;
            if (props.savingLifecycle || !canTransitionBrew(props.brew.state, target)) return;
            if (target === eBrewState.FINISHED) setLifecycleTarget(target);
            else setPhaseTarget(target as FermentationPhaseState);
          }}><option value="" disabled>Gärphase wechseln</option>{lifecycleOptions.map(state => {
            const phaseNotPlanned = state !== eBrewState.FINISHED
              && props.guidance?.plan.status === 'loaded'
              && !props.guidance.plan.data?.some(entry => entry.state === state);
            return <option key={state} value={state}>{state === eBrewState.FINISHED ? 'Bier fertig' : `${brewStateLabel(state)}${phaseNotPlanned ? ' · noch nicht geplant' : ''}`}</option>;
          })}</select>}
          {canRecordWort && <button type="button" className="fermentation-lifecycle-button" disabled={props.savingLifecycle} onClick={() => setWortInput('')}>Stammwürze erfassen</button>}
          {!isFinished && <button type="button" className={canCreateMeasurement ? 'fermentation-new-measurement-button' : 'fermentation-lifecycle-button'} disabled={!canCreateMeasurement || props.savingLifecycle} title={canCreateMeasurement ? undefined : 'Messungen können nur während der Gärung erfasst werden.'} onClick={() => setFormOpen(true)}><AddIcon fontSize="small" />Neue Messung</button>}
        </div>
      </header>
      {!isFinished && props.lifecycleError && <p className="fermentation-lifecycle-error" role="alert">{props.lifecycleError}</p>}
      {isInitialLoading && <p role="status">Messdaten werden geladen …</p>}{props.error && <p className="fermentation-error" role="alert">Die Messdaten konnten nicht geladen werden. <button disabled={props.loading} onClick={() => props.load(props.brew.id)}>Messdaten erneut laden</button></p>}
      {props.recovery?.loading && <p role="status">Verpasste Messdaten werden abgeglichen …</p>}
      {props.recovery?.error && <p className="fermentation-error" role="alert">Messdaten konnten nach Verbindungsabbruch nicht abgeglichen werden: {props.recovery.error} <button onClick={() => props.recoverMeasurements?.(props.brew.id)}>Nachholung erneut versuchen</button></p>}
      {props.recovery?.warning && <p role="status">{props.recovery.warning}</p>}
      {!isFinished && <ManualMeasurementDialogView open={formOpen} beerId={props.brew.id} onClose={() => setFormOpen(false)} brewState={props.brew.state} saving={props.saving} error={props.measurementError} saveMeasurement={props.save} />}
      {!isFinished && <ModalDialog type={DialogType.CONFIRM} open={lifecycleTarget !== null} header="Bier als fertig markieren?" content={lifecycleDialogContent} confirmLabel="Bier fertig" showCancelButton onConfirm={confirmLifecycleTransition} onCancel={() => setLifecycleTarget(null)} actionsDisabled={props.savingLifecycle || props.saving} />}
      {canRecordWort && <AppDialog open={wortInput !== null} onClose={() => setWortInput(null)} disableClose={props.savingLifecycle}
        title="Stammwürze erfassen" maxWidth="xs" actions={<>
          <DialogCancelButton onClick={() => setWortInput(null)} disabled={props.savingLifecycle}/>
          <Button className="brauhaus-button brauhaus-button-primary" disabled={props.savingLifecycle || !isOriginalWort(Number(wortInput))}
            onClick={() => {
              const value = Number(wortInput);
              if (!props.savingLifecycle && isOriginalWort(value)) props.transition({id: props.brew.id, originalwort: value});
            }}>Speichern</Button>
        </>}>
        <FormField label="Gemessene Stammwürze °P" type="number" step="any" min="0" max="100" value={wortInput ?? ''}
          onChange={event => setWortInput(event.target.value)} disabled={props.savingLifecycle} />
        {props.lifecycleError && <p role="alert">{props.lifecycleError}</p>}
      </AppDialog>}
      {!isFinished && <FermentationTransitionDialog open={phaseTarget !== null} target={phaseTarget} plan={props.guidance?.plan.data ?? []} pending={props.savingLifecycle} planPending={guidancePendingIds.includes(`${props.brew.id}/plan`)} error={props.lifecycleError} planError={guidanceWriteErrors[`${props.brew.id}/plan`]} onClose={() => setPhaseTarget(null)} onStart={parameters => { if (phaseTarget) startPhase(phaseTarget, parameters, () => setPhaseTarget(null)); }} onSavePlan={plan => props.savePlan(props.brew.id, plan)} />}

      <section aria-labelledby="current-state-title"><h4 id="current-state-title" className="visually-hidden">Aktueller Zustand</h4><div className="fermentation-current-grid">
        <div><span>Biertemperatur</span><strong>{number(readings.beerTemperature, ' °C')}</strong></div>
        <div><span>Außentemperatur</span><strong>{number(readings.ambientTemperature, ' °C')}</strong></div>
        <div><span>{readings.plato == null && measuredOriginalWort !== undefined ? 'Stammwürze' : 'Plato'}</span><strong>{number(readings.plato ?? measuredOriginalWort, ' °P')}</strong></div>
        <div><span>Letzte Messung</span><strong>{latestMeasurementPrimary}</strong>{showLatestMeasurementDate && <small>{latestMeasurementDate}</small>}</div>
      </div></section>

      {isFinished && <section className="fermentation-card" aria-labelledby="fermentation-alcohol-title">
        <h4 id="fermentation-alcohol-title">Alkoholgehalt</h4>
        {alcohol ? <>
          <p>Geschätzt ≈ {alcohol.alcoholByVolume.toLocaleString('de-DE', {maximumFractionDigits: 2})} % vol</p>
          <p>Stammwürze {number(alcohol.originalWort, ' °P', 10)} · Scheinbarer Restextrakt {number(alcohol.residualExtract, ' °P', 10)}
            {alcohol.measuredAt && <> · <time dateTime={alcohol.measuredAt}>{date(alcohol.measuredAt)}</time></>}</p>
        </> : <p>Für die Schätzung fehlen gültige Werte für Stammwürze oder Restextrakt.</p>}
      </section>}

      <FermentationPhaseGuidance brew={props.brew} guidance={props.guidance} pendingIds={guidancePendingIds} writeErrors={guidanceWriteErrors} savePlan={props.savePlan} startPhase={startPhase} savingLifecycle={props.savingLifecycle} lifecycleError={props.lifecycleError} addTemperatureChange={props.addTemperatureChange} updatePhaseNote={props.updatePhaseNote} createJournalEntry={props.createJournalEntry} updateJournalEntry={props.updateJournalEntry} deleteJournalEntry={props.deleteJournalEntry} />

      <FermentationActionSection loading={props.loading || !props.details} error={props.error} key={props.brew.id} brewId={props.brew.id} startedAt={props.brew.fermentationStartedAt} actions={actions} definitions={props.brew.fermentationActions}
        historical={isFinished} completing={props.completing} skipping={props.skipping} skipErrors={props.skipActionErrors ?? emptySkipErrors}
        complete={props.complete} skip={props.skip} />

      {fermentationStart === undefined && <p role="note" className="fermentation-empty">Gärbeginn nicht verfügbar. Die Zeitachsen zeigen vorläufig den gewählten Rückblick.</p>}
      <section className="fermentation-card fermentation-chart-card" aria-labelledby="fermentation-history-title"><FermentationMeasurementsChart key={props.brew.id} measurements={measurements} originalWort={originalWort} actions={actions} timeWindow={temperatureWindow} range={temperatureRange} onRangeChange={setTemperatureRange} /></section>
      <section className="fermentation-card fermentation-chart-card" aria-labelledby="bubble-activity-title"><div className="fermentation-chart-heading"><h4 id="bubble-activity-title">Gäraktivität</h4>
        <div className="fermentation-chart-controls">
          <span className="fermentation-chart-info" tabIndex={0} role="note" aria-label="Darstellung der Gäraktivität" title="Grau gestrichelt: nachgewiesene Messunterbrechung durch Segmentmarker. Zeitabstände allein sind keine Messpause. Nur visuelle Verbindung, keine interpolierten Messwerte. Geglättet: gleitendes Mittel über bis zu fünf Druckwerte und 0,1-Pa-Totband, nur für die Anzeige. Gespeicherte Messwerte bleiben unverändert.">ⓘ</span>
          <div className="fermentation-range-selector" role="group" aria-label="Druckdarstellung">{[true, false].map(value => <button key={String(value)} type="button" className={smoothPressure === value ? 'is-selected' : ''} aria-pressed={smoothPressure === value} onClick={() => setSmoothPressure(value)}>{value ? 'Geglättet' : 'Ungeglättet'}</button>)}</div>
          <div className="fermentation-range-selector" role="group" aria-label="Zeitraum der Gäraktivität">{([['6h', '6 h'], ['24h', '24 h'], ['7d', '7 Tage'], ['all', 'Alles']] as [BubbleActivityRange, string][]).map(([range, label]) => <button key={range} type="button" className={chartRange === range ? 'is-selected' : ''} aria-pressed={chartRange === range} onClick={() => { if (range !== chartRange) { setChartRange(range); props.loadBubbleActivity(props.brew.id, range); } }}>{label}</button>)}</div>
        </div></div>
        <div className="fermentation-chart-content has-chart">
          <MemoizedBubbleActivityChart activity={props.bubbleActivity} timeWindow={chartWindow} smoothPressure={smoothPressure} />
          {props.bubbleActivityLoading && (props.bubbleActivity.length > 0
            ? <span className="fermentation-chart-loading" role="status">Aktualisiere …</span>
            : <p role="status">Gäraktivität wird geladen …</p>)}
          {props.bubbleActivityError && <p className="fermentation-error" role="alert">Die Gäraktivität konnte nicht geladen werden. <button onClick={() => props.loadBubbleActivity(props.brew.id, chartRange)}>Gäraktivität erneut laden</button></p>}
          {props.bubbleActivityWarning && <p role="status">{props.bubbleActivityWarning}</p>}
          {!props.bubbleActivityLoading && !props.bubbleActivityError && visibleBubbleActivity.length === 0 && <p className="fermentation-empty">Keine Gäraktivitätsdaten im gewählten Zeitraum.</p>}
        </div>
      </section>
      {!isFinished && completeErrorDialogs}
      {groupedData && <section className="fermentation-card fermentation-analysis"><h4>Analyse des Brauprozesses</h4>{brewProcessData?.schemaVersion !== undefined && !recordedTimeline
        ? <p>Dieses Messdatenformat kann nicht dargestellt werden.</p>
        : <BrewProcessChart groupedData={groupedData} recordedTimeline={recordedTimeline} />}</section>}
      <FermentationJournalSection brew={props.brew} guidance={props.guidance} pendingIds={guidancePendingIds} writeErrors={guidanceWriteErrors} createJournalEntry={props.createJournalEntry} updateJournalEntry={props.updateJournalEntry} deleteJournalEntry={props.deleteJournalEntry} presentation={isFinished ? 'inline' : 'dialog'} open={journalOpen} onClose={() => setJournalOpen(false)}/>
  </div>;
};
const mapState = (state: any, own: {brew: FinishedBrew}) => {
  const bubble = state.fermentationReducer.bubbleActivityByBrewId[own.brew.id];
  return {
    details: state.fermentationReducer.byBrewId[own.brew.id],
    guidance: state.fermentationReducer.guidanceByBrewId[own.brew.id],
    guidancePendingIds: state.fermentationReducer.guidancePendingIds,
    guidanceWriteErrors: state.fermentationReducer.guidanceWriteErrors,
    bubbleActivity: bubble?.activity ?? emptyBubbleActivity,
    bubbleActivityRange: bubble?.selectedRange ?? '24h',
    bubbleActivityLoadedRange: bubble?.loadedRange,
    bubbleActivityLoading: bubble?.loading ?? false,
    bubbleActivityError: bubble?.error,
    bubbleActivityWarning: bubble?.warning,
    recovery: state.fermentationReducer.recoveryByBrewId?.[own.brew.id],
    loading: state.fermentationReducer.loadingIds.includes(own.brew.id),
    saving: state.fermentationReducer.savingMeasurementIds.includes(own.brew.id),
    measurementError: state.fermentationReducer.measurementErrors?.[own.brew.id],
    savingLifecycle: Boolean(state.beerDataReducer.savingFinishedBrewIds?.includes(own.brew.id)),
    lifecycleError: state.beerDataReducer.finishedBrewUpdateErrors?.[own.brew.id],
    completing: state.fermentationReducer.completingActionIds,
    completeActionErrors: state.fermentationReducer.completeActionErrors,
    skipping: state.fermentationReducer.skippingActionIds,
    skipActionErrors: state.fermentationReducer.skipActionErrors,
    error: state.fermentationReducer.errors[own.brew.id]
  };
};
const mapDispatch = (dispatch: any) => ({
  openView: (id: string) => dispatch(FermentationActions.viewOpened(id)),
  closeView: (id: string) => dispatch(FermentationActions.viewClosed(id)),
  load: (id: string) => dispatch(FermentationActions.load(id)),
  recoverMeasurements: (id: string) => dispatch(FermentationActions.recoverMeasurements(id)),
  loadGuidance: (id: string) => dispatch(FermentationActions.loadGuidance(id)),
  loadBubbleActivity: (id: string, range: BubbleActivityRange) => dispatch(FermentationActions.loadBubbleActivity(id, range)),
  save: (value: CreateFermentationMeasurement) => dispatch(FermentationActions.createMeasurement(value)),
  transition: (brew: FinishedBrewUpdate, phaseParameters?: PhaseParameters) => dispatch(BeerActions.updateActiveBeer(brew, phaseParameters)),
  savePlan: (brewId: string, plan: FermentationPlanEntry[]) => dispatch(FermentationActions.savePlan(brewId, plan)),
  addTemperatureChange: (brewId: string, phaseId: number, targetTemperature: number) => dispatch(FermentationActions.addTemperatureChange(brewId, phaseId, targetTemperature)),
  updatePhaseNote: (brewId: string, phaseId: number, note: string | null) => dispatch(FermentationActions.updatePhaseNote(brewId, phaseId, note)),
  createJournalEntry: (brewId: string, entry: FermentationJournalWrite) => dispatch(FermentationActions.createJournalEntry(brewId, entry)),
  updateJournalEntry: (brewId: string, entryId: number, entry: FermentationJournalWrite) => dispatch(FermentationActions.updateJournalEntry(brewId, entryId, entry)),
  deleteJournalEntry: (brewId: string, entryId: number) => dispatch(FermentationActions.deleteJournalEntry(brewId, entryId)),
  complete: (brewId: string, actionId: string) => dispatch(FermentationActions.completeAction(brewId, actionId)),
  dismissCompleteError: (brewId: string, actionId: string) => dispatch(FermentationActions.dismissCompleteActionError(brewId, actionId)),
  skip: (brewId: string, actionId: string) => dispatch(FermentationActions.skipAction(brewId, actionId)),
});
export default connect(mapState, mapDispatch)(FinishedBrewDetailsView);
