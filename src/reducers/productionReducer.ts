import { ProductionActions } from '../actions/actions';
import AllProductionActions = ProductionActions.AllProductionActions;
import { ToggleState } from '../enums/eToggleState';
import { BrewingStatus } from '../model/BrewingStatus';
import { ConfirmStates } from '../enums/eConfirmStates';
import { WaterStatus } from '../components/Controlls/WaterControll/WaterControl';
import {AgitatorRealtimeState, AlarmRealtimeState, RealtimeControllerState, TemperatureSensorRealtimeState} from '../model/RealtimeControllerState';
import {AgitatorSettings} from '../model/AgitatorSettings';
import {BrewRecoveryState} from '../model/BrewRecovery';
import {CommunicationPhase, ConfirmationPhase, PROCESS_REALTIME_ENABLED, validMetadata, validStatus} from '../utils/brewingStatus/snapshot';
import {getStatusChangeKey, isProcessActive} from '../utils/brewingStatus/selectors';
import {acceptTelemetry, acceptTimeAnchor, monotonicNow, revisionValid, sameProcess, TelemetryState, TimeAnchorState} from '../utils/brewingStatus/streams';
import {acceptWater, initialWaterCommunication, WaterCommunication} from './waterObservation';
import {parseWaterSnapshot, waterActive} from '../utils/brewingStatus/waterSnapshot';

const agitatorSnapshotsEqual = (left?: AgitatorRealtimeState, right?: AgitatorRealtimeState): boolean =>
    left === right || (!!left && !!right
        && left.mode === right.mode
        && left.paused === right.paused
        && left.operation === right.operation
        && left.intervalPhase === right.intervalPhase
        && left.intervalProgressPercent === right.intervalProgressPercent
        && left.actualOutputOn === right.actualOutputOn
        && left.speedPercent === right.speedPercent
        && left.runningMinutes === right.runningMinutes
        && left.breakMinutes === right.breakMinutes);

const alarmSnapshotsEqual = (left: AlarmRealtimeState['alarms'], right: AlarmRealtimeState['alarms']): boolean =>
    left === right || (left.length === right.length && left.every((alarm, index) => {
        const candidate = right[index];
        return alarm.type === candidate.type && alarm.active === candidate.active;
    }));

const temperatureSensorSnapshotsEqual = (left?: TemperatureSensorRealtimeState, right?: TemperatureSensorRealtimeState): boolean =>
    left === right || (!!left && !!right && left.current === right.current && left.health === right.health && left.sensorId === right.sensorId);

const agitatorDefaultsEqual = (left?: AgitatorSettings, right?: AgitatorSettings): boolean =>
    left === right || (!!left && !!right && left.speed === right.speed && left.intervalOnMinutes === right.intervalOnMinutes && left.intervalOffMinutes === right.intervalOffMinutes);

export interface BackendAvailable {
    isBackenAvailable: boolean;
    statusText: string;
}

export interface ProductionReducerState {
    historyError?: string;
    historyVersion: number;
    telemetry?: TelemetryState;
    timeAnchor?: TimeAnchorState;
    waterCommunication: WaterCommunication;
    waterCommand?: {active: boolean; startedAt: number; baselineFillId?: string; baselineRevision?: number; fillId?: string; observedOpen?: boolean};
    communication: {phase: CommunicationPhase; generation: number; lastMessageAt: number; retiredEpochs: string[]; socketEpoch?: string};
    confirmation: {httpPending?: boolean; phase?: ConfirmationPhase; baselineKey?: string; baselineRevision?: number; baselineEpoch?: string; baselineProcess?: string; syncWaiting?: boolean};
    temperature: number;
    agitatorSpeed: number;
    currentAgitatorSpeed: number;
    currentAgitatorState: ToggleState;
    agitatorIsRunning: ToggleState;
    liters: number;
    isWaterFillingSuccessful: boolean;
    isWaterStopping: boolean;
    waterFillingError?: string;
    isToggleAgitatorSuccess: boolean;
    brewingStatus: BrewingStatus | undefined;
    confirmState: ConfirmStates | undefined;
    isBackenAvailable: boolean;
    waterStatus: WaterStatus;
    isPollingRunning: boolean;
    overHeat: boolean;
    isConfirmPending: boolean;
    confirmError?: string;
    isNextProcedureStepPending: boolean;
    nextProcedureStepError?: string;
    isBrewingStatusStale: boolean;
    brewingStartError?: string;
    socketConnection: {
        connected: boolean;
        socketId?: string;
    };
    realtimeState: RealtimeControllerState;
    agitatorDefaults?: AgitatorSettings;
    brewRecovery: BrewRecoveryState;
}

