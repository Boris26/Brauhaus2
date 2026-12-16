import isEqual from 'lodash/isEqual';
import {confirmedBubbleCursor, confirmedMeasurementCursor, mergeBubbleActivity, mergeMeasurements} from '../utils/fermentationHistory';
import {FermentationMeasurementCursor} from '../model/Fermentation';
import {FermentationActionTypes} from '../actions/fermentation.actions';
import {BubbleActivity, BubbleActivityRange, FermentationAction, FermentationDetails, FermentationGatewaySensorStatus, FermentationGuidance, FermentationJournalEntry, FermentationMeasurement} from '../model/Fermentation';

export interface BubbleActivityState {activity: BubbleActivity[]; loading: boolean; error?: string; warning?: string; selectedRange: BubbleActivityRange; loadedRange?: BubbleActivityRange; cursor?: string;}
export interface FermentationState {
  measurementCursors?: Record<string, FermentationMeasurementCursor | undefined>;
  bufferedMeasurements?: Record<string, FermentationMeasurement[]>;
  measurementErrors?: Record<string, string>;
  recoveryByBrewId?: Record<string, {loading: boolean; error?: string; warning?: string}>;
  guidanceRevisions?: Record<string, Partial<Record<keyof FermentationGuidance, number>>>;
}
export interface FermentationState { byBrewId: Record<string, FermentationDetails>; guidanceByBrewId: Record<string, FermentationGuidance>; guidancePendingIds: string[]; guidanceWriteErrors: Record<string, string>; bubbleActivityByBrewId: Record<string, BubbleActivityState>; loadingIds: string[]; savingMeasurementIds: string[]; temperatureRequests: Record<string, string>; temperatureRequestErrors: Record<string, string>; completingActionIds: string[]; completeActionErrors: Record<string, string>; skippingActionIds: string[]; skipActionErrors: Record<string, string>; assigningDeviceIds: string[]; unassigningDeviceIds: string[]; updatingDeviceDisplayNameIds: string[]; deviceDisplayNameErrors: Record<string, string>; assignmentErrors: Record<string, string>; unassignmentErrors: Record<string, string>; errors: Record<string, string>; gatewayConnected: boolean; gatewaySnapshotReady: boolean; sensorsByDeviceUid: Record<string, FermentationGatewaySensorStatus>; }
export const initialFermentationState: FermentationState = {byBrewId: {}, guidanceByBrewId: {}, guidancePendingIds: [], guidanceWriteErrors: {}, bubbleActivityByBrewId: {}, loadingIds: [], savingMeasurementIds: [], temperatureRequests: {}, temperatureRequestErrors: {}, completingActionIds: [], completeActionErrors: {}, skippingActionIds: [], skipActionErrors: {}, assigningDeviceIds: [], unassigningDeviceIds: [], updatingDeviceDisplayNameIds: [], deviceDisplayNameErrors: {}, assignmentErrors: {}, unassignmentErrors: {}, errors: {}, gatewayConnected: false, gatewaySnapshotReady: false, sensorsByDeviceUid: {}};
const add = (xs: string[], id: string) => xs.includes(id) ? xs : [...xs, id];
const remove = (xs: string[], id: string) => xs.filter(value => value !== id);
const appendMeasurements = mergeMeasurements;
const emptyGuidance = (): FermentationGuidance => ({
  recipe: {status: 'idle'}, plan: {status: 'idle'}, phases: {status: 'idle'}, journal: {status: 'idle'},
});
const guidanceRequestId = (brewId: string, operation: string, entityId?: number) => `${brewId}/${operation}${entityId == null ? '' : `/${entityId}`}`;
const clearWriteError = (errors: Record<string, string>, requestId: string) => {
  const next = {...errors}; delete next[requestId]; return next;
};
const sortJournal = (entries: FermentationJournalEntry[]) => [...entries].sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt) || b.id - a.id);
const adoptAction = (details: FermentationDetails | undefined, action: FermentationAction): FermentationDetails => {
  if (!details) return {actions: [action], measurements: [], devices: []};
  const actions = details.actions.some(item => item.actionId === action.actionId)
    ? details.actions.map(item => item.actionId === action.actionId ? action : item)
    : [...details.actions, action];
  return {...details, actions};
};
const reconcileActions = (current: FermentationAction[], incoming: FermentationAction[]): FermentationAction[] => {
  const byId = new Map(incoming.map(action => [action.actionId, action]));
  const ordered: FermentationAction[] = [];
  for (const previous of current) {
    const next = byId.get(previous.actionId);
    if (!next) continue;
    // A REST read started before a confirmed write can still report PENDING.
    const stale = previous.status !== 'PENDING' && next.status === 'PENDING';
    ordered.push(stale || isEqual(previous, next) ? previous : next);
    byId.delete(previous.actionId);
  }
  ordered.push(...Array.from(byId.values()));
  if (ordered.length === current.length && ordered.every((action, index) => action === current[index])) return current;
  return ordered.length === incoming.length && ordered.every((action, index) => action === incoming[index]) ? incoming : ordered;
};
export const fermentationActionRequestId = (brewId: string, actionId: string) => `${brewId}/${actionId}`;
export const fermentationReducer = (state = initialFermentationState, action: any): FermentationState => {
  const p = action.payload || {};
  const writtenResource: keyof FermentationGuidance | undefined = action.type === FermentationActionTypes.SAVE_PLAN_SUCCESS ? 'plan'
    : [FermentationActionTypes.ADD_TEMPERATURE_CHANGE_SUCCESS, FermentationActionTypes.UPDATE_PHASE_NOTE_SUCCESS, FermentationActionTypes.REFRESH_PHASES_SUCCESS].includes(action.type) ? 'phases'
    : [FermentationActionTypes.CREATE_JOURNAL_ENTRY_SUCCESS, FermentationActionTypes.UPDATE_JOURNAL_ENTRY_SUCCESS, FermentationActionTypes.DELETE_JOURNAL_ENTRY_SUCCESS].includes(action.type) ? 'journal' : undefined;
  if (writtenResource) state = {...state, guidanceRevisions: {...state.guidanceRevisions, [p.brewId]: {...state.guidanceRevisions?.[p.brewId], [writtenResource]: (state.guidanceRevisions?.[p.brewId]?.[writtenResource] ?? 0) + 1}}};
  switch (action.type) {
    case FermentationActionTypes.LOAD: return {...state, loadingIds: add(state.loadingIds, p.brewId), errors: {...state.errors, [p.brewId]: ''}};
    case FermentationActionTypes.LOAD_SUCCESS: {
      const current = state.byBrewId[p.brewId];
      const buffered = state.bufferedMeasurements?.[p.brewId] ?? [];
      const details = current
        ? {...p.details, measurements: mergeMeasurements(current.measurements, [...p.details.measurements, ...buffered]), actions: reconcileActions(current.actions, p.details.actions)}
        : buffered.length ? {...p.details, measurements: mergeMeasurements(p.details.measurements, buffered)} : p.details;
      const bufferedMeasurements = {...state.bufferedMeasurements}; delete bufferedMeasurements[p.brewId];
      return {...state, bufferedMeasurements, loadingIds: remove(state.loadingIds, p.brewId),
        measurementCursors: {...state.measurementCursors, [p.brewId]: confirmedMeasurementCursor(state.measurementCursors?.[p.brewId], p.details.measurements)},
        byBrewId: {...state.byBrewId, [p.brewId]: details}};
    }
    case FermentationActionTypes.LOAD_FAILURE: return {...state, loadingIds: remove(state.loadingIds, p.brewId), errors: {...state.errors, [p.brewId]: p.error}};
    case FermentationActionTypes.REFRESH_DEVICES_SUCCESS: {
      const changed = Object.entries(state.byBrewId).filter(([, details]) => !isEqual(details.devices, p.devices));
      if (!changed.length) return state;
      const byBrewId = {...state.byBrewId};
      for (const [id, details] of changed) byBrewId[id] = {...details, devices: p.devices};
      return {...state, byBrewId};
    }
    case FermentationActionTypes.REFRESH_ACTIONS_SUCCESS: {
      const details = state.byBrewId[p.brewId];
      if (!details) return state;
      const actions = reconcileActions(details.actions, p.actions);
      return actions === details.actions ? state : {...state, byBrewId: {...state.byBrewId, [p.brewId]: {...details, actions}}};
    }
    case FermentationActionTypes.CREATE_MEASUREMENT: return {...state, savingMeasurementIds: add(state.savingMeasurementIds, p.measurement.finishedBeerId), measurementErrors: {...state.measurementErrors, [p.measurement.finishedBeerId]: ''}};
    case FermentationActionTypes.CREATE_MEASUREMENT_SUCCESS: {
      const details = state.byBrewId[p.brewId];
      const saved = {...state, savingMeasurementIds: remove(state.savingMeasurementIds, p.brewId)};
      if (!details) {
        const buffered = mergeMeasurements(state.bufferedMeasurements?.[p.brewId] ?? [], [p.measurement]);
        return {...saved, bufferedMeasurements: {...state.bufferedMeasurements, [p.brewId]: buffered}};
      }
      return {...saved, byBrewId: {...state.byBrewId, [p.brewId]: {...details, measurements: appendMeasurements(details.measurements, [p.measurement])}}};
    }
    case FermentationActionTypes.CREATE_MEASUREMENT_FAILURE: return {...state, savingMeasurementIds: remove(state.savingMeasurementIds, p.brewId), measurementErrors: {...state.measurementErrors, [p.brewId]: p.error}};
    case FermentationActionTypes.REQUEST_TEMPERATURE:
      if (state.temperatureRequests[p.brewId] || Object.values(state.temperatureRequests).includes(p.deviceUid)) return state;
      return {...state, temperatureRequests: {...state.temperatureRequests, [p.brewId]: p.deviceUid}, temperatureRequestErrors: {...state.temperatureRequestErrors, [p.brewId]: ''}};
    case FermentationActionTypes.REQUEST_TEMPERATURE_SUCCESS:
    case FermentationActionTypes.REQUEST_TEMPERATURE_FAILURE: {
      if (state.temperatureRequests[p.brewId] !== p.deviceUid) return state;
      const temperatureRequests = {...state.temperatureRequests}; delete temperatureRequests[p.brewId];
      if (action.type === FermentationActionTypes.REQUEST_TEMPERATURE_FAILURE) return {...state, temperatureRequests, temperatureRequestErrors: {...state.temperatureRequestErrors, [p.brewId]: p.error}};
      const details = state.byBrewId[p.brewId];
      return {...state, temperatureRequests, byBrewId: details ? {...state.byBrewId, [p.brewId]: {...details, measurements: appendMeasurements(details.measurements, [p.measurement])}} : state.byBrewId};
    }
    case FermentationActionTypes.COMPLETE_ACTION: {
      const requestId = fermentationActionRequestId(p.brewId, p.actionId); const completeActionErrors = {...state.completeActionErrors}; delete completeActionErrors[requestId];
      return {...state, completingActionIds: add(state.completingActionIds, requestId), completeActionErrors};
    }
    case FermentationActionTypes.COMPLETE_ACTION_SUCCESS: {
      const requestId = fermentationActionRequestId(p.brewId, p.actionId);
      const details = adoptAction(state.byBrewId[p.brewId], p.action);
      return {...state, completingActionIds: remove(state.completingActionIds, requestId), byBrewId: {...state.byBrewId, [p.brewId]: details}};
    }
    case FermentationActionTypes.COMPLETE_ACTION_FAILURE: {
      const requestId = fermentationActionRequestId(p.brewId, p.actionId);
      return {...state, completingActionIds: remove(state.completingActionIds, requestId), completeActionErrors: {...state.completeActionErrors, [requestId]: p.error}};
    }
    case FermentationActionTypes.DISMISS_COMPLETE_ACTION_ERROR: {
      const completeActionErrors = {...state.completeActionErrors}; delete completeActionErrors[fermentationActionRequestId(p.brewId, p.actionId)]; return {...state, completeActionErrors};
    }
    case FermentationActionTypes.SKIP_ACTION: {
      const requestId = fermentationActionRequestId(p.brewId, p.actionId);
      return {...state, skippingActionIds: add(state.skippingActionIds, requestId), skipActionErrors: clearWriteError(state.skipActionErrors, requestId)};
    }
    case FermentationActionTypes.SKIP_ACTION_SUCCESS: {
      const requestId = fermentationActionRequestId(p.brewId, p.actionId);
      const details = adoptAction(state.byBrewId[p.brewId], p.action);
      return {...state, skippingActionIds: remove(state.skippingActionIds, requestId), byBrewId: {...state.byBrewId, [p.brewId]: details}};
    }
    case FermentationActionTypes.SKIP_ACTION_FAILURE: {
      const requestId = fermentationActionRequestId(p.brewId, p.actionId);
      return {...state, skippingActionIds: remove(state.skippingActionIds, requestId), skipActionErrors: {...state.skipActionErrors, [requestId]: p.error}};
    }
    case FermentationActionTypes.ASSIGN_DEVICE: return {...state, assigningDeviceIds: add(state.assigningDeviceIds, p.deviceId), assignmentErrors: {...state.assignmentErrors, [p.brewId]: ''}};
    case FermentationActionTypes.ASSIGN_DEVICE_SUCCESS: return {...state, assigningDeviceIds: remove(state.assigningDeviceIds, p.deviceId)};
    case FermentationActionTypes.ASSIGN_DEVICE_FAILURE: return {...state, assigningDeviceIds: remove(state.assigningDeviceIds, p.deviceId), assignmentErrors: {...state.assignmentErrors, [p.brewId]: p.error}};
    case FermentationActionTypes.UNASSIGN_DEVICE: return {...state, unassigningDeviceIds: add(state.unassigningDeviceIds, p.deviceId), unassignmentErrors: {...state.unassignmentErrors, [p.brewId]: ''}};
    case FermentationActionTypes.UNASSIGN_DEVICE_SUCCESS: return {...state, unassigningDeviceIds: remove(state.unassigningDeviceIds, p.deviceId)};
    case FermentationActionTypes.UNASSIGN_DEVICE_FAILURE: return {...state, unassigningDeviceIds: remove(state.unassigningDeviceIds, p.deviceId), unassignmentErrors: {...state.unassignmentErrors, [p.brewId]: p.error}};
    case FermentationActionTypes.UPDATE_DEVICE_DISPLAY_NAME: return {...state, updatingDeviceDisplayNameIds: add(state.updatingDeviceDisplayNameIds, p.deviceUid), deviceDisplayNameErrors: {...state.deviceDisplayNameErrors, [p.deviceUid]: ''}};
    case FermentationActionTypes.UPDATE_DEVICE_DISPLAY_NAME_SUCCESS: return {...state, updatingDeviceDisplayNameIds: remove(state.updatingDeviceDisplayNameIds, p.deviceUid)};
    case FermentationActionTypes.UPDATE_DEVICE_DISPLAY_NAME_FAILURE: return {...state, updatingDeviceDisplayNameIds: remove(state.updatingDeviceDisplayNameIds, p.deviceUid), deviceDisplayNameErrors: {...state.deviceDisplayNameErrors, [p.deviceUid]: p.error || 'Sensor-Alias konnte nicht gespeichert werden.'}};
    case FermentationActionTypes.GATEWAY_CONNECTION_CHANGED:
      return state.gatewayConnected === p.connected ? state : {...state, gatewayConnected: p.connected, gatewaySnapshotReady: false};
    case FermentationActionTypes.GATEWAY_SNAPSHOT_RECEIVED: {
      const sensors = Object.fromEntries((p.sensors || []).map((sensor: FermentationGatewaySensorStatus) => [sensor.deviceUid, sensor]));
      const sensorsByDeviceUid = isEqual(state.sensorsByDeviceUid, sensors) ? state.sensorsByDeviceUid : sensors;
      return state.gatewaySnapshotReady && sensorsByDeviceUid === state.sensorsByDeviceUid
        ? state : {...state, gatewaySnapshotReady: true, sensorsByDeviceUid};
    }
    case FermentationActionTypes.GATEWAY_SENSOR_STATUS_CHANGED:
      return p.sensor?.deviceUid && !isEqual(state.sensorsByDeviceUid[p.sensor.deviceUid], p.sensor)
        ? {...state, sensorsByDeviceUid: {...state.sensorsByDeviceUid, [p.sensor.deviceUid]: p.sensor}} : state;
    case FermentationActionTypes.GATEWAY_SENSOR_RUNTIME_CHANGED: {
      const sensor = state.sensorsByDeviceUid[p.deviceUid];
      return sensor && sensor.measurementState !== p.measurementState
        ? {...state, sensorsByDeviceUid: {...state.sensorsByDeviceUid, [p.deviceUid]: {...sensor, measurementState: p.measurementState, updatedAt: p.updatedAt}}} : state;
    }
    case FermentationActionTypes.GATEWAY_CAPABILITIES_CHANGED: {
      const sensor = state.sensorsByDeviceUid[p.deviceUid];
      const changed = Object.entries(state.byBrewId).filter(([, details]) =>
        details.devices.some(device => device.deviceUid === p.deviceUid && !isEqual(device.capabilities ?? [], p.capabilities)));
      const sensorChanged = sensor && !isEqual(sensor.capabilities ?? [], p.capabilities);
      if (!changed.length && !sensorChanged) return state;
      const byBrewId = {...state.byBrewId};
      for (const [brewId, details] of changed) {
        byBrewId[brewId] = {...details, devices: details.devices.map(device =>
          device.deviceUid === p.deviceUid ? {...device, capabilities: p.capabilities} : device)};
      }
      return {...state, byBrewId, sensorsByDeviceUid: sensorChanged
        ? {...state.sensorsByDeviceUid, [p.deviceUid]: {...sensor, capabilities: p.capabilities}} : state.sensorsByDeviceUid};
    }
    case FermentationActionTypes.RECOVER_MEASUREMENTS:
      return {...state, recoveryByBrewId: {...state.recoveryByBrewId, [p.brewId]: {loading: true}}};
    case FermentationActionTypes.RECOVER_MEASUREMENTS_FAILURE:
      return {...state, recoveryByBrewId: {...state.recoveryByBrewId, [p.brewId]: {loading: false, error: p.error}}};
    case FermentationActionTypes.RECOVER_MEASUREMENTS_SUCCESS:
    case FermentationActionTypes.MEASUREMENTS_RECEIVED: {
      const details = state.byBrewId[p.brewId];
      const recovered = action.type === FermentationActionTypes.RECOVER_MEASUREMENTS_SUCCESS;
      const next = recovered ? {...state,
        measurementCursors: {...state.measurementCursors, [p.brewId]: confirmedMeasurementCursor(state.measurementCursors?.[p.brewId], p.measurements || [])},
        recoveryByBrewId: {...state.recoveryByBrewId, [p.brewId]: {loading: false, warning: p.warning}},
      } : state;
      if (!details) return !recovered && !state.loadingIds.includes(p.brewId) && !Object.prototype.hasOwnProperty.call(state.errors, p.brewId) ? state
        : {...next, bufferedMeasurements: {...state.bufferedMeasurements, [p.brewId]: mergeMeasurements(state.bufferedMeasurements?.[p.brewId] ?? [], p.measurements || [])}};
      const measurements = appendMeasurements(details.measurements, p.measurements || []);
      return measurements === details.measurements ? next : {...next, byBrewId: {...state.byBrewId, [p.brewId]: {...details, measurements}}};
    }
    case FermentationActionTypes.BUBBLE_ACTIVITY_RECEIVED: {
      const bubble = state.bubbleActivityByBrewId[p.brewId];
      if (!bubble) return state;
      const activity = mergeBubbleActivity(bubble.activity, [p.activity]);
      return activity === bubble.activity ? state : {...state, bubbleActivityByBrewId: {...state.bubbleActivityByBrewId, [p.brewId]: {...bubble, activity}}};
    }
    case FermentationActionTypes.LOAD_GUIDANCE: {
      const current = state.guidanceByBrewId[p.brewId] ?? emptyGuidance();
      const loading = Object.fromEntries(Object.entries(current).map(([key, value]) => [key,
        p.recovery && key === 'recipe' && value.status === 'loaded' ? value : {...value, status: 'loading', error: undefined}])) as unknown as FermentationGuidance;
      return {...state, guidanceByBrewId: {...state.guidanceByBrewId, [p.brewId]: loading}};
    }
    case FermentationActionTypes.LOAD_GUIDANCE_RESULT: {
      const current = state.guidanceByBrewId[p.brewId] ?? emptyGuidance();
      const result = Object.fromEntries((Object.keys(p.result) as (keyof FermentationGuidance)[]).map(resource => [resource,
        (state.guidanceRevisions?.[p.brewId]?.[resource] ?? 0) === (p.revisions?.[resource] ?? 0) ? p.result[resource] : current[resource],
      ])) as unknown as FermentationGuidance;
      return {...state, guidanceByBrewId: {...state.guidanceByBrewId, [p.brewId]: result}};
    }
    case FermentationActionTypes.REFRESH_PHASES: {
      const current = state.guidanceByBrewId[p.brewId] ?? emptyGuidance();
      return {...state, guidanceByBrewId: {...state.guidanceByBrewId, [p.brewId]: {...current, phases: {...current.phases, status: 'loading', error: undefined}}}};
    }
    case FermentationActionTypes.REFRESH_PHASES_SUCCESS: {
      const current = state.guidanceByBrewId[p.brewId] ?? emptyGuidance();
      return {...state, guidanceByBrewId: {...state.guidanceByBrewId, [p.brewId]: {...current, phases: {status: 'loaded', data: p.phases}}}};
    }
    case FermentationActionTypes.REFRESH_PHASES_FAILURE: {
      const current = state.guidanceByBrewId[p.brewId] ?? emptyGuidance();
      return {...state, guidanceByBrewId: {...state.guidanceByBrewId, [p.brewId]: {...current, phases: {...current.phases, status: 'error', error: p.error}}}};
    }
    case FermentationActionTypes.SAVE_PLAN: {
      const requestId = guidanceRequestId(p.brewId, 'plan');
      return {...state, guidancePendingIds: add(state.guidancePendingIds, requestId), guidanceWriteErrors: clearWriteError(state.guidanceWriteErrors, requestId)};
    }
    case FermentationActionTypes.SAVE_PLAN_SUCCESS: {
      const requestId = guidanceRequestId(p.brewId, 'plan'); const current = state.guidanceByBrewId[p.brewId] ?? emptyGuidance();
      return {...state, guidancePendingIds: remove(state.guidancePendingIds, requestId), guidanceByBrewId: {...state.guidanceByBrewId, [p.brewId]: {...current, plan: {status: 'loaded', data: p.plan}}}};
    }
    case FermentationActionTypes.SAVE_PLAN_FAILURE: {
      const requestId = guidanceRequestId(p.brewId, 'plan');
      return {...state, guidancePendingIds: remove(state.guidancePendingIds, requestId), guidanceWriteErrors: {...state.guidanceWriteErrors, [requestId]: p.error}};
    }
    case FermentationActionTypes.ADD_TEMPERATURE_CHANGE:
    case FermentationActionTypes.UPDATE_PHASE_NOTE: {
      const operation = action.type === FermentationActionTypes.ADD_TEMPERATURE_CHANGE ? 'temperature' : 'note';
      const requestId = guidanceRequestId(p.brewId, operation, p.phaseId);
      return {...state, guidancePendingIds: add(state.guidancePendingIds, requestId), guidanceWriteErrors: clearWriteError(state.guidanceWriteErrors, requestId)};
    }
    case FermentationActionTypes.ADD_TEMPERATURE_CHANGE_SUCCESS:
    case FermentationActionTypes.UPDATE_PHASE_NOTE_SUCCESS: {
      const operation = action.type === FermentationActionTypes.ADD_TEMPERATURE_CHANGE_SUCCESS ? 'temperature' : 'note';
      const requestId = guidanceRequestId(p.brewId, operation, p.phaseId); const current = state.guidanceByBrewId[p.brewId] ?? emptyGuidance();
      const phases = current.phases.data?.map(phase => phase.id !== p.phaseId ? phase : action.type === FermentationActionTypes.ADD_TEMPERATURE_CHANGE_SUCCESS
        ? {...phase, temperatureChanges: phase.temperatureChanges.some(change => change.changedAt === p.change.changedAt && change.targetTemperature === p.change.targetTemperature) ? phase.temperatureChanges : [...phase.temperatureChanges, p.change]}
        : {...phase, note: p.note}) ?? [];
      return {...state, guidancePendingIds: remove(state.guidancePendingIds, requestId), guidanceByBrewId: {...state.guidanceByBrewId, [p.brewId]: {...current, phases: {status: 'loaded', data: phases}}}};
    }
    case FermentationActionTypes.ADD_TEMPERATURE_CHANGE_FAILURE:
    case FermentationActionTypes.UPDATE_PHASE_NOTE_FAILURE: {
      const operation = action.type === FermentationActionTypes.ADD_TEMPERATURE_CHANGE_FAILURE ? 'temperature' : 'note';
      const requestId = guidanceRequestId(p.brewId, operation, p.phaseId);
      return {...state, guidancePendingIds: remove(state.guidancePendingIds, requestId), guidanceWriteErrors: {...state.guidanceWriteErrors, [requestId]: p.error}};
    }
    case FermentationActionTypes.CREATE_JOURNAL_ENTRY:
    case FermentationActionTypes.UPDATE_JOURNAL_ENTRY:
    case FermentationActionTypes.DELETE_JOURNAL_ENTRY: {
      const entityId = action.type === FermentationActionTypes.CREATE_JOURNAL_ENTRY ? undefined : p.entryId;
      const requestId = guidanceRequestId(p.brewId, 'journal', entityId);
      return {...state, guidancePendingIds: add(state.guidancePendingIds, requestId), guidanceWriteErrors: clearWriteError(state.guidanceWriteErrors, requestId)};
    }
    case FermentationActionTypes.CREATE_JOURNAL_ENTRY_SUCCESS:
    case FermentationActionTypes.UPDATE_JOURNAL_ENTRY_SUCCESS: {
      const isCreate = action.type === FermentationActionTypes.CREATE_JOURNAL_ENTRY_SUCCESS;
      const requestId = guidanceRequestId(p.brewId, 'journal', isCreate ? undefined : p.entry.id); const current = state.guidanceByBrewId[p.brewId] ?? emptyGuidance();
      const existing = current.journal.data ?? [];
      const journal = sortJournal(existing.some(entry => entry.id === p.entry.id)
        ? existing.map(entry => entry.id === p.entry.id ? p.entry : entry) : [...existing, p.entry]);
      return {...state, guidancePendingIds: remove(state.guidancePendingIds, requestId), guidanceByBrewId: {...state.guidanceByBrewId, [p.brewId]: {...current, journal: {status: 'loaded', data: journal}}}};
    }
    case FermentationActionTypes.DELETE_JOURNAL_ENTRY_SUCCESS: {
      const requestId = guidanceRequestId(p.brewId, 'journal', p.entryId); const current = state.guidanceByBrewId[p.brewId] ?? emptyGuidance();
      const journal = (current.journal.data ?? []).filter(entry => entry.id !== p.entryId);
      return {...state, guidancePendingIds: remove(state.guidancePendingIds, requestId), guidanceByBrewId: {...state.guidanceByBrewId, [p.brewId]: {...current, journal: {status: 'loaded', data: journal}}}};
    }
    case FermentationActionTypes.CREATE_JOURNAL_ENTRY_FAILURE:
    case FermentationActionTypes.UPDATE_JOURNAL_ENTRY_FAILURE:
    case FermentationActionTypes.DELETE_JOURNAL_ENTRY_FAILURE: {
      const entityId = action.type === FermentationActionTypes.CREATE_JOURNAL_ENTRY_FAILURE ? undefined : p.entryId;
      const requestId = guidanceRequestId(p.brewId, 'journal', entityId);
      return {...state, guidancePendingIds: remove(state.guidancePendingIds, requestId), guidanceWriteErrors: {...state.guidanceWriteErrors, [requestId]: p.error}};
    }
    case FermentationActionTypes.LOAD_BUBBLE_ACTIVITY: {
      const current = state.bubbleActivityByBrewId[p.brewId];
      return {...state, bubbleActivityByBrewId: {...state.bubbleActivityByBrewId, [p.brewId]: {...current, activity: current?.activity ?? [], loading: true, error: undefined, selectedRange: p.range}}};
    }
    case FermentationActionTypes.LOAD_BUBBLE_ACTIVITY_SUCCESS: {
      if (state.bubbleActivityByBrewId[p.brewId]?.selectedRange !== p.range) return state;
      const current = state.bubbleActivityByBrewId[p.brewId];
      const merged = mergeBubbleActivity(current.activity, p.activity);
      const activity = p.from ? merged.filter(value => Date.parse(value.windowEndedAt) >= Date.parse(p.from)) : merged;
      return {...state, bubbleActivityByBrewId: {...state.bubbleActivityByBrewId, [p.brewId]: {activity, loading: false, selectedRange: p.range, loadedRange: p.range,
        cursor: confirmedBubbleCursor(current.loadedRange === p.range ? current.cursor : undefined, p.activity), warning: p.warning}}};
    }
    case FermentationActionTypes.LOAD_BUBBLE_ACTIVITY_FAILURE:
      if (state.bubbleActivityByBrewId[p.brewId]?.selectedRange !== p.range) return state;
      return {...state, bubbleActivityByBrewId: {...state.bubbleActivityByBrewId, [p.brewId]: {...state.bubbleActivityByBrewId[p.brewId], loading: false, error: p.error}}};
    default: return state;
  }
};
