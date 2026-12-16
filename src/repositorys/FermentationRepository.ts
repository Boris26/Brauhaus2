import {BaseRepository} from './BaseRepository';
import {FermentationMeasurementCursor} from '../model/Fermentation';
import {allowsDurationOnlyPlan, BubbleActivity, BubbleActivityDTO, CreateFermentationMeasurement, FermentationAction, FermentationActionDTO, FermentationDetails, FermentationDevice, FermentationDeviceDTO, FermentationJournalEntry, FermentationJournalWrite, FermentationMeasurement, FermentationMeasurementDTO, FermentationPhaseHistory, FermentationPlanEntry, FermentationRecipe, FermentationTemperatureChange, PhaseParameters, TemperatureRequestResultDTO, mapBubbleActivity, mapFermentationAction, mapFermentationDevice, mapFermentationMeasurement} from '../model/Fermentation';

const fermentationStates = new Set(['FERMENTATION', 'DIACETYL_REST', 'COLD_CRASH', 'MATURATION']);
const finiteAtLeastOrNull = (value: unknown, minimum: number) => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= minimum);
const optionalFiniteAtLeastOrNull = (value: unknown, minimum: number) => value === undefined || finiteAtLeastOrNull(value, minimum);
const optionalStringOrNull = (value: unknown) => value === undefined || value === null || typeof value === 'string';
const instantOrNull = (value: unknown) => value === null || (typeof value === 'string' && Number.isFinite(Date.parse(value)));
const guidanceObject = (value: unknown): value is Record<string, any> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const validPlanEntry = (entry: unknown): entry is FermentationPlanEntry => guidanceObject(entry)
  && fermentationStates.has(entry.state) && finiteAtLeastOrNull(entry.targetTemperature, -273.15)
  && optionalFiniteAtLeastOrNull(entry.plannedDurationDays, 0) && optionalStringOrNull(entry.note)
  && (entry.targetTemperature !== null || allowsDurationOnlyPlan(entry.state, entry.plannedDurationDays));
const validatePlan = (value: unknown): FermentationPlanEntry[] => {
  if (!Array.isArray(value) || !value.every(validPlanEntry) || new Set(value.map(entry => entry.state)).size !== value.length) throw new Error('Ungültige Antwort für die individuelle Gärplanung.');
  return value;
};
const validateRecipe = (value: unknown): FermentationRecipe => {
  if (!guidanceObject(value) || !('phases' in value) || (value.phases !== null && (!Array.isArray(value.phases) || !value.phases.every((phase: unknown) => guidanceObject(phase)
    && fermentationStates.has(phase.state) && finiteAtLeastOrNull(phase.targetTemperature, -273.15) && finiteAtLeastOrNull(phase.plannedDurationDays, 0))))) {
    throw new Error('Ungültige Antwort für die Gärvorgaben des Rezepts.');
  }
  return value as FermentationRecipe;
};
const validTemperatureChange = (value: unknown): value is FermentationTemperatureChange => guidanceObject(value)
  && typeof value.targetTemperature === 'number' && Number.isFinite(value.targetTemperature) && value.targetTemperature >= -273.15
  && typeof value.changedAt === 'string' && Number.isFinite(Date.parse(value.changedAt));
const validateTemperatureChange = (value: unknown): FermentationTemperatureChange => {
  if (!validTemperatureChange(value)) throw new Error('Ungültige Antwort für die Solltemperaturänderung.');
  return value;
};
const validatePhaseHistory = (value: unknown, finishedBeerId: string): FermentationPhaseHistory[] => {
  if (!Array.isArray(value) || !value.every(phase => guidanceObject(phase) && Number.isInteger(phase.id)
    && phase.finishedBeerId === finishedBeerId && fermentationStates.has(phase.state)
    && typeof phase.startedAt === 'string' && Number.isFinite(Date.parse(phase.startedAt)) && instantOrNull(phase.endedAt)
    && finiteAtLeastOrNull(phase.targetTemperature, -273.15) && finiteAtLeastOrNull(phase.plannedDurationDays, 0) && finiteAtLeastOrNull(phase.actualDurationSeconds, 0)
    && (phase.note === null || typeof phase.note === 'string') && Array.isArray(phase.temperatureChanges) && phase.temperatureChanges.every(validTemperatureChange))) {
    throw new Error('Ungültige Antwort für die Gärphasen-Historie.');
  }
  return value as FermentationPhaseHistory[];
};
const validJournalEntry = (entry: unknown): entry is FermentationJournalEntry => guidanceObject(entry) && Number.isInteger(entry.id)
  && typeof entry.finishedBeerId === 'string' && (entry.phaseHistoryId === null || Number.isInteger(entry.phaseHistoryId))
  && typeof entry.note === 'string' && typeof entry.observedAt === 'string' && Number.isFinite(Date.parse(entry.observedAt))
  && typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt))
  && typeof entry.updatedAt === 'string' && Number.isFinite(Date.parse(entry.updatedAt));
