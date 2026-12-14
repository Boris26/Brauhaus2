import isEqual from 'lodash/isEqual';
import {FermentationActionTypes} from '../actions/fermentation.actions';
import {BubbleActivity, BubbleActivityRange, FermentationAction, FermentationDetails, FermentationGatewaySensorStatus, FermentationGuidance, FermentationJournalEntry, FermentationMeasurement, FermentationMeasurementCursor, latestMeasurementCursor, measurementCursor} from '../model/Fermentation';
import {relativeFermentationDomain} from '../utils/fermentationChartTime';

export interface BubbleActivityState {activity: BubbleActivity[]; loading: boolean; error?: string; selectedRange: BubbleActivityRange;}
export interface FermentationState {
  measurementCursors: Record<string, FermentationMeasurementCursor | undefined>;
  pendingMeasurements: Record<string, FermentationMeasurement[]>;
  measurementRecoveryErrors: Record<string, string>;
  byBrewId: Record<string, FermentationDetails>; guidanceByBrewId: Record<string, FermentationGuidance>; guidancePendingIds: string[]; guidanceWriteErrors: Record<string, string>; bubbleActivityByBrewId: Record<string, BubbleActivityState>; loadingIds: string[]; savingMeasurementIds: string[]; temperatureRequests: Record<string, string>; temperatureRequestErrors: Record<string, string>; completingActionIds: string[]; completeActionErrors: Record<string, string>; skippingActionIds: string[]; skipActionErrors: Record<string, string>; assigningDeviceIds: string[]; unassigningDeviceIds: string[]; updatingDeviceDisplayNameIds: string[]; deviceDisplayNameErrors: Record<string, string>; assignmentErrors: Record<string, string>; unassignmentErrors: Record<string, string>; errors: Record<string, string>; gatewayConnected: boolean; gatewaySnapshotReady: boolean; sensorsByDeviceUid: Record<string, FermentationGatewaySensorStatus>; }
