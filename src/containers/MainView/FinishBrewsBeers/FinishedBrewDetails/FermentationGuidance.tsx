import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Alert, Button, CircularProgress} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import EventNoteIcon from '@mui/icons-material/EventNote';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RadioButtonCheckedIcon from '@mui/icons-material/RadioButtonChecked';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import ThermostatIcon from '@mui/icons-material/Thermostat';
import AppDialog, {DialogCancelButton} from '../../../../components/AppDialog/AppDialog';
import ProcessArrowBar from '../../../../components/ProcessArrowBar/ProcessArrowBar';
import FormField from '../../../../components/FormField/FormField';
import ModalDialog, {DialogType} from '../../../../components/ModalDialog/ModalDialog';
import {eBrewState} from '../../../../enums/eBrewState';
import {FinishedBrew} from '../../../../model/FinishedBrew';
import {canTransitionBrew} from '../../../../utils/brewLifecycle';
import {allowsDurationOnlyPlan, FermentationGuidance, FermentationJournalEntry, FermentationJournalWrite, FermentationPhaseHistory, FermentationPhaseState, FermentationPlanEntry, PhaseParameters} from '../../../../model/Fermentation';
import {deriveFermentationPhaseCards, durationDaysLabel, durationSecondsLabel, effectivePhaseDurationDays, elapsedPhaseSeconds, FermentationPhaseCardStatus, fermentationPhaseLabel, localDateAndTimeToOffsetIso} from '../../../../utils/fermentationGuidance';
import './FermentationGuidance.css';

interface GuidanceProps {
  brew: FinishedBrew;
  guidance?: FermentationGuidance;
  pendingIds: string[];
  writeErrors: Record<string, string>;
  savePlan: (brewId: string, plan: FermentationPlanEntry[]) => void;
  startPhase: (target: FermentationPhaseState, parameters: PhaseParameters, onSuccess: () => void) => void;
  savingLifecycle?: boolean;
  lifecycleError?: string;
  addTemperatureChange: (brewId: string, phaseId: number, targetTemperature: number) => void;
  updatePhaseNote: (brewId: string, phaseId: number, note: string | null) => void;
  createJournalEntry: (brewId: string, entry: FermentationJournalWrite) => void;
  updateJournalEntry: (brewId: string, entryId: number, entry: FermentationJournalWrite) => void;
  deleteJournalEntry: (brewId: string, entryId: number) => void;
}

const decimal = (value?: number | null, suffix = '') => typeof value === 'number' && Number.isFinite(value)
  ? `${value.toLocaleString('de-DE', {maximumFractionDigits: 1})}${suffix}` : 'Unbekannt';
const timestamp = (value?: string | null) => value && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat('de-DE', {dateStyle: 'medium', timeStyle: 'short'}).format(new Date(value)) : 'Unbekannt';

const statusText: Record<FermentationPhaseCardStatus, string> = {
  completed: 'Abgeschlossen', active: 'Aktiv', planned: 'Geplant', skipped: 'Übersprungen',
};
const statusIcon = (status: FermentationPhaseCardStatus) => status === 'completed' ? <CheckCircleOutlineIcon/> : status === 'active'
  ? <RadioButtonCheckedIcon/> : status === 'skipped' ? <SkipNextIcon/> : <EventNoteIcon/>;

