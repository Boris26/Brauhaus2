import {BaseRepository} from './BaseRepository';
import {ServiceSettings} from '../model/ServiceSettings';

export const serviceSettingsChanged = 'service-settings-changed';

export class ServiceSettingsRepository extends BaseRepository {
    static getSettings(): Promise<ServiceSettings> {
        return this.get<ServiceSettings>('config/services');
    }

    static async update(settings: ServiceSettings): Promise<ServiceSettings> {
        const confirmed = await this.put<ServiceSettings>('config/services', settings);
        window.dispatchEvent(new Event(serviceSettingsChanged));
        return confirmed;
    }
}