export const initialFermentationState: FermentationState = {measurementCursors: {}, pendingMeasurements: {}, measurementRecoveryErrors: {}, byBrewId: {}, guidanceByBrewId: {}, guidancePendingIds: [], guidanceWriteErrors: {}, bubbleActivityByBrewId: {}, loadingIds: [], savingMeasurementIds: [], temperatureRequests: {}, temperatureRequestErrors: {}, completingActionIds: [], completeActionErrors: {}, skippingActionIds: [], skipActionErrors: {}, assigningDeviceIds: [], unassigningDeviceIds: [], updatingDeviceDisplayNameIds: [], deviceDisplayNameErrors: {}, assignmentErrors: {}, unassignmentErrors: {}, errors: {}, gatewayConnected: false, gatewaySnapshotReady: false, sensorsByDeviceUid: {}};
const add = (xs: string[], id: string) => xs.includes(id) ? xs : [...xs, id];
const remove = (xs: string[], id: string) => xs.filter(value => value !== id);
const appendMeasurements = (current: FermentationMeasurement[], incoming: FermentationMeasurement[]) => {
  const knownIds = new Set(current.map(measurement => measurement.id));
  const additions = incoming.filter(measurement => {
    if (knownIds.has(measurement.id)) return false;
    knownIds.add(measurement.id);
    return true;
  });
  return additions.length === 0 ? current : [...current, ...additions].sort((a, b) => Date.parse(a.measuredAt) - Date.parse(b.measuredAt));
};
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
const receiveMeasurements = (state: FermentationState, brewId: string, incoming: FermentationMeasurement[]): FermentationState => {
  const details = state.byBrewId[brewId];
  if (details) {
    const measurements = appendMeasurements(details.measurements, incoming);
    if (measurements === details.measurements) return state;
    return {...state, byBrewId: {...state.byBrewId, [brewId]: {...details, measurements}}};
  }
  const pending = state.pendingMeasurements[brewId];
  if (!pending || incoming.length === 0) return state;
  const measurements = appendMeasurements(pending, incoming);
  return measurements === pending ? state : {...state, pendingMeasurements: {...state.pendingMeasurements, [brewId]: measurements}};
};
const bubbleKey = (activity: BubbleActivity): string => JSON.stringify([activity.deviceId, activity.sequence]);
const trimBubbleActivity = (activity: BubbleActivity[], range: BubbleActivityRange, now: number): BubbleActivity[] => {
  const domain = relativeFermentationDomain(range, now);
  return domain ? activity.filter(row => Date.parse(row.windowEndedAt) >= domain[0]) : activity;
};
export const fermentationActionRequestId = (brewId: string, actionId: string) => `${brewId}/${actionId}`;
export const fermentationReducer = (state = initialFermentationState, action: any): FermentationState => {
  const p = action.payload || {};
  switch (action.type) {
    case FermentationActionTypes.LOAD: {
      const {brewId} = p;
      const needsPending = !state.byBrewId[brewId] && !state.pendingMeasurements[brewId];
      return {...state, loadingIds: add(state.loadingIds, brewId), errors: {...state.errors, [brewId]: ''},
        pendingMeasurements: needsPending ? {...state.pendingMeasurements, [brewId]: []} : state.pendingMeasurements};
    }
    case FermentationActionTypes.LOAD_SUCCESS: {
      const {brewId, details} = p;
      const {[brewId]: pending, ...pendingMeasurements} = state.pendingMeasurements;
      const cursor = latestMeasurementCursor(state.measurementCursors[brewId], measurementCursor(details.measurements));
      const current = state.byBrewId[brewId];
      const measurements = appendMeasurements(details.measurements, [...(current?.measurements ?? []), ...(pending ?? [])]);
      const actions = current ? reconcileActions(current.actions, details.actions) : details.actions;
      const mergedDetails = measurements === details.measurements && actions === details.actions ? details : {...details, measurements, actions};
      return {...state, pendingMeasurements, loadingIds: remove(state.loadingIds, brewId),
        measurementCursors: cursor ? {...state.measurementCursors, [brewId]: cursor} : state.measurementCursors,
        byBrewId: {...state.byBrewId, [brewId]: mergedDetails}};
    }
    case FermentationActionTypes.LOAD_FAILURE:
      return {...state, loadingIds: remove(state.loadingIds, p.brewId), errors: {...state.errors, [p.brewId]: p.error}};
    case FermentationActionTypes.REFRESH_DEVICES_SUCCESS: {
      const byBrewId = Object.fromEntries(Object.entries(state.byBrewId).map(([id, details]) => [id, {...details, devices: p.devices}]));
      return Object.keys(byBrewId).length ? {...state, byBrewId} : state;
    }
    case FermentationActionTypes.REFRESH_ACTIONS_SUCCESS: {
      const details = state.byBrewId[p.brewId];
      if (!details) return state;
      const actions = reconcileActions(details.actions, p.actions);
      return actions === details.actions ? state : {...state, byBrewId: {...state.byBrewId, [p.brewId]: {...details, actions}}};
    }
    case FermentationActionTypes.CREATE_MEASUREMENT: return {...state, savingMeasurementIds: add(state.savingMeasurementIds, p.measurement.finishedBeerId), errors: {...state.errors, [p.measurement.finishedBeerId]: ''}};
    case FermentationActionTypes.CREATE_MEASUREMENT_SUCCESS: {
      const received = receiveMeasurements(state, p.brewId, [p.measurement]);
      return {...received, savingMeasurementIds: remove(state.savingMeasurementIds, p.brewId)};
    }
    case FermentationActionTypes.CREATE_MEASUREMENT_FAILURE: return {...state, savingMeasurementIds: remove(state.savingMeasurementIds, p.brewId), errors: {...state.errors, [p.brewId]: p.error}};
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
    case FermentationActionTypes.GATEWAY_CONNECTION_CHANGED: return {...state, gatewayConnected: p.connected, gatewaySnapshotReady: false};
    case FermentationActionTypes.GATEWAY_SNAPSHOT_RECEIVED: return {...state, gatewaySnapshotReady: true, sensorsByDeviceUid: Object.fromEntries((p.sensors || []).map((sensor: FermentationGatewaySensorStatus) => [sensor.deviceUid, sensor]))};
    case FermentationActionTypes.GATEWAY_SENSOR_STATUS_CHANGED: return p.sensor?.deviceUid ? {...state, sensorsByDeviceUid: {...state.sensorsByDeviceUid, [p.sensor.deviceUid]: p.sensor}} : state;
    case FermentationActionTypes.GATEWAY_SENSOR_RUNTIME_CHANGED: {
      const sensor = state.sensorsByDeviceUid[p.deviceUid];
      return sensor ? {...state, sensorsByDeviceUid: {...state.sensorsByDeviceUid, [p.deviceUid]: {...sensor, measurementState: p.measurementState, updatedAt: p.updatedAt}}} : state;
    }
    case FermentationActionTypes.MEASUREMENTS_RECEIVED:
      return receiveMeasurements(state, p.brewId, p.measurements);
    case FermentationActionTypes.RECOVER_MEASUREMENTS_SUCCESS: {
      const received = receiveMeasurements(state, p.brewId, p.measurements);
      const cursor = latestMeasurementCursor(state.measurementCursors[p.brewId], measurementCursor(p.measurements));
      return {...received, measurementCursors: cursor ? {...received.measurementCursors, [p.brewId]: cursor} : received.measurementCursors,
        measurementRecoveryErrors: {...received.measurementRecoveryErrors, [p.brewId]: ''}};
    }
    case FermentationActionTypes.RECOVER_MEASUREMENTS_FAILURE:
      return {...state, measurementRecoveryErrors: {...state.measurementRecoveryErrors, [p.brewId]: p.error}};
    case FermentationActionTypes.BUBBLE_ACTIVITY_RECEIVED: {
      const bubble = state.bubbleActivityByBrewId[p.brewId];
      if (!bubble || bubble.activity.some(item => item.deviceId === p.activity.deviceId && item.sequence === p.activity.sequence)) return state;
      const activity = trimBubbleActivity([...bubble.activity, p.activity], bubble.selectedRange, p.now);
      return {...state, bubbleActivityByBrewId: {...state.bubbleActivityByBrewId, [p.brewId]: {...bubble, activity}}};
    }
    case FermentationActionTypes.LOAD_GUIDANCE: {
      const current = state.guidanceByBrewId[p.brewId] ?? emptyGuidance();
      const loading = Object.fromEntries(Object.entries(current).map(([key, value]) => [key, {...value, status: 'loading', error: undefined}])) as unknown as FermentationGuidance;
      return {...state, guidanceByBrewId: {...state.guidanceByBrewId, [p.brewId]: loading}};
    }
    case FermentationActionTypes.LOAD_GUIDANCE_RESULT:
      return {...state, guidanceByBrewId: {...state.guidanceByBrewId, [p.brewId]: p.result}};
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
        ? {...phase, temperatureChanges: [...phase.temperatureChanges, p.change]}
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
      const journal = sortJournal(isCreate ? [...existing, p.entry] : existing.map(entry => entry.id === p.entry.id ? p.entry : entry));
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
    case FermentationActionTypes.LOAD_BUBBLE_ACTIVITY: return {...state, bubbleActivityByBrewId: {...state.bubbleActivityByBrewId, [p.brewId]: {activity: state.bubbleActivityByBrewId[p.brewId]?.activity ?? [], loading: true, selectedRange: p.range}}};
    case FermentationActionTypes.LOAD_BUBBLE_ACTIVITY_SUCCESS: {
      const bubble = state.bubbleActivityByBrewId[p.brewId];
      if (bubble?.selectedRange !== p.range) return state;
      const merged = new Map<string, BubbleActivity>();
      for (const activity of bubble.activity) merged.set(bubbleKey(activity), activity);
      for (const activity of p.activity) merged.set(bubbleKey(activity), activity);
      const activity = trimBubbleActivity(Array.from(merged.values()), bubble.selectedRange, p.now);
      return {...state, bubbleActivityByBrewId: {...state.bubbleActivityByBrewId, [p.brewId]: {...bubble, activity, loading: false, error: undefined}}};
    }
    case FermentationActionTypes.LOAD_BUBBLE_ACTIVITY_FAILURE: {
      const bubble = state.bubbleActivityByBrewId[p.brewId];
      if (bubble?.selectedRange !== p.range) return state;
      return {...state, bubbleActivityByBrewId: {...state.bubbleActivityByBrewId, [p.brewId]: {...bubble, loading: false, error: p.error}}};
    }
    default: return state;
  }
};