// Keep clock updates within the phase rail and the open run, outside the chart tree.
const usePhaseClock = (startedAt?: string) => {
  const [, refresh] = useState(0);
  useEffect(() => {
    const start = startedAt ? Date.parse(startedAt) : NaN;
    if (!Number.isFinite(start)) return;
    let timer: number;
    const schedule = () => {
      const elapsed = Date.now() - start;
      const nextMinute = elapsed >= 0 ? 60_000 - (elapsed % 60_000) : 60_000;
      timer = window.setTimeout(() => {
        refresh(value => value + 1);
        schedule();
      }, nextMinute);
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [startedAt]);
  return Date.now();
};

const FermentationPhaseRail = React.memo((props: {
  brew: FinishedBrew; guidance?: FermentationGuidance; onSelect: (state: FermentationPhaseState) => void;
}) => {
  const {brew, guidance, onSelect} = props;
  const recipe = guidance?.recipe.data;
  const plan = guidance?.plan.data;
  const phases = guidance?.phases.data;
  const currentRun = phases?.find(run => run.state === brew.state && run.endedAt === null);
  const now = usePhaseClock(currentRun?.startedAt);
  const cards = useMemo(() => deriveFermentationPhaseCards(brew.state, recipe, plan, phases, now), [brew.state, recipe, plan, phases, now]);
  const loading = !guidance || [guidance.recipe, guidance.plan, guidance.phases].some(resource => resource.status === 'loading' && resource.data === undefined);
  const unavailable = guidance && [guidance.recipe, guidance.plan, guidance.phases].every(resource => resource.status === 'error');
  const partiallyUnavailable = guidance && !unavailable && [guidance.recipe, guidance.plan, guidance.phases].some(resource => resource.status === 'error');
  return <section className="fermentation-card fermentation-rail-section" aria-labelledby="fermentation-guidance-title">
    <h4 id="fermentation-guidance-title">{brew.state === eBrewState.FINISHED ? 'Historische Gärführung' : 'Gärführung'}</h4>
    {loading && <p className="fermentation-empty" role="status">Gärführung wird geladen …</p>}
    {unavailable && <p className="fermentation-empty" role="status">Die individuelle Gärführung ist mit diesem Backend nicht verfügbar.</p>}
    {partiallyUnavailable && <p className="fermentation-empty" role="status">Einzelne Gärführungsdaten sind nicht verfügbar.</p>}
    {!loading && !unavailable && cards.length === 0 && <p className="fermentation-empty">Noch keine Gärphase geplant oder protokolliert.</p>}
    {cards.length > 0 && <ProcessArrowBar label="Gärphasen" onSelect={onSelect} items={cards.map(card => ({
      id: card.state,
      label: card.label + (card.runs.length > 1 ? ` · ${card.runs.length}×` : ''),
      status: statusText[card.status],
      icon: statusIcon(card.status),
      tone: card.status === 'active' ? 'highlight' : card.status === 'completed' ? 'success' : 'neutral',
      dashed: card.status === 'skipped',
      showStatus: true,
      summary: `${decimal(card.targetTemperature, ' °C')} · ${card.actualDurationSeconds === undefined
        ? durationDaysLabel(card.plannedDurationDays) : `Ist ${durationSecondsLabel(card.actualDurationSeconds)}`}`,
    }))} />}
  </section>;
});

const usePhaseRunParameters = (target: FermentationPhaseState | null, planned: FermentationPlanEntry | undefined, busy: boolean) => {
  const [draft, setDraft] = useState<{temperature: string; duration: string; note: string}>();
  const [validation, setValidation] = useState('');
  useEffect(() => {
    setDraft(undefined);
    setValidation('');
  }, [target]);

  const values = draft ?? {
    temperature: planned?.targetTemperature == null ? '' : String(planned.targetTemperature),
    duration: planned?.plannedDurationDays == null ? '' : String(planned.plannedDurationDays),
    note: planned?.note ?? '',
  };
  const parameters = (): PhaseParameters | undefined => {
    const targetTemperature = values.temperature === '' ? null : Number(values.temperature);
    const plannedDurationDays = values.duration === '' ? null : Number(values.duration);
    if (targetTemperature !== null && (!Number.isFinite(targetTemperature) || targetTemperature < -273.15)) {
      setValidation('Bitte eine gültige Solltemperatur eingeben.');
      return undefined;
    }
    if (plannedDurationDays !== null && (!Number.isFinite(plannedDurationDays) || plannedDurationDays < 0)) {
      setValidation('Bitte eine gültige Plandauer ab 0 Tagen eingeben.');
      return undefined;
    }
    setDraft(values);
    setValidation('');
    return {targetTemperature, plannedDurationDays, note: values.note.trim() || null};
  };
  const fields = <>
    {validation && <Alert severity="error">{validation}</Alert>}
    <div className="brauhaus-form fermentation-transition-form">
      <FormField label="Solltemperatur °C" type="number" step="0.1" value={values.temperature} disabled={busy} onChange={event => setDraft({...values, temperature: event.target.value})}/>
      <FormField label="Geplante Dauer (Tage, optional)" type="number" min="0" step="0.1" value={values.duration} disabled={busy} onChange={event => setDraft({...values, duration: event.target.value})}/>
      <FormField label="Kommentar" multiline rows={2} value={values.note} disabled={busy} onChange={event => setDraft({...values, note: event.target.value})}/>
    </div>
  </>;
  return {parameters, fields, setValidation};
};

const PhaseStartButton: React.FC<{busy: boolean; pending?: boolean; onClick: () => void; children: React.ReactNode}> = ({busy, pending, onClick, children}) =>
  <Button className="brauhaus-button brauhaus-button-primary" variant="contained" onClick={onClick} disabled={busy}
    startIcon={pending ? <CircularProgress size={18}/> : <PlayArrowIcon/>}>{children}</Button>;

export const FermentationTransitionDialog: React.FC<{open: boolean; target: FermentationPhaseState | null; plan: FermentationPlanEntry[]; pending: boolean; planPending: boolean; error?: string; planError?: string; onClose: () => void; onStart: (parameters: PhaseParameters) => void; onSavePlan: (plan: FermentationPlanEntry[]) => void}> = ({open, target, plan, pending, planPending, error, planError, onClose, onStart, onSavePlan}) => {
  const planned = target ? plan.find(entry => entry.state === target) : undefined;
  const busy = pending || planPending;
  const {parameters, fields, setValidation} = usePhaseRunParameters(open ? target : null, planned, busy);
  const planWasPending = useRef(false);
  useEffect(() => { if (planPending) planWasPending.current = true; else if (open && planWasPending.current) { planWasPending.current = false; if (!planError) onClose(); } }, [planPending, planError, onClose, open]);
  if (!target) return null;
  const saveOnly = () => {
    const values = parameters();
    if (!values) return;
    const targetTemperature = values.targetTemperature ?? null;
    if (targetTemperature === null && !allowsDurationOnlyPlan(target, values.plannedDurationDays)) {
      setValidation('Eine geplante Phase benötigt eine Solltemperatur.');
      return;
    }
    onSavePlan([...plan, {...values, state: target, targetTemperature}]);
  };
  const start = () => { const values = parameters(); if (values) onStart(values); };
  return <AppDialog open={open} onClose={onClose} disableClose={busy} title={fermentationPhaseLabel(target)} icon={<PlayArrowIcon/>}
    actions={<><DialogCancelButton onClick={onClose} disabled={busy}/>{!planned && <Button className="brauhaus-button brauhaus-button-secondary" onClick={saveOnly} disabled={busy}>Nur einplanen</Button>}<PhaseStartButton busy={busy} pending={pending} onClick={start}>{planned ? 'Phase starten' : 'Hinzufügen und starten'}</PhaseStartButton></>}>
    {(error || planError) && <Alert severity="error">{error || planError}</Alert>}
    {fields}
  </AppDialog>;
};

interface PhaseRunProps {
  brewId: string;
  run: FermentationPhaseHistory;
  current?: boolean;
  effectiveDurationDays?: number | null;
  pendingIds: string[];
  errors: Record<string, string>;
  onTemperature: GuidanceProps['addTemperatureChange'];
  onNote: GuidanceProps['updatePhaseNote'];
}

const PhaseRun: React.FC<PhaseRunProps> = ({brewId, run, current = false, effectiveDurationDays, pendingIds, errors, onTemperature, onNote}) => {
  const now = usePhaseClock(current ? run.startedAt : undefined);
  const latestTarget = run.temperatureChanges.at(-1)?.targetTemperature ?? run.targetTemperature;
  const [temperature, setTemperature] = useState(latestTarget == null ? '' : String(latestTarget));
  const [note, setNote] = useState(run.note ?? '');
  useEffect(() => setTemperature(latestTarget == null ? '' : String(latestTarget)), [latestTarget]);
  useEffect(() => setNote(run.note ?? ''), [run.note]);

  const temperatureRequest = `${brewId}/temperature/${run.id}`;
  const noteRequest = `${brewId}/note/${run.id}`;
  const temperaturePending = pendingIds.includes(temperatureRequest);
  const notePending = pendingIds.includes(noteRequest);
  const target = Number(temperature);
  const canChangeTarget = !temperaturePending && temperature.trim() !== '' && Number.isFinite(target)
    && target >= -273.15 && target !== latestTarget;
  const canSaveNote = !notePending && note.trim() !== (run.note ?? '').trim();

  return <div className="fermentation-run">
    <dl className="fermentation-run-fields">
      {current ? <>
        <div><dt>Beginn</dt><dd>{timestamp(run.startedAt)}</dd></div>
        <div><dt>Bisherige Dauer</dt><dd>{durationSecondsLabel(elapsedPhaseSeconds(run.startedAt, now))}</dd></div>
      </> : <>
        <div><dt>Zeitraum</dt><dd>{timestamp(run.startedAt)} – {timestamp(run.endedAt)}</dd></div>
        <div><dt>Tatsächliche Dauer</dt><dd>{durationSecondsLabel(run.actualDurationSeconds)}</dd></div>
      </>}
      <div><dt>Geplante Dauer</dt><dd>{durationDaysLabel(current ? effectiveDurationDays : run.plannedDurationDays)}</dd></div>
    </dl>
    <div className="fermentation-run-section">
      <h5>Solltemperatur</h5>
      {(latestTarget !== run.targetTemperature || !current) && <dl className="fermentation-run-fields">
        {latestTarget !== run.targetTemperature && <div><dt>Ursprünglicher Sollwert</dt><dd>{decimal(run.targetTemperature, ' °C')}</dd></div>}
        <div><dt>{latestTarget !== run.targetTemperature ? 'Letzter Sollwert' : 'Sollwert'}</dt><dd>{decimal(latestTarget, ' °C')}</dd></div>
      </dl>}
      {current && <div className="fermentation-inline-edit">
        <FormField label="Neue Solltemperatur °C" type="number" step="0.1" value={temperature} disabled={temperaturePending} onChange={event => setTemperature(event.target.value)} />
        <button type="button" className="brauhaus-button brauhaus-button-secondary" disabled={!canChangeTarget} onClick={() => onTemperature(brewId, run.id, target)}><ThermostatIcon />Ändern</button>
        {errors[temperatureRequest] && <small role="alert">{errors[temperatureRequest]}</small>}
      </div>}
      {run.temperatureChanges.length > 0 && <div className="fermentation-temperature-history"><strong>Solltemperaturänderungen</strong><ol>{run.temperatureChanges.map((change, index) => <li key={`${change.changedAt}-${index}`}>{timestamp(change.changedAt)} · {decimal(change.targetTemperature, ' °C')}</li>)}</ol></div>}
    </div>
    <div className="fermentation-note-edit">
      <FormField label="Phasenkommentar" multiline rows={2} value={note} disabled={notePending} onChange={event => setNote(event.target.value)} />
      <button type="button" className="brauhaus-button brauhaus-button-secondary" disabled={!canSaveNote} onClick={() => onNote(brewId, run.id, note.trim() || null)}><SaveOutlinedIcon />Kommentar speichern</button>
      {errors[noteRequest] && <small role="alert">{errors[noteRequest]}</small>}
    </div>
  </div>;
};

const FermentationPhaseDetailsDialog: React.FC<{
  state: FermentationPhaseState | null;
  guidance: FermentationGuidance;
  brewId: string;
  pendingIds: string[];
  errors: Record<string, string>;
  planPending: boolean;
  planError?: string;
  active: boolean;
  allowPlanEditing: boolean;
  savingLifecycle?: boolean;
  lifecycleError?: string;
  onStart?: (parameters: PhaseParameters) => void;
  onClose: () => void;
  onSavePlan: GuidanceProps['savePlan'];
  onTemperature: GuidanceProps['addTemperatureChange'];
  onNote: GuidanceProps['updatePhaseNote'];
}> = ({state, guidance, brewId, pendingIds, errors, planPending, planError, active, allowPlanEditing, savingLifecycle, lifecycleError, onStart, onClose, onSavePlan, onTemperature, onNote}) => {
  const [editingPlan, setEditingPlan] = useState(false);
  const [temperature, setTemperature] = useState('');
  const [duration, setDuration] = useState('');
  const [note, setNote] = useState('');
  const [validation, setValidation] = useState('');
  const wasPlanPending = useRef(false);
  useEffect(() => {
    setEditingPlan(false);
    setValidation('');
  }, [state]);
  useEffect(() => {
    if (planPending) wasPlanPending.current = true;
    else if (wasPlanPending.current) {
      wasPlanPending.current = false;
      if (!planError) setEditingPlan(false);
    }
  }, [planPending, planError]);
  const plan = guidance.plan.data?.find(phase => phase.state === state);
  const busy = planPending || Boolean(savingLifecycle);
  const runForm = usePhaseRunParameters(state, plan, busy);
  if (!state) return null;
  const recipe = guidance.recipe.data?.phases?.find(phase => phase.state === state);
  const runs = guidance.phases.data?.filter(run => run.state === state) ?? [];
  const start = () => {
    if (busy || editingPlan || !onStart) return;
    const values = runForm.parameters();
    if (values) onStart(values);
  };
  const beginPlanEdit = () => {
    setTemperature(plan?.targetTemperature == null ? '' : String(plan.targetTemperature));
    setDuration(plan?.plannedDurationDays == null ? '' : String(plan.plannedDurationDays));
    setNote(plan?.note ?? '');
    setValidation('');
    setEditingPlan(true);
  };
  const savePlan = () => {
    const targetTemperature = temperature.trim() === '' ? null : Number(temperature);
    const plannedDurationDays = duration === '' ? null : Number(duration);
    const durationOnly = allowsDurationOnlyPlan(state, plannedDurationDays);
    if (targetTemperature === null ? !durationOnly : !Number.isFinite(targetTemperature) || targetTemperature < -273.15) {
      setValidation('Bitte eine gültige Solltemperatur eingeben.');
      return;
    }
    if (plannedDurationDays !== null && (!Number.isFinite(plannedDurationDays) || plannedDurationDays < 0)) {
      setValidation('Bitte eine gültige Plandauer ab 0 Tagen eingeben.');
      return;
    }
    setValidation('');
    const updatedEntry = {state, targetTemperature, plannedDurationDays, note: note.trim() || null};
    const currentPlan = guidance.plan.data ?? [];
    onSavePlan(brewId, plan
      ? currentPlan.map(entry => entry.state === state ? updatedEntry : entry)
      : [...currentPlan, updatedEntry]);
  };
  const removePlan = () => {
    if (plan && guidance.plan.data) onSavePlan(brewId, guidance.plan.data.filter(entry => entry.state !== state));
  };
  const currentRun = active ? runs.filter(run => run.endedAt === null).at(-1) : undefined;
  const effectiveDurationDays = effectivePhaseDurationDays(plan, recipe, currentRun);
  const pastRuns = runs.filter(run => run !== currentRun);
  const runProps = {brewId, pendingIds, errors, onTemperature, onNote};
  const canEditPlan = allowPlanEditing && (!active || !plan) && guidance.plan.status === 'loaded';
  return <AppDialog open onClose={onClose} disableClose={busy} title={fermentationPhaseLabel(state)} icon={<ThermostatIcon/>} maxWidth="sm" className="fermentation-phase-details" actions={<>
      <DialogCancelButton onClick={onClose} disabled={busy} label="Schließen"/>
      {onStart && <PhaseStartButton busy={busy || editingPlan} pending={savingLifecycle} onClick={start}>
        {pastRuns.some(run => run.endedAt !== null) ? 'Erneut starten' : 'Starten'}
      </PhaseStartButton>}
    </>}>
    <div className="fermentation-comparison"><div><strong>Rezept</strong><span>{guidance.recipe.status === 'error' ? 'Nicht verfügbar' : guidance.recipe.data?.phases === null ? 'Unbekannt' : recipe ? `${decimal(recipe.targetTemperature, ' °C')} / ${durationDaysLabel(recipe.plannedDurationDays)}` : 'Nicht vorgesehen'}</span></div><div><strong>Individuelle Planung</strong><span>{guidance.plan.status === 'error' ? 'Nicht verfügbar' : plan ? `${decimal(plan.targetTemperature, ' °C')} / ${durationDaysLabel(plan.plannedDurationDays)}` : 'Nicht geplant'}</span>{plan?.note && <small>{plan.note}</small>}</div></div>
    {guidance.recipe.data?.phases === null && <p className="fermentation-basis-hint">Rezeptbasis unbekannt</p>}
    {planError && <Alert severity="error">{planError}</Alert>}
    {canEditPlan && !editingPlan && <div className="fermentation-plan-actions">
      <button type="button" className="brauhaus-button brauhaus-button-secondary" disabled={busy} onClick={beginPlanEdit}>
        {plan ? <><EditIcon fontSize="small"/>Plan bearbeiten</> : <><AddIcon fontSize="small"/>Individuelle Planung hinzufügen</>}
      </button>
      {plan && <button type="button" className="brauhaus-button brauhaus-button-danger" disabled={busy} onClick={removePlan}><DeleteOutlineIcon fontSize="small"/>Aus Planung entfernen</button>}
    </div>}
    {canEditPlan && editingPlan && <div className="fermentation-plan-edit">
      {validation && <Alert severity="error">{validation}</Alert>}
      <FormField label="Solltemperatur °C" type="number" step="0.1" value={temperature} disabled={busy} onChange={event => setTemperature(event.target.value)}/>
      <FormField label="Geplante Dauer (Tage, optional)" type="number" min="0" step="0.1" value={duration} disabled={busy} onChange={event => setDuration(event.target.value)}/>
      <FormField label="Kommentar" value={note} disabled={busy} onChange={event => setNote(event.target.value)}/>
      <div className="fermentation-plan-edit__actions"><button type="button" className="brauhaus-button brauhaus-button-secondary" disabled={busy} onClick={() => setEditingPlan(false)}>Abbrechen</button><Button className="brauhaus-button brauhaus-button-primary" variant="contained" disabled={busy} onClick={savePlan} startIcon={planPending ? <CircularProgress size={18}/> : <SaveOutlinedIcon/>}>{planPending ? 'Speichert …' : 'Plan speichern'}</Button></div>
    </div>}
    {onStart && !editingPlan && <section className="fermentation-run-section">
      <h4>Neuer Durchlauf</h4>
      {lifecycleError && <Alert severity="error">{lifecycleError}</Alert>}
      {runForm.fields}
    </section>}
    {guidance.phases.status === 'error' && <Alert severity="warning">Die tatsächlichen Durchläufe sind nicht verfügbar.</Alert>}
    {active && <section className="fermentation-run-section">
      <h4>Aktueller Durchlauf</h4>
      {currentRun ? <PhaseRun key={currentRun.id} run={currentRun} current effectiveDurationDays={effectiveDurationDays} {...runProps} />
        : <dl className="fermentation-run-fields">
          <div><dt>Beginn</dt><dd>Unbekannt</dd></div>
          <div><dt>Bisherige Dauer</dt><dd>Unbekannt</dd></div>
          <div><dt>Geplante Dauer</dt><dd>{durationDaysLabel(effectiveDurationDays)}</dd></div>
        </dl>}
    </section>}
    {pastRuns.length > 0 && <section className="fermentation-run-section">
      <h4>Frühere Durchläufe</h4>
      {pastRuns.map((run, index) => runs.length > 1
        ? <details key={run.id} className="fermentation-run-disclosure">
          <summary>Durchlauf {index + 1} · {timestamp(run.startedAt)}</summary>
          <PhaseRun run={run} {...runProps} />
        </details>
        : <PhaseRun key={run.id} run={run} {...runProps} />)}
    </section>}
    {active && !currentRun && guidance.phases.status === 'loaded' &&
      <p className="fermentation-empty">Kein aktueller Durchlauf protokolliert.</p>}

  </AppDialog>;
};

const localParts = (value?: string) => { const date = value ? new Date(value) : new Date(); const pad = (part: number) => String(part).padStart(2, '0'); return {date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`, time: `${pad(date.getHours())}:${pad(date.getMinutes())}`}; };
const JournalDialog: React.FC<{open: boolean; brewId: string; entry?: FermentationJournalEntry; phases: FermentationPhaseHistory[]; pending: boolean; error?: string; onClose: () => void; onCreate: GuidanceProps['createJournalEntry']; onUpdate: GuidanceProps['updateJournalEntry']}> = ({open, brewId, entry, phases, pending, error, onClose, onCreate, onUpdate}) => {
  const [date, setDate] = useState(''); const [time, setTime] = useState(''); const [note, setNote] = useState(''); const [phaseId, setPhaseId] = useState(''); const [validation, setValidation] = useState(''); const wasPending = useRef(false);
  useEffect(() => { if (open) { const parts = localParts(entry?.observedAt); setDate(parts.date); setTime(parts.time); setNote(entry?.note ?? ''); setPhaseId(entry?.phaseHistoryId == null ? '' : String(entry.phaseHistoryId)); setValidation(''); } }, [open, entry]);
  useEffect(() => { if (pending) wasPending.current = true; else if (open && wasPending.current) { wasPending.current = false; if (!error) onClose(); } }, [pending, error, onClose, open]);
  const submit = () => { const observedAt = localDateAndTimeToOffsetIso(date, time); if (!observedAt) { setValidation('Bitte Datum und Uhrzeit vollständig angeben.'); return; } if (!note.trim()) { setValidation('Bitte eine Beobachtung eingeben.'); return; } const value = {observedAt, note: note.trim(), phaseHistoryId: phaseId ? Number(phaseId) : null}; setValidation(''); entry ? onUpdate(brewId, entry.id, value) : onCreate(brewId, value); };
  return <AppDialog open={open} onClose={onClose} disableClose={pending} title={entry ? 'Beobachtung bearbeiten' : 'Beobachtung hinzufügen'} icon={<EventNoteIcon/>} actions={<><DialogCancelButton onClick={onClose} disabled={pending}/><Button className="brauhaus-button brauhaus-button-primary" variant="contained" disabled={pending} onClick={submit} startIcon={pending ? <CircularProgress size={18}/> : <SaveOutlinedIcon/>}>{pending ? 'Speichert …' : 'Speichern'}</Button></>}>
    {error && <Alert severity="error">{error}</Alert>}{validation && <Alert severity="error">{validation}</Alert>}<div className="brauhaus-form fermentation-journal-form"><FormField label="Datum" type="date" value={date} disabled={pending} onChange={event => setDate(event.target.value)}/><FormField label="Uhrzeit" type="time" value={time} disabled={pending} onChange={event => setTime(event.target.value)}/><FormField wrapperClassName="is-full" label="Beobachtung" multiline rows={4} value={note} disabled={pending} onChange={event => setNote(event.target.value)}/><label className="brauhaus-form-field is-full"><span className="brauhaus-form-field__label">Phasendurchlauf (optional)</span><select className="brauhaus-form-control" value={phaseId} disabled={pending} onChange={event => setPhaseId(event.target.value)}><option value="">Keine Zuordnung</option>{phases.map((phase, index) => <option key={phase.id} value={phase.id}>{fermentationPhaseLabel(phase.state)} · Durchlauf {phases.filter(candidate => candidate.state === phase.state).findIndex(candidate => candidate.id === phase.id) + 1} · {timestamp(phase.startedAt)}</option>)}</select></label></div>
  </AppDialog>;
};

interface FermentationJournalProps {
  brewId: string;
  guidance: FermentationGuidance;
  pendingIds: string[];
  errors: Record<string, string>;
  onCreate: GuidanceProps['createJournalEntry'];
  onUpdate: GuidanceProps['updateJournalEntry'];
  onDelete: GuidanceProps['deleteJournalEntry'];
  presentation: 'inline' | 'dialog';
  open: boolean;
  onClose: () => void;
}

const FermentationJournal: React.FC<FermentationJournalProps> = ({brewId, guidance, pendingIds, errors, onCreate, onUpdate, onDelete, presentation, open, onClose}) => {
  const [editorOpen, setEditorOpen] = useState(false); const [editing, setEditing] = useState<FermentationJournalEntry>(); const [deleting, setDeleting] = useState<FermentationJournalEntry>();
  const entries = [...(guidance.journal.data ?? [])].sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt) || b.id - a.id); const phases = guidance.phases.data ?? [];
  const requestId = `${brewId}/journal${editing ? `/${editing.id}` : ''}`; const deleteId = deleting ? `${brewId}/journal/${deleting.id}` : '';
  useEffect(() => { if (deleting && !pendingIds.includes(deleteId) && !(guidance.journal.data ?? []).some(entry => entry.id === deleting.id) && !errors[deleteId]) setDeleting(undefined); }, [deleting, deleteId, pendingIds, errors, guidance.journal.data]);
  const content = <><div className="fermentation-journal__heading"><h4 id="fermentation-journal-title">Gärungstagebuch</h4><button type="button" className="brauhaus-button brauhaus-button-secondary" disabled={guidance.journal.status !== 'loaded'} onClick={() => { setEditing(undefined); setEditorOpen(true); }}><AddIcon/>Beobachtung</button></div>
    {guidance.journal.status === 'loading' && !guidance.journal.data && <p role="status">Gärungstagebuch wird geladen …</p>}{guidance.journal.status === 'error' && <Alert severity="warning">Das Gärungstagebuch ist nicht verfügbar. Es wird nicht als leer interpretiert.</Alert>}
    {guidance.journal.status === 'loaded' && entries.length === 0 && <p className="fermentation-empty">Noch keine Beobachtungen erfasst.</p>}
    {entries.length > 0 && <ol className="fermentation-journal-list">{entries.map(entry => { const phase = phases.find(item => item.id === entry.phaseHistoryId); return <li key={entry.id}><time dateTime={entry.observedAt}>{timestamp(entry.observedAt)}</time><p>{entry.note}</p>{phase && <small>{fermentationPhaseLabel(phase.state)} · {timestamp(phase.startedAt)}</small>}<div><button type="button" aria-label="Beobachtung bearbeiten" onClick={() => { setEditing(entry); setEditorOpen(true); }}><EditIcon/></button><button type="button" aria-label="Beobachtung löschen" onClick={() => setDeleting(entry)}><DeleteOutlineIcon/></button></div></li>; })}</ol>}
    <JournalDialog open={editorOpen} brewId={brewId} entry={editing} phases={phases} pending={pendingIds.includes(requestId)} error={errors[requestId]} onClose={() => setEditorOpen(false)} onCreate={onCreate} onUpdate={onUpdate}/>
    <ModalDialog type={DialogType.CONFIRM} open={Boolean(deleting)} header="Beobachtung löschen?" content="Die Beobachtung wird dauerhaft aus dem Gärungstagebuch entfernt." confirmLabel="Löschen" showCancelButton actionsDisabled={pendingIds.includes(deleteId)} onCancel={() => setDeleting(undefined)} onConfirm={() => { if (deleting) onDelete(brewId, deleting.id); }}/></>;
  if (presentation === 'dialog') return <AppDialog open={open} onClose={onClose} title="Tagebuch" icon={<EventNoteIcon/>} maxWidth="md" className="fermentation-journal-dialog">
    <div className="fermentation-journal fermentation-journal--dialog">{content}</div>
  </AppDialog>;
  return <section className="fermentation-card fermentation-journal" aria-labelledby="fermentation-journal-title">{content}</section>;
};

export const FermentationPhaseGuidance: React.FC<GuidanceProps> = props => {
  const [selectedPhase, setSelectedPhase] = useState<FermentationPhaseState | null>(null);
  const planRequest = `${props.brew.id}/plan`;
  const closeDetails = () => setSelectedPhase(null);
  const startPhase = props.startPhase;
  const canStart = selectedPhase && canTransitionBrew(props.brew.state, selectedPhase as eBrewState);
  return <><FermentationPhaseRail brew={props.brew} guidance={props.guidance} onSelect={setSelectedPhase}/>
    {props.guidance && <FermentationPhaseDetailsDialog state={selectedPhase} guidance={props.guidance} brewId={props.brew.id}
      pendingIds={props.pendingIds} errors={props.writeErrors} planPending={props.pendingIds.includes(planRequest)} planError={props.writeErrors[planRequest]}
      active={props.brew.state === (selectedPhase as string | null)} allowPlanEditing={props.brew.state !== eBrewState.FINISHED}
      savingLifecycle={props.savingLifecycle} lifecycleError={props.lifecycleError}
      onStart={canStart ? parameters => startPhase(selectedPhase, parameters, closeDetails) : undefined}
      onClose={closeDetails} onSavePlan={props.savePlan} onTemperature={props.addTemperatureChange} onNote={props.updatePhaseNote}/>}

  </>;
};

type FermentationJournalSectionProps = Pick<GuidanceProps, 'brew' | 'guidance' | 'pendingIds' | 'writeErrors' | 'createJournalEntry' | 'updateJournalEntry' | 'deleteJournalEntry'> & {
  presentation?: 'inline' | 'dialog';
  open?: boolean;
  onClose?: () => void;
};

export const FermentationJournalSection: React.FC<FermentationJournalSectionProps> = props => props.guidance
  ? <FermentationJournal brewId={props.brew.id} guidance={props.guidance} pendingIds={props.pendingIds} errors={props.writeErrors} onCreate={props.createJournalEntry} onUpdate={props.updateJournalEntry} onDelete={props.deleteJournalEntry} presentation={props.presentation ?? 'inline'} open={props.open ?? false} onClose={props.onClose ?? (() => undefined)}/>
  : null;
