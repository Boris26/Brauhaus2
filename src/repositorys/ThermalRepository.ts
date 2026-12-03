import axios from 'axios';
import {BaseURL} from '../global';
import {CalibrationOverview, CalibrationParameters, CalibrationSample, CalibrationSession} from '../model/ThermalCalibration';
import {BrewForecast, BrewForecastRequest} from '../model/ThermalForecast';

const calibrationUrl = `${BaseURL}/ThermalCalibration`;
const sessionUrl = (id: string) => `${calibrationUrl}/${encodeURIComponent(id)}`;

export class ThermalRepository {
    static async overview(): Promise<CalibrationOverview> {
        return (await axios.get<CalibrationOverview>(calibrationUrl)).data;
    }

    static async start(parameters: CalibrationParameters, socketId: string): Promise<CalibrationSession> {
        return (await axios.post<CalibrationSession>(calibrationUrl, parameters, {headers: {'X-Socket-ID': socketId}})).data;
    }

    static async stop(id: string): Promise<CalibrationSession> {
        return (await axios.post<CalibrationSession>(`${sessionUrl(id)}/stop`)).data;
    }

    static async samples(id: string, after = 0): Promise<CalibrationSession & {measurements: CalibrationSample[]}> {
        return (await axios.get<CalibrationSession & {measurements: CalibrationSample[]}>(sessionUrl(id), {params: {after}})).data;
    }

    static async export(id: string, format: 'csv' | 'json'): Promise<Blob> {
        return (await axios.get<Blob>(`${sessionUrl(id)}/export`, {params: {format}, responseType: 'blob'})).data;
    }

    static async adoptProfile(id: string): Promise<void> {
        await axios.post(`${BaseURL}/ThermalModel/profiles`, {calibrationId: id, confirmed: true});
    }

    static async forecast(request: BrewForecastRequest): Promise<BrewForecast> {
        return (await axios.post<BrewForecast>(`${BaseURL}/ThermalModel/forecast`, request, {timeout: 8000})).data;
    }

    static async modelExport(): Promise<Blob> {
        return (await axios.get<Blob>(`${BaseURL}/ThermalModel/export`, {responseType: 'blob'})).data;
    }
}
