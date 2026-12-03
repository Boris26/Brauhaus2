import axios from 'axios';
import {BaseURL} from '../global';
import {OperationalSettings, OperationalSettingsSection, TemperatureLearningStatus} from '../model/OperationalSettings';

const SETTINGS_URL = `${BaseURL}/Settings`;

export class OperationalSettingsRepository {
    static async get(): Promise<OperationalSettings> {
        const response = await axios.get<OperationalSettings>(SETTINGS_URL);
        return response.data;
    }

    static async getTemperatureLearning(): Promise<TemperatureLearningStatus> {
        return (await axios.get<TemperatureLearningStatus>(`${SETTINGS_URL}/temperatureControl/learning`)).data;
    }

    static async resetTemperatureLearning(): Promise<TemperatureLearningStatus> {
        return (await axios.post<TemperatureLearningStatus>(`${SETTINGS_URL}/temperatureControl/learning/reset`)).data;
    }

    static async getSection<Section extends OperationalSettingsSection>(
        section: Section,
    ): Promise<OperationalSettings[Section]> {
        const response = await axios.get<OperationalSettings[Section]>(`${SETTINGS_URL}/${section}`);
        return response.data;
    }

    static async updateSection<Section extends OperationalSettingsSection>(
        section: Section,
        settings: OperationalSettings[Section],
    ): Promise<OperationalSettings[Section]> {
        const response = await axios.put<OperationalSettings[Section]>(`${SETTINGS_URL}/${section}`, settings);
        return response.data;
    }
}
