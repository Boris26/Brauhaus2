import axios from 'axios';
import {BaseURL} from '../global';
import {SensorSetupMode, TemperatureSensorsSnapshot} from '../model/TemperatureSensors';

const sensors = `${BaseURL}/TemperatureSensors`;
const initialization = `${sensors}/Initialization`;
const request = {timeout: 8000};

export class TemperatureSensorsRepository {
    static async configure(ambientEnabled: boolean, ambientIntervalSeconds: number, confirmedProcessId?: string) {
        return (await axios.put<TemperatureSensorsSnapshot>(sensors,
            {ambientEnabled, ambientIntervalSeconds, confirmedProcessId}, request)).data;
    }

    static async start(mode: SensorSetupMode) {
        return (await axios.post<TemperatureSensorsSnapshot>(initialization, {mode}, request)).data;
    }

    static async advance(id: string, revision: number, action: 'scan' | 'confirm' | 'abort') {
        return (await axios.post<TemperatureSensorsSnapshot>(`${initialization}/${encodeURIComponent(id)}`,
            {action, revision}, request)).data;
    }
}
