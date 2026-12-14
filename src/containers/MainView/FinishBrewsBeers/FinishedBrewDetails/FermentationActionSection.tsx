import React, {useMemo, useState} from 'react';
import {Button} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import EventNoteIcon from '@mui/icons-material/EventNote';
import ScheduleIcon from '@mui/icons-material/Schedule';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import AppDialog, {DialogCancelButton} from '../../../../components/AppDialog/AppDialog';
import ProcessArrowBar from '../../../../components/ProcessArrowBar/ProcessArrowBar';
import {FermentationAction} from '../../../../model/Fermentation';
import {isTimeTriggerUnit, TriggerType} from '../../../../model/FermentationRecipeAction';
import {fermentationActionRequestId} from '../../../../reducers/fermentationReducer';
import {actionAmountLabel, actionTriggerLabel, actionTypeLabel, canCompleteAction, contactStatus, contactTimeLabel, isActionDue} from '../../../../utils/fermentation';

interface Props {
  brewId: string;
  loading?: boolean;
  error?: string;
  startedAt?: string | null;
  actions: FermentationAction[];
  definitions?: FermentationAction[];
  historical: boolean;
  completing: string[];
  skipping: string[];
  skipErrors: Record<string, string>;
  complete: (brewId: string, actionId: string) => void;
  skip: (brewId: string, actionId: string) => void;
}

const actionAppearance = {
  completed: {tone: 'success', icon: <CheckCircleOutlineIcon />, status: 'Bestätigt'},
  skipped: {tone: 'neutral', icon: <SkipNextIcon />, status: 'Übersprungen', dashed: true},
  due: {tone: 'highlight', icon: <ErrorOutlineIcon />, status: 'Jetzt fällig'},
  warning: {tone: 'warning', icon: <ScheduleIcon />, status: 'Bald fällig'},
  planned: {tone: 'neutral', icon: <EventNoteIcon />, status: 'Geplant'},
} as const;

const appearance = (action: FermentationAction) => {
  if (action.status === 'COMPLETED') return actionAppearance.completed;
  if (action.status === 'SKIPPED') return actionAppearance.skipped;
  if (isActionDue(action)) return actionAppearance.due;
  return action.warningActive === true ? actionAppearance.warning : actionAppearance.planned;
};

const dateFormat = new Intl.DateTimeFormat('de-DE', {dateStyle: 'short', timeStyle: 'short'});
const date = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : undefined;
const minutesPerUnit = {MINUTES: 1, HOURS: 60, DAYS: 1440};
const scheduledTime = (action: FermentationAction, startedAt?: string | null) => {
  if (action.triggerType !== TriggerType.TIME_OFFSET || !startedAt || !Number.isFinite(action.triggerValue)
    || !isTimeTriggerUnit(action.triggerUnit)) return undefined;
  const time = new Date(Date.parse(startedAt) + Number(action.triggerValue) * minutesPerUnit[action.triggerUnit] * 60_000);
  return Number.isFinite(time.getTime()) ? dateFormat.format(time) : undefined;
};

