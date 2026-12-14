import {EMPTY, Observable, concat, from, merge, of, timer} from 'rxjs';
import {catchError, defaultIfEmpty, distinctUntilChanged, exhaustMap, filter, finalize, map, mergeMap, switchMap, takeWhile} from 'rxjs/operators';
import {ProductionActions as Actions} from '../actions/actions';
import {ProductionRepository} from '../repositorys/ProductionRepository';
import {dataCollector} from '../utils/DataCollector/dataCollector';
import {parseProcessTimelineHistory, ProcessTimelineHistory} from '../model/ProcessTimeline';
import {RootState} from '../reducers/rootReducer';
import {isProcessActive} from '../utils/brewingStatus/selectors';

/** Serialized cursor reads are independent from lossy latest-status telemetry. */
export const timelineHistoryEpic$ = (action$: Observable<any>, state$: {value: RootState}) => action$.pipe(
    filter(action => action.type === Actions.ActionTypes.SET_BREWING_STATUS),
    map(() => state$.value.productionReducer.brewingStatus),
    distinctUntilChanged((a, b) => a?.timeline?.timelineId === b?.timeline?.timelineId
        && a?.snapshotMetadata?.controllerEpoch === b?.snapshotMetadata?.controllerEpoch
        && a?.snapshotMetadata?.processInstanceId === b?.snapshotMetadata?.processInstanceId
        && a?.process.state === b?.process.state),
    switchMap(status => {
        if (!status?.timeline || !status.snapshotMetadata) return EMPTY;
        const timelineId = status.timeline.timelineId;
        dataCollector.beginTimeline(status.timeline);
        const active = isProcessActive(status);
        const ticks = active ? timer(0, 2000) : timer(0);
        let finalReadComplete = false;
        let requestedPhaseSync: string | undefined;
        const reconnect = action$.pipe(filter(action => action.type === Actions.ActionTypes.SOCKET_CONNECTION_CHANGED
            && action.payload.connected));
        const read = () => {
            const generation = state$.value.productionReducer.communication.generation;
            const abort = new AbortController();
            return from(ProductionRepository.getProcessTimeline(timelineId, dataCollector.getHistoryCursor(), abort.signal)).pipe(
                map(parseProcessTimelineHistory),
                filter((history): history is ProcessTimelineHistory => !!history),
                filter(history => {
                    const current = state$.value.productionReducer;
                    return generation === current.communication.generation && current.brewingStatus?.timeline?.timelineId === timelineId
                        && history.timeline.timelineId === timelineId
                        && history.controllerEpoch === current.brewingStatus.snapshotMetadata?.controllerEpoch
                        && history.processInstanceId === current.brewingStatus.snapshotMetadata?.processInstanceId;
                }),
                mergeMap(history => {
                    dataCollector.applyTimelineHistory(history);
                    finalReadComplete = !active;
                    const current = state$.value.productionReducer.brewingStatus?.timeline;
                    const phaseKey = `${history.timeline.phaseSequence}/${history.timeline.running}`;
                    const needsSync = current && (history.timeline.phaseSequence > current.phaseSequence || history.timeline.running !== current.running);
                    const request = needsSync && requestedPhaseSync !== phaseKey;
                    requestedPhaseSync = needsSync ? phaseKey : undefined;
                    return from([{type: Actions.ActionTypes.HISTORY_UPDATED, payload: {version: dataCollector.getTimelineSnapshot().version, source: 'timeline'}},
                        ...(request ? [Actions.requestStatusSync()] : [])]);
                }),
                catchError(() => of({type: Actions.ActionTypes.HISTORY_READ_FAILED})),
                finalize(() => abort.abort()),
            );
        };
        return merge(ticks, reconnect).pipe(
            // Retry once after a failed final read has actually finished.
            // Further repair can be triggered by an actual reconnect.
            exhaustMap(() => active ? read() : read().pipe(
                defaultIfEmpty(null),
                mergeMap(result => !result || result.type === Actions.ActionTypes.HISTORY_READ_FAILED
                    ? concat(result ? of(result) : EMPTY, timer(2000).pipe(switchMap(read)))
                    : of(result)),
            )),
            takeWhile(() => !finalReadComplete, true),
        );
    }),
);