const validateJournalEntry = (value: unknown, finishedBeerId: string): FermentationJournalEntry => {
  if (!validJournalEntry(value) || value.finishedBeerId !== finishedBeerId) throw new Error('Ungültige Antwort für den Gärungstagebucheintrag.');
  return value;
};
const validateJournal = (value: unknown, finishedBeerId: string): FermentationJournalEntry[] => {
  if (!Array.isArray(value) || !value.every(entry => validJournalEntry(entry) && entry.finishedBeerId === finishedBeerId)) throw new Error('Ungültige Antwort für das Gärungstagebuch.');
  return value;
};

export class FermentationRepository extends BaseRepository {
  static async getDetails(finishedBeerId: string): Promise<FermentationDetails> {
    const id = encodeURIComponent(finishedBeerId);
    const [actions, measurements, devices] = await Promise.all([
      this.getActions(finishedBeerId),
      this.get<FermentationMeasurementDTO[]>(`fermentation/beers/${id}/measurements`),
      this.getDevices(),
    ]);
    return {actions, measurements: measurements.map(mapFermentationMeasurement), devices};
  }
  static async getActions(finishedBeerId: string): Promise<FermentationAction[]> {
    const actions = await this.get<FermentationActionDTO[]>(`fermentation/beers/${encodeURIComponent(finishedBeerId)}/recipe-actions`);
    return actions.map(mapFermentationAction);
  }
  static async getDevices(): Promise<FermentationDevice[]> {
    const devices = await this.get<FermentationDeviceDTO[]>('fermentation/devices');
    return devices.map(mapFermentationDevice);
  }
  static async requestTemperature(finishedBeerId: string): Promise<FermentationMeasurement> {
    const result = await this.post<TemperatureRequestResultDTO>(`fermentation/beers/${encodeURIComponent(finishedBeerId)}/temperature-request`, undefined);
    const measurement = result.measurement;
    if (result.supported !== true || result.status !== 'COMPLETED' || !measurement ||
        (typeof measurement.id !== 'string' && typeof measurement.id !== 'number') ||
        (measurement.beerId ?? measurement.finishedBeerId) !== finishedBeerId ||
        typeof measurement.measuredAt !== 'string' || !Number.isFinite(Date.parse(measurement.measuredAt)) ||
        measurement.source !== 'SENSOR') {
      throw new Error('Ungültige Antwort auf die Temperaturmessung.');
    }
    return mapFermentationMeasurement(measurement);
  }
  static async getMeasurementsAfter(finishedBeerId: string, cursor?: FermentationMeasurementCursor): Promise<FermentationMeasurement[]> {
    const query = cursor ? `?afterTimestamp=${encodeURIComponent(cursor.createdAt)}&afterId=${encodeURIComponent(cursor.id)}` : '';
    const measurements = await this.get<FermentationMeasurementDTO[]>(`fermentation/beers/${encodeURIComponent(finishedBeerId)}/measurements${query}`);
    return measurements.map(mapFermentationMeasurement);
  }
  static async getBubbleActivity(finishedBeerId: string, from?: string, to?: string, afterId?: string): Promise<BubbleActivity[]> {
    const query = new URLSearchParams();
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    if (afterId) query.set('afterId', afterId);
    const suffix = query.toString();
    const activity = await this.get<BubbleActivityDTO[]>(`fermentation/beers/${encodeURIComponent(finishedBeerId)}/bubble-activity${suffix ? `?${suffix}` : ''}`);
    return activity.map(mapBubbleActivity);
  }
  static async createMeasurement(value: CreateFermentationMeasurement): Promise<FermentationMeasurement> {
    const {finishedBeerId, ...measurement} = value as any;
    const payload: Record<string, unknown> = {};
    if (measurement.measuredAt !== undefined) payload.measuredAt = measurement.measuredAt;
    if (measurement.plato !== undefined) payload.plato = measurement.plato;
    if (measurement.note !== undefined) payload.note = measurement.note;
    if (measurement.beerTemperatureC !== undefined) payload.beerTemperatureC = measurement.beerTemperatureC;
    if (measurement.ambientTemperatureC !== undefined) payload.ambientTemperatureC = measurement.ambientTemperatureC;

    const created = await this.post<FermentationMeasurementDTO>(`fermentation/beers/${encodeURIComponent(finishedBeerId)}/measurements`, payload);
    return mapFermentationMeasurement(created);
  }
  static async completeAction(finishedBeerId: string, actionId: string): Promise<FermentationAction> {
    const action = await this.post<FermentationActionDTO>(`fermentation/beers/${encodeURIComponent(finishedBeerId)}/recipe-actions/${encodeURIComponent(actionId)}/complete`, {});
    return mapFermentationAction(action);
  }
  static async skipAction(finishedBeerId: string, actionId: string): Promise<FermentationAction> {
    const response = await this.post<FermentationActionDTO | undefined>(`fermentation/beers/${encodeURIComponent(finishedBeerId)}/recipe-actions/${encodeURIComponent(actionId)}/skip`, {});
    if (response?.actionId === actionId && response.status === 'SKIPPED') return mapFermentationAction(response);

    // Older responses may acknowledge the write without returning the runtime action.
    const action = (await this.getActions(finishedBeerId)).find(item => item.actionId === actionId && item.status === 'SKIPPED');
    if (!action) throw new Error('Das Überspringen konnte nicht aus den Gärungsaktionen bestätigt werden.');
    return action;
  }
  static async assignDevice(deviceUid: string, finishedBeerId: string): Promise<FermentationDevice> {
    const device = await this.post<FermentationDeviceDTO>(`fermentation/devices/${encodeURIComponent(deviceUid)}/assignment`, {beerId: finishedBeerId});
    return mapFermentationDevice(device);
  }
  static async updateDeviceDisplayName(deviceUid: string, displayName: string | null): Promise<FermentationDevice> {
    const device = await this.patch<FermentationDeviceDTO>(`fermentation/devices/${encodeURIComponent(deviceUid)}`, {displayName});
    return mapFermentationDevice(device);
  }
  static unassignDevice(deviceUid: string): Promise<void> {
    return this.delete(`fermentation/devices/${encodeURIComponent(deviceUid)}/assignment`);
  }