export const initialProductionState: ProductionReducerState = {
    historyVersion: 0,
    waterCommunication: initialWaterCommunication,
    communication: {phase: 'Disconnected', generation: 0, lastMessageAt: 0, retiredEpochs: []},
    confirmation: {},
    temperature: 0,
    currentAgitatorSpeed: 5,
    currentAgitatorState: ToggleState.OFF,
    agitatorSpeed: 0,
    agitatorIsRunning: ToggleState.OFF,
    liters: 0,
    isWaterFillingSuccessful: true,
    isWaterStopping: false,
    isToggleAgitatorSuccess: true,
    brewingStatus: undefined,
    confirmState: undefined,
    isBackenAvailable:  false,
    waterStatus: { filledLiters: 0, targetLiters: 0, openClose: false },
    isPollingRunning: false,
    overHeat: false,
    isConfirmPending: false,
    confirmError: undefined,
    isNextProcedureStepPending: false,
    nextProcedureStepError: undefined,
    isBrewingStatusStale: false,
    socketConnection: {connected: false},
    realtimeState: {alarms: [], alarmsReceived: false},
    brewRecovery: {available: false, recovery: null, resumePending: false, discardPending: false, requestGeneration: 0}
};

const updateWater = (state: ProductionReducerState, status: WaterStatus, source: 'socket' | 'sync' | 'http') => {
    const accepted = acceptWater(state.waterStatus, state.waterCommunication, status, source, state.socketConnection.connected);
    const current = accepted.waterStatus;
    let command = state.waterCommand;
    const sameSnapshot = status.snapshotMetadata && current.snapshotMetadata
        && status.snapshotMetadata.controllerEpoch === current.snapshotMetadata.controllerEpoch
        && status.snapshotMetadata.waterFillingRevision === current.snapshotMetadata.waterFillingRevision
        && status.fillId === current.fillId;
    if (command?.active && (current === status || sameSnapshot)) {
        const newOperation = current.fillId !== command.baselineFillId;
        const replaced = command.fillId && current.fillId !== command.fillId;
        const terminal = ['COMPLETED', 'STOPPED', 'ERROR'].includes(current.state ?? '');
        command = {...command, observedOpen: command.observedOpen || current.openClose,
            fillId: command.fillId ?? (newOperation ? current.fillId : undefined),
            active: !replaced && !(terminal && newOperation)
                && !(!current.state && command.observedOpen && !current.openClose)};
    }
    return {...state, ...accepted, waterCommand: command};
};