const FermentationActionSection = React.memo(({
  brewId, loading, error, startedAt, actions, definitions, historical, completing, skipping, skipErrors, complete, skip,
}: Props) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const title = historical ? 'Historische Gärungsaktionen' : 'Gärungsaktionen';
  const items = useMemo(() => {
    const byId = new Map(actions.map(action => [action.actionId, action]));
    const ordered: FermentationAction[] = [];
    // The batch snapshot carries the definition order even if runtime rows arrive in another order.
    definitions?.forEach(definition => {
      const action = byId.get(definition.actionId);
      if (action) {
        ordered.push(action);
        byId.delete(definition.actionId);
      }
    });
    byId.forEach(action => ordered.push(action));
    return ordered.map(action => {
      const {icon, ...style} = appearance(action);
      const statusTooltip = style.status === 'Bald fällig' ? style.status : undefined;
      return {
        id: action.actionId, label: action.name || 'Unbenannte Aktion',
        value: actionAmountLabel(action.amount, action.unit),
        ...style, statusTooltip, icon: <span title={statusTooltip ? undefined : style.status} style={{display: 'inline-flex'}}>{icon}</span>,
      };
    });
  }, [actions, definitions]);

  const selected = actions.find(action => action.actionId === selectedId);
  const close = () => setSelectedId(null);
  const requestId = selected ? fermentationActionRequestId(brewId, selected.actionId) : '';
  const isCompleting = completing.includes(requestId);
  const isSkipping = skipping.includes(requestId);
  const busy = isCompleting || isSkipping;
  const mayAct = selected && !historical && selected.status === 'PENDING';
  const contact = selected && contactStatus(selected);
  const triggerTime = selected && scheduledTime(selected, startedAt);
  const standTime = selected && contactTimeLabel(selected);
  const amount = selected && actionAmountLabel(selected.amount, selected.unit);

  if (!items.length && !loading && !error) return null;

  return <section className="fermentation-card fermentation-rail-section" aria-labelledby="fermentation-actions-title">
    <h4 id="fermentation-actions-title">{title}</h4>
    {items.length > 0 ? <ProcessArrowBar compact label={title} items={items} onSelect={setSelectedId} />
      : <p role={error ? "alert" : "status"}>{error ? "Gärungsaktionen konnten nicht geladen werden." : "Gärungsaktionen werden geladen …"}</p>}
    {selected && <AppDialog open title={selected.name || 'Unbenannte Aktion'} maxWidth="xs" className="fermentation-compact-dialog" onClose={close} actions={<>
      <DialogCancelButton onClick={close} label="Schließen" />
      {mayAct && <>
        <Button className="brauhaus-button brauhaus-button-secondary" disabled={busy} onClick={() => skip(brewId, selected.actionId)}>
          {isSkipping ? 'Wird übersprungen …' : 'Überspringen'}
        </Button>
        {canCompleteAction(selected) && <Button className="brauhaus-button brauhaus-button-primary" disabled={busy} onClick={() => complete(brewId, selected.actionId)}>
          {isCompleting ? 'Wird gespeichert …' : 'Zugabe bestätigen'}
        </Button>}
      </>}
    </>}>
      <dl className="fermentation-detail-fields">
        <div><dt>Kategorie</dt><dd>{actionTypeLabel(selected.sourceType)}</dd></div>
        {amount && <div><dt>Menge</dt><dd>{amount}</dd></div>}
        <div><dt>Status</dt><dd aria-live="polite">{appearance(selected).status}</dd></div>
        <div><dt>Auslöser</dt><dd>{actionTriggerLabel(selected)}</dd></div>
        {triggerTime && <div><dt>Geplanter Auslösezeitpunkt</dt><dd>{triggerTime}</dd></div>}
        {selected.triggerType === TriggerType.PLATO_THRESHOLD && Number.isFinite(selected.latestPlato) &&
          <div><dt>Letzter Plato-Wert</dt><dd>{selected.latestPlato?.toLocaleString('de-DE')} °P</dd></div>}
        {standTime && <div><dt>Standzeit</dt><dd>{standTime}</dd></div>}
        {date(selected.completedAt) && <div><dt>Bestätigt am</dt><dd>{date(selected.completedAt)}</dd></div>}
        {date(selected.skippedAt) && <div><dt>Übersprungen am</dt><dd>{date(selected.skippedAt)}</dd></div>}
        {contact && <div><dt>Standzeit endet{contact === 'ended' ? 'e' : ''}</dt><dd>{date(selected.contactEndsAt)}</dd></div>}
      </dl>
      {!historical && skipErrors[requestId] && <p className="fermentation-error" role="alert">{skipErrors[requestId]}</p>}
    </AppDialog>}
  </section>;
});

export default FermentationActionSection;
