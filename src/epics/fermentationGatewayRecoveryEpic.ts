import isEqual from 'lodash/isEqual';
import {ofType} from 'redux-observable';
import {defer, Observable} from 'rxjs';
import {mergeMap} from 'rxjs/operators';
import {BeerActions} from '../actions/actions';
import {FermentationActions as A, FermentationActionTypes as F} from '../actions/fermentation.actions';
import type {FermentationDevice, FermentationGatewaySensorStatus} from '../model/Fermentation';
import type {RootState} from '../reducers/rootReducer';
import {debugMetrics} from '../utils/debugMetrics';
import {GatewayRecovery, GatewayRecoveryResource, recoveryResources} from '../utils/FermentationGatewayWebSocketController';

const invalidationResources: Record<string, GatewayRecoveryResource> = {
  MEASUREMENT: 'measurements',
  BUBBLE_ACTIVITY: 'activity',
  STATE: 'state',
  RECIPE_ACTIONS: 'actions',
};

type ReadAction = ReturnType<typeof A.recoverMeasurements | typeof A.loadBubbleActivity
  | typeof A.loadGuidance | typeof A.refreshActions | typeof A.refreshDevices | typeof BeerActions.getFinishedBeers>;

export const gatewayAssignmentMismatch = (sensors: FermentationGatewaySensorStatus[], devices: FermentationDevice[]) =>
  sensors.some(sensor => {
    if (sensor.status !== 'ASSIGNED' && sensor.status !== 'REGISTERED' && sensor.status !== 'UNASSIGNED') return false;
    const matches = devices.filter(device => device.deviceUid === sensor.deviceUid);
    return !matches.length || matches.some(device => (device.activeAssignment?.beerId ?? null) !== (sensor.beerId ?? null));
  });