const productionReducer = (
    aState: ProductionReducerState = initialProductionState,
    aAction: AllProductionActions
): ProductionReducerState => {
    switch (aAction.type) {
        case ProductionActions.ActionTypes.HISTORY_UPDATED:
            return aState.historyVersion === aAction.payload.version && !(aAction.payload.source === 'timeline' && aState.historyError)
                ? aState : {...aState, historyVersion: aAction.payload.version,
                    historyError: aAction.payload.source === 'timeline' ? undefined : aState.historyError};
        case ProductionActions.ActionTypes.HISTORY_READ_FAILED:
            return aState.historyError ? aState : {...aState, historyError: 'Messhistorie konnte nicht aktualisiert werden.'};

        case ProductionActions.ActionTypes.SET_TEMPERATURE: {
            return { ...aState, temperature: aAction.payload.temperature };
        }
        case ProductionActions.ActionTypes.TOGGLE_AGITATOR: {
            return {
                ...aState,
                currentAgitatorState: aAction.payload.agitatorState.isTurnOn ? ToggleState.ON : ToggleState.OFF
            };
        }
        case ProductionActions.ActionTypes.TOGGLE_AGITATOR_SUCCESS: {
            return { ...aState, isToggleAgitatorSuccess: aAction.payload.isToggleAgitatorSuccess };
        }
        case ProductionActions.ActionTypes.SET_AGITATOR_SPEED: {
            return { ...aState, currentAgitatorSpeed: aAction.payload.agitatorSpeed };
        }
        case ProductionActions.ActionTypes.SET_AGITATOR_IS_RUNNING: {
            return { ...aState, agitatorIsRunning: aAction.payload.agitatorIsRunning };
        }
        case ProductionActions.ActionTypes.START_WATER_FILLING: {
            return { ...aState, liters: aAction.payload.liters, isWaterFillingSuccessful: true, waterFillingError: undefined };
        }
        case ProductionActions.ActionTypes.START_WATER_FILLING_SUCCESS: {
            const base = aAction.payload.waterStatus ? updateWater(aState, aAction.payload.waterStatus, 'http') : aState;
            return { ...base, waterCommand: base.waterCommand ? {...base.waterCommand, active: false} : undefined,
                isWaterFillingSuccessful: aAction.payload.isWaterFillingSuccessful,
                waterFillingError: aAction.payload.error,
            };
        }
        case ProductionActions.ActionTypes.STOP_WATER_FILLING:
            return {...aState, isWaterStopping: true, waterCommand: aState.waterCommand ? {...aState.waterCommand, active: false} : undefined};
        case ProductionActions.ActionTypes.STOP_WATER_FILLING_FINISHED: {
            const base = aAction.payload.waterStatus ? updateWater(aState, aAction.payload.waterStatus, 'http') : aState;
            return {...base, isWaterStopping: false,
                isWaterFillingSuccessful: aAction.payload.success,
                waterFillingError: aAction.payload.error};
        }

        case ProductionActions.ActionTypes.SEND_BREWING_DATA: {
            return { ...aState, brewingStartError: undefined };
        }
        case ProductionActions.ActionTypes.BREWING_START_FAILURE: {
            return {...aState, isPollingRunning: false, brewingStartError: aAction.payload.error};
        }
        case ProductionActions.ActionTypes.SET_BREWING_STATUS: {
            const status = aAction.payload.brewingStatus;
            if (!status) return aState;
            const {source = 'http', generation} = aAction.payload;
            if (generation !== undefined && generation !== aState.communication.generation) return aState;
            const incoming = status.snapshotMetadata;
            const previous = aState.brewingStatus?.snapshotMetadata;
            let communication = aState.communication;
            let streams = {telemetry: aState.telemetry, timeAnchor: aState.timeAnchor};
            if (incoming) {
                if (!validMetadata(incoming) || !validStatus(status)) return aState;
                if (incoming.telemetryRevision !== undefined && !revisionValid(incoming.telemetryRevision)) return aState;
                if (source === 'socket') communication = {...communication, socketEpoch: incoming.controllerEpoch, lastMessageAt: monotonicNow()};
                if (source === 'telemetry') communication = {...communication, lastMessageAt: monotonicNow()};
                if (communication.retiredEpochs.includes(incoming.controllerEpoch)) return aState;
                if (previous && incoming.controllerEpoch !== previous.controllerEpoch && source !== 'sync') {
                    return {...aState, communication: {...communication, phase: 'Synchronizing'}};
                }
                const optimized = incoming.telemetryRevision !== undefined;
                if (previous && incoming.controllerEpoch === previous.controllerEpoch
                    && (optimized ? incoming.stateRevision < previous.stateRevision : incoming.revision < previous.revision)) return aState;
                if (optimized && previous && incoming.controllerEpoch === previous.controllerEpoch && !sameProcess(incoming, previous)
                    && incoming.stateRevision <= previous.stateRevision) return aState;
                const socketSynchronized = PROCESS_REALTIME_ENABLED && aState.socketConnection.connected
                    && (source === 'socket' || (source === 'sync' && communication.socketEpoch === incoming.controllerEpoch));
                if (socketSynchronized) communication = {...communication, phase: 'Synchronized', lastMessageAt: monotonicNow()};
                if (optimized) streams = {
                    telemetry: acceptTelemetry(incoming, status.temperature, status.elapsedTime, aState.telemetry, status.forecast),
                    timeAnchor: acceptTimeAnchor(incoming, aState.timeAnchor, status),
                };
                if (previous && incoming.controllerEpoch === previous.controllerEpoch
                    && (optimized ? sameProcess(incoming, previous) && incoming.stateRevision === previous.stateRevision : incoming.revision === previous.revision)) {
                    return !aState.isBrewingStatusStale && communication === aState.communication && streams.telemetry === aState.telemetry && streams.timeAnchor === aState.timeAnchor
                        ? aState : {...aState, ...streams, communication, isBrewingStatusStale: false};
                }
                if (previous && incoming.controllerEpoch !== previous.controllerEpoch) {
                    communication = {...communication, retiredEpochs: [...communication.retiredEpochs, previous.controllerEpoch]};
                }
            } else if (previous) return aState; // Unversioned responses cannot downgrade a versioned controller.
            const terminal = !isProcessActive(status);
            const processReplaced = aState.isConfirmPending && incoming && aState.confirmation.baselineEpoch
                && (incoming.controllerEpoch !== aState.confirmation.baselineEpoch || incoming.processInstanceId !== aState.confirmation.baselineProcess);
            const transitioned = aState.isConfirmPending && aState.confirmation.baselineKey !== undefined
                && `${getStatusChangeKey(status)}|${status.waiting.canConfirm}` !== aState.confirmation.baselineKey;
            return {...aState, ...streams, brewingStatus: status, communication,
                isBrewingStatusStale: false, isPollingRunning: terminal ? false : aState.isPollingRunning,
                ...(processReplaced ? {isConfirmPending: !!aState.confirmation.httpPending,
                    confirmError: 'Controller oder Brauprozess wurde geändert. Die Bestätigung wurde nicht erneut gesendet.',
                    confirmation: {...aState.confirmation, phase: 'Failed', syncWaiting: false}} : transitioned ? {isConfirmPending: !!aState.confirmation.httpPending, confirmError: undefined, confirmation: {...aState.confirmation, phase: 'Completed', syncWaiting: false}} : {})};
        }
        case ProductionActions.ActionTypes.TELEMETRY_RECEIVED: {
            const {data, generation} = aAction.payload;
            const metadata = aState.brewingStatus?.snapshotMetadata;
            if (generation !== aState.communication.generation || !validMetadata(data) || !sameProcess(data, metadata)
                || data.stateRevision !== metadata?.stateRevision || data.temperature?.target !== aState.brewingStatus?.temperature.target) return aState;
            const telemetry = acceptTelemetry(data, data.temperature, data.elapsedTime, aState.telemetry, data.forecast);
            if (telemetry === aState.telemetry) return aState;
            return {...aState, telemetry, communication: {...aState.communication, lastMessageAt: monotonicNow()}};
        }
        case ProductionActions.ActionTypes.COMMUNICATION_PHASE:
            return aState.communication.phase === aAction.payload.phase ? aState
                : {...aState, communication: {...aState.communication, phase: aAction.payload.phase, socketEpoch: undefined}};
        case ProductionActions.ActionTypes.STATUS_READ_FAILED:
            return !aState.brewingStatus || aState.isBrewingStatusStale || aState.communication.phase === 'Synchronized'
                ? aState : {...aState, isBrewingStatusStale: true};
        case ProductionActions.ActionTypes.STATUS_STREAM_STALE:
            return {...aState, isBrewingStatusStale: !!aState.brewingStatus,
                waterCommunication: waterActive(aState.waterStatus)
                    ? {...aState.waterCommunication, stale: true, synchronized: false} : aState.waterCommunication,
                communication: {...aState.communication, phase: 'Synchronizing', socketEpoch: undefined}};
        case ProductionActions.ActionTypes.STATUS_HEARTBEAT: {
            const heartbeat = aAction.payload;
            if (!heartbeat || typeof heartbeat !== 'object') return aState;
            const metadata = aState.brewingStatus?.snapshotMetadata;
            if (heartbeat.schemaVersion === 1 && heartbeat.telemetryRevision !== undefined) {
                if (!metadata || !aState.socketConnection.connected || aState.communication.retiredEpochs.includes(heartbeat.controllerEpoch)
                    || !revisionValid(heartbeat.stateRevision) || !revisionValid(heartbeat.telemetryRevision)) return aState;
                const matches = sameProcess(metadata, heartbeat) && heartbeat.stateRevision === metadata.stateRevision;
                if (!matches) return {...aState, isBrewingStatusStale: true,
                    communication: {...aState.communication, phase: 'Synchronizing'}};
                const timeAnchor = acceptTimeAnchor({...metadata, ...heartbeat}, aState.timeAnchor, aState.brewingStatus);
                const synchronized = heartbeat.telemetryRevision <= (aState.telemetry?.telemetryRevision ?? -1);
                return {...aState, timeAnchor, isBrewingStatusStale: synchronized ? false : aState.isBrewingStatusStale,
                    communication: {...aState.communication, lastMessageAt: monotonicNow(),
                    phase: synchronized && PROCESS_REALTIME_ENABLED ? 'Synchronized' : aState.communication.phase}};
            }
            if (!metadata || !aState.socketConnection.connected || heartbeat.controllerEpoch !== metadata.controllerEpoch
                || heartbeat.processInstanceId !== metadata.processInstanceId || !Number.isSafeInteger(heartbeat.revision)) return aState;
            return {...aState, isBrewingStatusStale: heartbeat.revision <= metadata.revision ? false : aState.isBrewingStatusStale,
                communication: {...aState.communication, lastMessageAt: monotonicNow(),
                phase: PROCESS_REALTIME_ENABLED && heartbeat.revision <= metadata.revision ? 'Synchronized' : aState.communication.phase}};
        }
        case ProductionActions.ActionTypes.CONFIRM_ACCEPTED:
            if (aState.confirmation.phase === 'Completed' || aState.confirmation.phase === 'Failed') return aState;
            return {...aState, confirmation: {...aState.confirmation, phase: 'CommandAccepted'}};
        case ProductionActions.ActionTypes.CONFIRM_SYNC_WAIT:
            if (!aState.isConfirmPending) return aState;
            return {...aState, confirmation: {...aState.confirmation, syncWaiting: true}};
        case ProductionActions.ActionTypes.START_POLLING: {
            if (aState.isPollingRunning || (PROCESS_REALTIME_ENABLED && aState.communication.phase === 'Synchronized')) return aState;
            return { ...aState, isPollingRunning: true };
        }
        case ProductionActions.ActionTypes.STOP_POLLING: {
            return aState.isPollingRunning ? {...aState, isPollingRunning: false} : aState;
        }
        case ProductionActions.ActionTypes.CONFIRM: {
            if (aState.isConfirmPending) return aState;
            return {...aState, isConfirmPending: true, confirmError: undefined, confirmation: {
                phase: 'CommandPending', httpPending: true, baselineKey: `${getStatusChangeKey(aState.brewingStatus)}|${aState.brewingStatus?.waiting.canConfirm}`,
                baselineRevision: aState.brewingStatus?.snapshotMetadata?.revision,
                baselineEpoch: aState.brewingStatus?.snapshotMetadata?.controllerEpoch,
                baselineProcess: aState.brewingStatus?.snapshotMetadata?.processInstanceId,
            }};
        }
        case ProductionActions.ActionTypes.CONFIRM_SUCCESS: {
            if (aState.confirmation.phase === 'Completed' || aState.confirmation.phase === 'Failed') return {...aState, isConfirmPending: false, confirmation: {...aState.confirmation, httpPending: false}};
            return {...aState, isConfirmPending: true, confirmError: undefined,
                confirmation: {...aState.confirmation, phase: 'AwaitingStateTransition', httpPending: false}};
        }
        case ProductionActions.ActionTypes.CONFIRM_FAILURE: {
            if (aState.confirmation.phase === 'Completed') return aState;
            return {...aState, isConfirmPending: false, confirmError: aAction.payload.error,
                confirmation: {...aState.confirmation, phase: 'Failed', httpPending: false}};
        }
        case ProductionActions.ActionTypes.NEXT_PROCEDURE_STEP: {
            return {...aState, isNextProcedureStepPending: true, nextProcedureStepError: undefined};
        }
        case ProductionActions.ActionTypes.NEXT_PROCEDURE_STEP_SUCCESS: {
            return {...aState, isNextProcedureStepPending: false, nextProcedureStepError: undefined};
        }
        case ProductionActions.ActionTypes.NEXT_PROCEDURE_STEP_FAILURE: {
            const error = aAction.payload.error instanceof Error ? aAction.payload.error.message : String(aAction.payload.error);
            return {...aState, isNextProcedureStepPending: false, nextProcedureStepError: error};
        }
        case ProductionActions.ActionTypes.CHECK_IS_BACKEND_AVAILABLE:
            return aState;
        case ProductionActions.ActionTypes.IS_BACKEND_AVAILABLE: {
            const aIsBackenAvailable = aAction.payload.isBackenAvailable.isBackenAvailable;
            // HTTP availability and socket-backed freshness are independent.
            return aState.isBackenAvailable === aIsBackenAvailable ? aState
                : {...aState, isBackenAvailable: aIsBackenAvailable};
        }
        case ProductionActions.ActionTypes.SET_WATER_STATUS: {
            return updateWater(aState, aAction.payload.waterStatus, 'sync');
        }
        case ProductionActions.ActionTypes.WATER_SNAPSHOT: {
            const {data, generation, source = 'socket'} = aAction.payload;
            if (generation !== undefined && generation !== aState.communication.generation) return aState;
            const status = parseWaterSnapshot(data);
            if (!status) return {...aState, waterCommunication: {...aState.waterCommunication, needsSync: true, stale: true, synchronized: false}};
            return updateWater(aState, status, source);
        }
        case ProductionActions.ActionTypes.WATER_START_ACCEPTED: {
            const newOperation = aState.waterStatus.fillId && aState.waterStatus.fillId !== aAction.payload.baselineFillId;
            return {...aState, waterCommand: {active: !(newOperation && ['COMPLETED', 'STOPPED', 'ERROR'].includes(aState.waterStatus.state ?? '')),
                startedAt: monotonicNow(), ...aAction.payload, fillId: newOperation ? aState.waterStatus.fillId : undefined,
                observedOpen: !!newOperation && aState.waterStatus.openClose}};
        }
        case ProductionActions.ActionTypes.WATER_STREAM_STALE:
        case ProductionActions.ActionTypes.WATER_READ_FAILED:
            return {...aState, waterCommunication: {...aState.waterCommunication, stale: true, synchronized: false}};
        case ProductionActions.ActionTypes.WATER_HEARTBEAT: {
            const data = aAction.payload;
            const metadata = aState.waterStatus.snapshotMetadata;
            if (!aState.socketConnection.connected || !metadata || data?.schemaVersion !== 1
              || data.controllerEpoch !== metadata.controllerEpoch || data.fillId !== (aState.waterStatus.fillId ?? null)
              || !revisionValid(data.waterFillingRevision) || data.waterFillingRevision > metadata.waterFillingRevision
              || typeof data.sourceAgeSeconds !== 'number' || !Number.isFinite(data.sourceAgeSeconds) || data.sourceAgeSeconds < 0 || data.sourceAgeSeconds > 4) return aState;
            return {...aState, waterCommunication: {...aState.waterCommunication, synchronized: true, stale: false, lastMessageAt: monotonicNow()}};
        }
        case ProductionActions.ActionTypes.OVERHEAT_RECEIVED: {
            console.warn('Overheat received, setting overHeat to true');
            return { ...aState, overHeat: true };
        }
        case ProductionActions.ActionTypes.SOCKET_CONNECTION_CHANGED: {
            return {
                ...aState,
                waterCommunication: {...aState.waterCommunication, synchronized: false, stale: waterActive(aState.waterStatus) || aState.waterCommunication.stale},
                isBrewingStatusStale: !aAction.payload.connected && !!aState.brewingStatus ? true : aState.isBrewingStatusStale,
                communication: {...aState.communication,
                    generation: aState.communication.generation + 1,
                    phase: aAction.payload.connected ? 'Synchronizing' : 'Disconnected',
                    socketEpoch: undefined, lastMessageAt: monotonicNow()},
                socketConnection: {
                    connected: aAction.payload.connected,
                    socketId: aAction.payload.connected ? aAction.payload.socketId : undefined
                },
                realtimeState: aAction.payload.connected
                    ? aState.realtimeState
                    : {...aState.realtimeState, temperatureSensor: undefined, temperatureSensorsFresh: false, calibration: undefined}
            };
        }
        case ProductionActions.ActionTypes.HEATING_RUNNING_CHANGED:
            if (aState.realtimeState.heatingRunning === aAction.payload.running) return aState;
            return {...aState, realtimeState: {...aState.realtimeState, heatingRunning: aAction.payload.running}};
        case ProductionActions.ActionTypes.AGITATOR_STATE_CHANGED:
            if (agitatorSnapshotsEqual(aState.realtimeState.agitator, aAction.payload)) return aState;
            return {...aState, realtimeState: {...aState.realtimeState, agitator: aAction.payload}};
        case ProductionActions.ActionTypes.ALARM_STATE_CHANGED:
            if (aState.realtimeState.alarmsReceived && alarmSnapshotsEqual(aState.realtimeState.alarms, aAction.payload.alarms)) return aState;
            return {...aState, realtimeState: {...aState.realtimeState, alarms: aAction.payload.alarms, alarmsReceived: true}};
        case ProductionActions.ActionTypes.TEMPERATURE_SENSOR_STATE_CHANGED:
            if (temperatureSensorSnapshotsEqual(aState.realtimeState.temperatureSensor, aAction.payload)) return aState;
            return {...aState, realtimeState: {...aState.realtimeState, temperatureSensor: aAction.payload}};
        case ProductionActions.ActionTypes.TEMPERATURE_SENSORS_CHANGED: {
            const previous = aState.realtimeState.temperatureSensors;
            const next = aAction.payload;
            if (previous?.epoch === next.epoch && (previous.revision > next.revision
                || (previous.revision === next.revision && aState.realtimeState.temperatureSensorsFresh))) return aState;
            return {...aState, realtimeState: {...aState.realtimeState, temperatureSensors: next, temperatureSensorsFresh: true}};
        }
        case ProductionActions.ActionTypes.CALIBRATION_CHANGED: {
            const previous = aState.realtimeState.calibration;
            const next = aAction.payload;
            if (previous && next && (previous.id === next.id ? previous.revision >= next.revision
                : previous.startedAt > next.startedAt)) return aState;
            return {...aState, realtimeState: {...aState.realtimeState, calibration: next}};
        }
        case ProductionActions.ActionTypes.AGITATOR_DEFAULTS_CHANGED:
            if (agitatorDefaultsEqual(aState.agitatorDefaults, aAction.payload)) return aState;
            return {...aState, agitatorDefaults: aAction.payload};
        case ProductionActions.ActionTypes.BREW_RECOVERY_STATE_CHANGED: {
            const next = aAction.payload;
            if (aState.brewRecovery.available === next.available
                && JSON.stringify(aState.brewRecovery.recovery) === JSON.stringify(next.recovery)
                && aState.brewRecovery.error === next.error) return aState;
            return {...aState, brewRecovery: {...aState.brewRecovery, ...next, resumePending: false, discardPending: false,
                    requestGeneration: aState.brewRecovery.requestGeneration + 1, error: next.error, errorOperation: undefined}};
        }
        case ProductionActions.ActionTypes.RESUME_BREW_RECOVERY:
            if (!aState.brewRecovery.available || aState.brewRecovery.resumePending || aState.brewRecovery.discardPending) return aState;
            return {...aState, brewRecovery: {...aState.brewRecovery, resumePending: true,
                    requestGeneration: aState.brewRecovery.requestGeneration + 1, error: undefined, errorOperation: undefined}};
        case ProductionActions.ActionTypes.RESUME_BREW_RECOVERY_SUCCESS:
            if (aAction.payload.requestGeneration !== aState.brewRecovery.requestGeneration) return aState;
            // The command acknowledgement is not proof that the process runs.
            return aState;
        case ProductionActions.ActionTypes.RESUME_BREW_RECOVERY_FAILURE:
            if (aAction.payload.requestGeneration !== aState.brewRecovery.requestGeneration || !aState.brewRecovery.available) return aState;
            return {...aState, brewRecovery: {...aState.brewRecovery, resumePending: false, error: aAction.payload.error, errorOperation: 'resume'}};
        case ProductionActions.ActionTypes.DISCARD_BREW_RECOVERY:
            if (!aState.brewRecovery.available || aState.brewRecovery.resumePending || aState.brewRecovery.discardPending) return aState;
            return {...aState, brewRecovery: {...aState.brewRecovery, discardPending: true,
                    requestGeneration: aState.brewRecovery.requestGeneration + 1, error: undefined, errorOperation: undefined}};
        case ProductionActions.ActionTypes.DISCARD_BREW_RECOVERY_SUCCESS:
            if (aAction.payload.requestGeneration !== aState.brewRecovery.requestGeneration) return aState;
            return {...aState, brewRecovery: {available: false, recovery: null, resumePending: false, discardPending: false,
                    requestGeneration: aState.brewRecovery.requestGeneration + 1}};
        case ProductionActions.ActionTypes.DISCARD_BREW_RECOVERY_FAILURE:
            if (aAction.payload.requestGeneration !== aState.brewRecovery.requestGeneration || !aState.brewRecovery.available) return aState;
            return {...aState, brewRecovery: {...aState.brewRecovery, discardPending: false, error: aAction.payload.error, errorOperation: 'discard'}};
        case ProductionActions.ActionTypes.BREW_SESSION_RUNNING_RECEIVED:
            if (!aState.brewRecovery.available && !aState.brewRecovery.recovery && !aState.brewRecovery.resumePending
                && !aState.brewRecovery.discardPending && !aState.brewRecovery.error) return aState;
            return {...aState, brewRecovery: {available: false, recovery: null, resumePending: false, discardPending: false,
                    requestGeneration: aState.brewRecovery.requestGeneration + 1}};
        case ProductionActions.ActionTypes.WEBSOCKET_DISCONNECT: {
            return {...aState, socketConnection: {connected: false}, realtimeState: {...aState.realtimeState, temperatureSensor: undefined},
                communication: {...aState.communication, phase: 'Disconnected', generation: aState.communication.generation + 1},
                waterCommunication: {...aState.waterCommunication, synchronized: false, stale: true}};
        }

        default:
            return aState;
    }
};

export default productionReducer;
export { productionReducer };
