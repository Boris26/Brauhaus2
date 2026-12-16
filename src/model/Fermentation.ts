import {TimeUnit, TriggerType, TriggerUnit} from './FermentationRecipeAction';

/** UI runtime state. Fälligkeit is represented by `due`; BeerDataStore's wire-only `DUE` is normalized to PENDING here. */
export type FermentationActionState = 'PENDING' | 'COMPLETED' | 'SKIPPED';
export type FermentationActionWireState = FermentationActionState | 'DUE';

export interface FermentationMeasurement {
  id: string;
  finishedBeerId: string;
  measuredAt: string;
  /** Persisted arrival time, used only with id as the REST recovery cursor. */
  createdAt?: string;
  startsNewSegment?: boolean | null;
  beerTemperatureC?: number | null;
  ambientTemperatureC?: number | null;
  plato?: number | null;
  source: 'MANUAL' | 'SENSOR';
  sensorId?: string | null;
  sourceId?: string | null;
  note?: string;
}

export type CreateFermentationMeasurement = Omit<FermentationMeasurement, 'id' | 'createdAt' | 'source' | 'sensorId' | 'sourceId'>;

/** Wire DTO. `temperatureC` is retained only as a read alias for older responses. */
export interface FermentationMeasurementDTO extends Omit<FermentationMeasurement, 'id' | 'finishedBeerId' | 'sensorId' | 'beerTemperatureC' | 'note'> {
  id: string | number;
  beerId?: string;
  finishedBeerId?: string;
  sensorId?: string | number | null;
  note?: string | null;
  beerTemperatureC?: number | null;
  temperatureC?: number | null;
}

export const mapFermentationMeasurement = (dto: FermentationMeasurementDTO): FermentationMeasurement => {
  const {temperatureC, beerId, sensorId, note, ...measurement} = dto;
  const finishedBeerId = dto.finishedBeerId ?? beerId;
  if (!finishedBeerId) throw new Error('Messwert ohne Bier-ID empfangen.');
  return {...measurement, id: String(dto.id), finishedBeerId, ...('sensorId' in dto ? {sensorId: sensorId == null ? sensorId : String(sensorId)} : {}), ...(note == null ? {} : {note}), beerTemperatureC: measurement.beerTemperatureC ?? temperatureC};
};

export interface TemperatureRequestResultDTO {
  requestId: string;
  supported: boolean;
  status: 'COMPLETED';
  measurement?: FermentationMeasurementDTO | null;
}

export interface FermentationAction {
  actionId: string;
  sourceType: string;
  name?: string;
  amount?: number;
  unit?: string;
  triggerType?: TriggerType | null;
  triggerValue?: number | null;
  triggerUnit?: TriggerUnit | null;
  contactTime?: number | null;
  contactTimeUnit?: TimeUnit | null;
  contactEndsAt?: string | null;
  status: FermentationActionState;
  /** Backend-calculated projection from the current trigger inputs. */
  due?: boolean;
  /** Current server-side warning window. Older backends may omit this field. */
  warningActive?: boolean;
  completedAt?: string | null;
  skippedAt?: string | null;
  latestPlato?: number | null;
}

/** Wire shape returned by BeerDataStore. MANUAL actions may encode absent trigger data as null. */
export interface FermentationActionDTO extends Omit<FermentationAction, 'status' | 'triggerType' | 'triggerValue' | 'triggerUnit' | 'contactTime' | 'contactTimeUnit'> {
  status: FermentationActionWireState;
  triggerType?: TriggerType | null;
  triggerValue?: number | null;
  triggerUnit?: TriggerUnit | null;
  contactTime?: number | null;
  contactTimeUnit?: TimeUnit | null;
}

export const mapFermentationAction = (dto: FermentationActionDTO): FermentationAction => ({
  actionId: dto.actionId,
  sourceType: dto.sourceType,
  name: dto.name,
  amount: dto.amount,
  unit: dto.unit,
  triggerType: dto.triggerType,
  triggerValue: dto.triggerValue,
  triggerUnit: dto.triggerUnit,
  contactTime: dto.contactTime,
  contactTimeUnit: dto.contactTimeUnit,
  status: dto.status === 'DUE' ? 'PENDING' : dto.status,
  due: dto.status === 'DUE' ? true : dto.due,
  warningActive: dto.warningActive,
  completedAt: dto.completedAt,
  skippedAt: dto.skippedAt,
  contactEndsAt: dto.contactEndsAt,
  latestPlato: dto.latestPlato,
});

export interface FermentationDeviceAssignment {
  beerId: string;
  assignmentType?: string;
  assignedAt?: string | null;
}

/** Device shape used by the UI after mapping the BeerDataStore response. */
export interface FermentationDevice {
  deviceUid: string;
  deviceName?: string;
  displayName?: string | null;
  firmwareVersion?: string | null;
  capabilities?: string[];
  status?: 'ONLINE' | 'OFFLINE' | string;
  lastSeenAt?: string | null;
  activeAssignment?: FermentationDeviceAssignment | null;
}

/** Current BeerDataStore wire shape for GET fermentation/devices. */
export interface FermentationDeviceDTO {
  deviceUid: string;
  deviceName?: string;
  name?: string;
  displayName?: string | null;
  firmwareVersion?: string | null;
  capabilities?: string[];
  status?: 'ONLINE' | 'OFFLINE' | string;
  lastSeenAt?: string | null;
  assignment?: FermentationDeviceAssignment | null;
}