/** Remember gaps in cached brews. Only the open detail view needs to recover immediately. */
export const refreshFermentationAfterGatewayDataEpic = (action$: Observable<any>, state$: {value: RootState}): Observable<any> => defer(() => {
  let visibleBrew: string | undefined;
  let awaitingSnapshot = true;
  let hadSnapshot = false;
  let watermark: GatewayRecovery | undefined;
  let snapshotAssignments: Record<string, string | null> | undefined;
  let finishedBeersInvalidated = false;
  const dirtyByBrew = new Map<string, Set<GatewayRecoveryResource>>();
  const failedByBrew = new Map<string, Set<GatewayRecoveryResource>>();
  const add = (pending: typeof dirtyByBrew, brew: string, resource: GatewayRecoveryResource) => {
    const resources = pending.get(brew) ?? new Set<GatewayRecoveryResource>();
    resources.add(resource);
    pending.set(brew, resources);
  };
  const retryOnDemand = (brew: string | undefined) => {
    if (!brew) return;
    failedByBrew.get(brew)?.forEach(resource => add(dirtyByBrew, brew, resource));
    failedByBrew.delete(brew);
  };

  return action$.pipe(
    ofType<any, string>(F.VIEW_OPENED, F.VIEW_CLOSED, F.GATEWAY_CONNECTION_CHANGED, F.GATEWAY_SNAPSHOT_RECEIVED,
      F.GATEWAY_DATA_CHANGED, F.MEASUREMENTS_RECEIVED, F.BUBBLE_ACTIVITY_RECEIVED, F.LOAD, F.LOAD_GUIDANCE,
      F.LOAD_BUBBLE_ACTIVITY, F.RECOVER_MEASUREMENTS_SUCCESS, F.RECOVER_MEASUREMENTS_FAILURE,
      F.LOAD_BUBBLE_ACTIVITY_SUCCESS, F.LOAD_BUBBLE_ACTIVITY_FAILURE, F.LOAD_GUIDANCE_RESULT,
      F.REFRESH_ACTIONS_SUCCESS, F.REFRESH_ACTIONS_FAILURE, BeerActions.ActionTypes.DELETE_FINISHED_BEER_SUCCESS,
      BeerActions.ActionTypes.GET_FINISHED_BEERS_SUCCESS, BeerActions.ActionTypes.GET_FINISHED_BEERS_FAILURE),
    mergeMap(action => {
      const current = state$.value.fermentationReducer;
      const {byBrewId, guidanceByBrewId, bubbleActivityByBrewId, loadingIds} = current;
      const hasDetails = (brewId: string) => Boolean(byBrewId[brewId]) || loadingIds.includes(brewId);
      const mark = (brew: string, resource: GatewayRecoveryResource) => {
        if (hasDetails(brew) || guidanceByBrewId?.[brew] || bubbleActivityByBrewId[brew]
          || current.recoveryByBrewId?.[brew] || current.errors?.[brew]) add(dirtyByBrew, brew, resource);
      };
      const markCached = (resources: readonly GatewayRecoveryResource[]) => {
        if (!resources.length) return;
        const cache = new Set([...Object.keys(byBrewId), ...loadingIds, ...Object.keys(guidanceByBrewId ?? {}),
          ...Object.keys(bubbleActivityByBrewId), ...Object.keys(current.recoveryByBrewId ?? {}),
          ...Object.keys(current.errors ?? {}).filter(id => current.errors[id])]);
        cache.forEach(brew => {
          for (const resource of resources) add(dirtyByBrew, brew, resource);
        });
      };
      const reads: ReadAction[] = [];
      const refreshDevices = () => {
        if (visibleBrew && hasDetails(visibleBrew) && !reads.some(read => read.type === F.REFRESH_DEVICES)) reads.push(A.refreshDevices());
      };
      const refreshState = () => {
        const beer = state$.value.beerDataReducer;
        if (beer?.isFetchingFinishedBrews) finishedBeersInvalidated = true;
        else if (beer?.finishedBrews) reads.push(BeerActions.getFinishedBeers(true));
        refreshDevices();
      };
      const flushVisible = (reason: string) => {
        const brew = visibleBrew;
        const dirty = brew && dirtyByBrew.get(brew);
        if (brew && dirty) {
          const activity = bubbleActivityByBrewId[brew];
          if (dirty.has('measurements') && (hasDetails(brew) || current.errors?.[brew])) reads.push(A.recoverMeasurements(brew));
          if (dirty.has('activity') && activity) reads.push(A.loadBubbleActivity(brew, activity.selectedRange, true));
          if (dirty.has('state') && guidanceByBrewId?.[brew]) reads.push(A.loadGuidance(brew, true));
          if (dirty.has('actions') && hasDetails(brew)) reads.push(A.refreshActions(brew, true));
          dirtyByBrew.delete(brew);
        }
        if (reads.length) debugMetrics.communicationEvent('fermentation-gateway', 'recovery-scheduled', {
          reason, resourceGroups: reads.length, actions: reads.map(read => read.type),
        });
        return reads;
      };

      switch (action.type) {
        case F.VIEW_OPENED:
          visibleBrew = action.payload.brewId;
          retryOnDemand(visibleBrew);
          if (visibleBrew && byBrewId[visibleBrew] && gatewayAssignmentMismatch(
            Object.values(current.sensorsByDeviceUid ?? {}), byBrewId[visibleBrew].devices,
          )) refreshDevices();
          return flushVisible('view-opened');
        case F.VIEW_CLOSED:
          if (visibleBrew === action.payload.brewId) visibleBrew = undefined;
          return [];
        case BeerActions.ActionTypes.DELETE_FINISHED_BEER_SUCCESS:
          dirtyByBrew.delete(action.payload.deletedFinishedBrewId);
          failedByBrew.delete(action.payload.deletedFinishedBrewId);
          return [];
        case BeerActions.ActionTypes.GET_FINISHED_BEERS_SUCCESS:
        case BeerActions.ActionTypes.GET_FINISHED_BEERS_FAILURE:
          if (!finishedBeersInvalidated) return [];
          finishedBeersInvalidated = false;
          return [BeerActions.getFinishedBeers(true)];
        case F.LOAD:
          // A fresh read requested after invalidation already covers these resources.
          dirtyByBrew.get(action.payload.brewId)?.delete('measurements');
          dirtyByBrew.get(action.payload.brewId)?.delete('actions');
          return [];
        case F.LOAD_GUIDANCE:
          if (!action.payload.recovery) dirtyByBrew.get(action.payload.brewId)?.delete('state');
          return [];
        case F.LOAD_BUBBLE_ACTIVITY:
          if (!action.payload.incremental) dirtyByBrew.get(action.payload.brewId)?.delete('activity');
          return [];
        case F.RECOVER_MEASUREMENTS_FAILURE:
          add(failedByBrew, action.payload.brewId, 'measurements');
          return [];
        case F.RECOVER_MEASUREMENTS_SUCCESS:
          failedByBrew.get(action.payload.brewId)?.delete('measurements');
          return [];
        case F.LOAD_BUBBLE_ACTIVITY_FAILURE:
        case F.LOAD_BUBBLE_ACTIVITY_SUCCESS: {
          const {brewId, range} = action.payload;
          if (bubbleActivityByBrewId[brewId]?.selectedRange !== range) return [];
          if (action.type === F.LOAD_BUBBLE_ACTIVITY_FAILURE) add(failedByBrew, brewId, 'activity');
          else failedByBrew.get(brewId)?.delete('activity');
          return [];
        }
        case F.LOAD_GUIDANCE_RESULT:
          if (Object.values(action.payload.result).some((entry: any) => entry.status === 'error')) add(failedByBrew, action.payload.brewId, 'state');
          else failedByBrew.get(action.payload.brewId)?.delete('state');
          return [];
        case F.REFRESH_ACTIONS_FAILURE:
          add(failedByBrew, action.payload.brewId, 'actions');
          return [];
        case F.REFRESH_ACTIONS_SUCCESS:
          failedByBrew.get(action.payload.brewId)?.delete('actions');
          return [];
        case F.GATEWAY_CONNECTION_CHANGED:
          if (!action.payload.connected) awaitingSnapshot = true;
          return [];
        case F.GATEWAY_SNAPSHOT_RECEIVED: {
          if (!awaitingSnapshot) return [];
          awaitingSnapshot = false;
          const checkpoint: GatewayRecovery | undefined = action.meta?.gatewayRecovery;
          const reconnect = hadSnapshot;
          const changed = recoveryResources.filter(resource => {
            if (!checkpoint) return true;
            if (watermark?.generation === checkpoint.generation) return watermark.revisions[resource] !== checkpoint.revisions[resource];
            return reconnect || checkpoint.revisions[resource] > 0;
          });
          markCached(changed);
          // API-to-gateway publication is best effort. A known persistence cursor
          // can close that gap for the open measurement history after a disconnect.
          if (reconnect && visibleBrew && current.measurementCursors?.[visibleBrew]) mark(visibleBrew, 'measurements');
          if (reconnect) retryOnDemand(visibleBrew);
          if (changed.includes('state') && reconnect) refreshState();
          const sensors: FermentationGatewaySensorStatus[] = action.payload.sensors;
          const assignments = Object.fromEntries(sensors
            .filter(sensor => ['ASSIGNED', 'REGISTERED', 'UNASSIGNED'].includes(sensor.status))
            .map(sensor => [sensor.deviceUid, sensor.beerId ?? null]));
          const devices = visibleBrew && byBrewId[visibleBrew]?.devices;
          if (devices && !isEqual(snapshotAssignments, assignments) && gatewayAssignmentMismatch(sensors, devices)) refreshDevices();
          snapshotAssignments = assignments;
          hadSnapshot = true;
          watermark = checkpoint;
          return flushVisible(reconnect ? 'reconnect' : 'first-subscription');
        }
        default: {
          const invalidation = action.type === F.GATEWAY_DATA_CHANGED;
          const resource = invalidation ? invalidationResources[action.payload.change]
            : action.type === F.MEASUREMENTS_RECEIVED ? 'measurements' : 'activity';
          const checkpoint: GatewayRecovery | undefined = action.meta?.gatewayRecovery;
          const previous = watermark;
          let gap = false;
          if (!awaitingSnapshot && checkpoint && previous?.generation === checkpoint.generation) {
            const revision = checkpoint.revisions[resource];
            const observed = previous.revisions[resource];
            if (revision > observed) watermark = {...previous, revisions: {...previous.revisions, [resource]: revision}};
            if (revision > observed + 1) {
              gap = true;
              markCached([resource]);
              if (resource === 'state') refreshState();
            }
            if (invalidation && revision <= observed) return [];
          }
          if (invalidation) {
            mark(action.payload.beerId, resource);
            if (resource === 'state' && reads.length === 0) refreshState();
          }
          return invalidation || gap ? flushVisible(invalidation ? 'invalidation' : 'live-gap') : [];
        }
      }
    }),
  );
});
