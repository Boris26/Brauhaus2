import {api} from './BaseRepository';
import {ServiceSettingsRepository, serviceSettingsChanged} from './ServiceSettingsRepository';

jest.mock('./BaseRepository', () => {
    const get = jest.fn();
    const put = jest.fn();
    return {api: {get, put}, BaseRepository: class {
        protected static async get<T>(path: string): Promise<T> { return (await get(path)).data; }
        protected static async put<T>(path: string, value: unknown): Promise<T> { return (await put(path, value)).data; }
    }};
});
const mockedApi = api as unknown as {get: jest.Mock; put: jest.Mock};
const settings = {fermentationSensor: {webUiUrl: null}, victoriaLogs: {webUiUrl: 'https://logs.local/ui'}, postgresql: {webUiUrl: null}};

beforeEach(() => jest.clearAllMocks());

it('uses the database config/services path and canonical response', async () => {
    mockedApi.get.mockResolvedValue({data: settings});
    await expect(ServiceSettingsRepository.getSettings()).resolves.toEqual(settings);
    expect(mockedApi.get).toHaveBeenCalledWith('config/services');
});

it('announces changes only after successful full replacement', async () => {
    const changed = jest.fn();
    window.addEventListener(serviceSettingsChanged, changed);
    try {
        mockedApi.put.mockRejectedValueOnce(new Error('offline'));
        await expect(ServiceSettingsRepository.update(settings)).rejects.toThrow('offline');
        expect(changed).not.toHaveBeenCalled();
        mockedApi.put.mockResolvedValueOnce({data: settings});
        await expect(ServiceSettingsRepository.update(settings)).resolves.toEqual(settings);
        expect(mockedApi.put).toHaveBeenLastCalledWith('config/services', settings);
        expect(changed).toHaveBeenCalledTimes(1);
    } finally { window.removeEventListener(serviceSettingsChanged, changed); }
});