export const mapFermentationDevice = (dto: FermentationDeviceDTO): FermentationDevice => ({
  deviceUid: dto.deviceUid,
  deviceName: dto.deviceName ?? dto.name,
  displayName: dto.displayName,
  firmwareVersion: dto.firmwareVersion,
  capabilities: dto.capabilities,
  status: dto.status,
  lastSeenAt: dto.lastSeenAt,
  activeAssignment: dto.assignment,
});

export type FermentationGatewaySensorState = 'REGISTERED' | 'ASSIGNED' | 'UNASSIGNED' | 'DISCONNECTED' | 'BACKEND_UNAVAILABLE' | 'BACKEND_ERROR';
export type FermentationMeasurementRuntimeState = 'IDLE' | 'RUNNING' | 'PAUSED';

/** Runtime integration state from FermentationSensorGateway; BeerDataStore remains authoritative for assignments and measurements. */
export interface FermentationGatewaySensorStatus {
  deviceUid: string;
  deviceName?: string;
  status: FermentationGatewaySensorState;
  updatedAt: string;
  beerId?: string;
  measurementState?: FermentationMeasurementRuntimeState;
  capabilities?: string[];
}

export interface SensorMeasurement {
  id: string;
  deviceId: string;
  finishedBeerId?: string;
  measuredAt: string;
  beerTemperature?: number | null;
  ambientTemperature?: number | null;
  temperatureDelta?: number | null;
  bubbleRatePerMinute?: number | null;
  bubbleCount?: number | null;
  windowSeconds?: number | null;
}

/** Technical bubble window returned by BeerDataStore. Sequence and deviceId are transport provenance only. */
export interface BubbleActivity {
  /** Additive PostgreSQL identity; older gateways/history may omit it. */
  id?: string;
  startsNewSegment?: boolean | null;
  createdAt?: string;
  deviceId: string;
  sequence: number;
  bubbleCount: number;
  windowSeconds: number;
  averagePressureDeltaPa?: number | null;
  windowEndedAt: string;
}

/** BeerDataStore wire DTO. Legacy rows may omit the pressure average. */
export type BubbleActivityDTO = BubbleActivity;

export const mapBubbleActivity = (dto: BubbleActivityDTO): BubbleActivity => ({
  ...(dto.id !== undefined ? {id: String(dto.id)} : {}),
  ...(dto.createdAt !== undefined ? {createdAt: dto.createdAt} : {}),
  ...(dto.startsNewSegment !== undefined ? {startsNewSegment: dto.startsNewSegment} : {}),
  deviceId: dto.deviceId,
  sequence: dto.sequence,
  bubbleCount: dto.bubbleCount,
  windowSeconds: dto.windowSeconds,
  ...('averagePressureDeltaPa' in dto ? {averagePressureDeltaPa: dto.averagePressureDeltaPa} : {}),
  windowEndedAt: dto.windowEndedAt,
});

export type BubbleActivityRange = '6h' | '24h' | '7d' | 'all';

export interface FermentationMeasurementCursor {createdAt: string; id: string;}

export type FermentationPhaseState = 'FERMENTATION' | 'DIACETYL_REST' | 'COLD_CRASH' | 'MATURATION';

export interface PhaseParameters {
  targetTemperature?: number | null;
  plannedDurationDays?: number | null;
  note?: string | null;
}

export interface FermentationRecipePhase {
  state: FermentationPhaseState;
  targetTemperature: number | null;
  plannedDurationDays: number | null;
}

export interface FermentationRecipe {
  /** null means that no reliable recipe basis was captured for this batch. */
  phases: FermentationRecipePhase[] | null;
}

export interface FermentationPlanEntry extends PhaseParameters {
  state: FermentationPhaseState;
  targetTemperature: number | null;
}

export const allowsDurationOnlyPlan = (state: FermentationPhaseState, days?: number | null): boolean =>
  state === 'FERMENTATION' && typeof days === 'number' && days > 0;

export interface FermentationTemperatureChange {
  targetTemperature: number;
  changedAt: string;
}

export interface FermentationPhaseHistory extends PhaseParameters {
  id: number;
  finishedBeerId: string;
  state: FermentationPhaseState;
  startedAt: string;
  endedAt: string | null;
  actualDurationSeconds: number | null;
  targetTemperature: number | null;
  plannedDurationDays: number | null;
  note: string | null;
  temperatureChanges: FermentationTemperatureChange[];
}

export interface FermentationJournalEntry {
  id: number;
  finishedBeerId: string;
  phaseHistoryId: number | null;
  observedAt: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface FermentationJournalWrite {
  observedAt: string;
  note: string;
  phaseHistoryId?: number | null;
}

export type GuidanceResourceStatus = 'idle' | 'loading' | 'loaded' | 'error';
export interface GuidanceResource<T> {
  status: GuidanceResourceStatus;
  data?: T;
  error?: string;
}

export interface FermentationGuidance {
  recipe: GuidanceResource<FermentationRecipe>;
  plan: GuidanceResource<FermentationPlanEntry[]>;
  phases: GuidanceResource<FermentationPhaseHistory[]>;
  journal: GuidanceResource<FermentationJournalEntry[]>;
}

export interface FermentationGuidanceLoadResult {
  recipe: GuidanceResource<FermentationRecipe>;
  plan: GuidanceResource<FermentationPlanEntry[]>;
  phases: GuidanceResource<FermentationPhaseHistory[]>;
  journal: GuidanceResource<FermentationJournalEntry[]>;
}

export interface FermentationDetails {
  measurements: FermentationMeasurement[];
  actions: FermentationAction[];
  devices: FermentationDevice[];
}