  static async getRecipeGuidance(finishedBeerId: string): Promise<FermentationRecipe> {
    return validateRecipe(await this.get(`finishedbeer/${encodeURIComponent(finishedBeerId)}/fermentation-recipe`));
  }

  static async getPlan(finishedBeerId: string): Promise<FermentationPlanEntry[]> {
    return validatePlan(await this.get(`finishedbeer/${encodeURIComponent(finishedBeerId)}/fermentation-plan`));
  }

  static async replacePlan(finishedBeerId: string, plan: FermentationPlanEntry[]): Promise<FermentationPlanEntry[]> {
    return validatePlan(await this.put(`finishedbeer/${encodeURIComponent(finishedBeerId)}/fermentation-plan`, plan));
  }

  static async getPhaseHistory(finishedBeerId: string): Promise<FermentationPhaseHistory[]> {
    return validatePhaseHistory(await this.get(`finishedbeer/${encodeURIComponent(finishedBeerId)}/fermentation-phases`), finishedBeerId);
  }

  static async addTemperatureChange(finishedBeerId: string, phaseId: number, targetTemperature: number): Promise<FermentationTemperatureChange> {
    return validateTemperatureChange(await this.post(`finishedbeer/${encodeURIComponent(finishedBeerId)}/fermentation-phases/${phaseId}/temperature-changes`, {targetTemperature}));
  }

  static async updatePhaseNote(finishedBeerId: string, phaseId: number, note: string | null): Promise<Pick<PhaseParameters, 'note'>> {
    const response = await this.patch<unknown>(`finishedbeer/${encodeURIComponent(finishedBeerId)}/fermentation-phases/${phaseId}/note`, {note});
    if (!guidanceObject(response) || !('note' in response) || (response.note !== null && typeof response.note !== 'string')) throw new Error('Ungültige Antwort für den Phasenkommentar.');
    return {note: response.note};
  }

  static async getJournal(finishedBeerId: string): Promise<FermentationJournalEntry[]> {
    return validateJournal(await this.get(`finishedbeer/${encodeURIComponent(finishedBeerId)}/fermentation-journal`), finishedBeerId);
  }

  static async createJournalEntry(finishedBeerId: string, entry: FermentationJournalWrite): Promise<FermentationJournalEntry> {
    return validateJournalEntry(await this.post(`finishedbeer/${encodeURIComponent(finishedBeerId)}/fermentation-journal`, entry), finishedBeerId);
  }

  static async updateJournalEntry(finishedBeerId: string, entryId: number, entry: FermentationJournalWrite): Promise<FermentationJournalEntry> {
    return validateJournalEntry(await this.put(`finishedbeer/${encodeURIComponent(finishedBeerId)}/fermentation-journal/${entryId}`, entry), finishedBeerId);
  }

  static deleteJournalEntry(finishedBeerId: string, entryId: number): Promise<void> {
    return this.delete(`finishedbeer/${encodeURIComponent(finishedBeerId)}/fermentation-journal/${entryId}`);
  }
}
