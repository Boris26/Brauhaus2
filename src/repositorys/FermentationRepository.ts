import {BaseRepository} from './BaseRepository';
import {BubbleActivity, BubbleActivityDTO, CreateFermentationMeasurement, FermentationAction, FermentationActionDTO, FermentationDetails, FermentationDevice, FermentationDeviceDTO, FermentationMeasurement, FermentationMeasurementDTO, TemperatureRequestResultDTO, mapBubbleActivity, mapFermentationAction, mapFermentationDevice, mapFermentationMeasurement} from '../model/Fermentation';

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
  static async getMeasurementsAfter(finishedBeerId: string, afterId: string): Promise<FermentationMeasurement[]> {
    const measurements = await this.get<FermentationMeasurementDTO[]>(`fermentation/beers/${encodeURIComponent(finishedBeerId)}/measurements?afterId=${encodeURIComponent(afterId)}`);
    return measurements.map(mapFermentationMeasurement);
  }
  static async getBubbleActivity(finishedBeerId: string, from?: string, to?: string): Promise<BubbleActivity[]> {
    const query = new URLSearchParams();
    if (from) query.set('from', from);
    if (to) query.set('to', to);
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
  static skipAction(finishedBeerId: string, actionId: string): Promise<FermentationAction> {
    return this.post(`fermentation/beers/${encodeURIComponent(finishedBeerId)}/recipe-actions/${encodeURIComponent(actionId)}/skip`, {});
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
}
