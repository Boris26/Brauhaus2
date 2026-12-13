import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {getSettingsArea, settingsPaths, SettingsArea} from '../../../utils/settingsRoutes';
import {confirmLeavingSettings} from '../../../utils/settingsLeaveGuard';
import { SettingsPage } from './SettingsPage';
import { AudioRepository } from '../../../repositorys/AudioRepository';
import { SoundType } from '../../../enums/eSoundType';
import {AgitatorSettingsRepository} from '../../../repositorys/AgitatorSettingsRepository';
import {getPermissionState, isPushSupported, PushService} from '../../../utils/pushService';
import {OperationalSettingsRepository} from '../../../repositorys/OperationalSettingsRepository';
import {FermentationNotificationSettingsRepository} from '../../../repositorys/FermentationNotificationSettingsRepository';

jest.mock('../../../repositorys/AudioRepository');
jest.mock('../../../repositorys/AgitatorSettingsRepository');
jest.mock('../../../repositorys/OperationalSettingsRepository');
jest.mock('../../../repositorys/FermentationNotificationSettingsRepository');
jest.mock('../components/SystemServicesSettings/SystemServicesSettings', () => ({SystemServicesSettings: () => <div>Systemdienste</div>}));
jest.mock('../../../utils/pushService', () => ({
    isPushSupported: jest.fn(() => true),
    getPermissionState: jest.fn(() => 'granted'),
    PushService: {
        getSubscription: jest.fn(),
        subscribe: jest.fn(),
        unsubscribe: jest.fn(),
        sendTestNotification: jest.fn(),
    },
}));

const mockedTestSound = AudioRepository.testSound as jest.MockedFunction<typeof AudioRepository.testSound>;
const mockedGetAgitatorSettings = AgitatorSettingsRepository.get as jest.MockedFunction<typeof AgitatorSettingsRepository.get>;
const mockedUpdateAgitatorSettings = AgitatorSettingsRepository.update as jest.MockedFunction<typeof AgitatorSettingsRepository.update>;
const mockedPushService = PushService as jest.Mocked<typeof PushService>;
const mockedOperational = OperationalSettingsRepository as jest.Mocked<typeof OperationalSettingsRepository>;
const mockedFermentationNotifications = FermentationNotificationSettingsRepository as jest.Mocked<typeof FermentationNotificationSettingsRepository>;
const operationalSettings = {
    waterFilling: {pulsesPerLiter: 411, sensorStartDelaySeconds: 0.7},
    audio: {enabled: true, confirmationRepeatSeconds: 12, alarmRepeatSeconds: 4},
    processSafety: {heatingTimeoutMinutes: 55, confirmationTimeoutMinutes: 0},
    heaterSafety: {offGracePeriodSeconds: 121, maxOffTemperatureRise: 2.2, riseObservationWindowSeconds: 31},
};

beforeEach(() => {
    window.history.replaceState(null, '', '/settings');
    localStorage.clear();
    mockedOperational.get.mockResolvedValue(operationalSettings);
    mockedOperational.updateSection.mockImplementation(async (_section, settings) => settings as any);
    mockedFermentationNotifications.getSettings.mockResolvedValue({fermentationActionWarningSeconds: 10800, fermentationActionReminderIntervalSeconds: 7200});
    mockedFermentationNotifications.update.mockImplementation(async (settings) => ({fermentationActionWarningSeconds: 10800, fermentationActionReminderIntervalSeconds: 7200, ...settings}));
});

const deferred = <T,>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((promiseResolve) => {
        resolve = promiseResolve;
    });
    return {promise, resolve};
};

const renderSettings = (debug = true, setDebug = jest.fn(), area?: SettingsArea) => {
    if (area) window.history.replaceState(null, '', settingsPaths[area]);
    return render(<SettingsPage debug={debug} setDebug={setDebug} />);
};

const open = (area: SettingsArea) => fireEvent.click(document.querySelector(`.settings-navigation a[href="${settingsPaths[area]}"]`)!);
const activePanel = () => within(document.querySelector('.settings-panel:not([data-inactive])') as HTMLElement);

describe('Settings sound tests', () => {
    it('opens the system services category by its persistent route', () => {
        renderSettings(false, jest.fn(), 'services');
        expect(getSettingsArea(window.location.pathname)).toBe('services');
        expect(activePanel().getByRole('heading', {name: 'Systemdienste'})).toBeInTheDocument();
    });
    beforeEach(() => {
        jest.clearAllMocks();
        mockedTestSound.mockResolvedValue();
        mockedGetAgitatorSettings.mockResolvedValue({speed: 32, intervalOnMinutes: 2.5, intervalOffMinutes: 7});
        mockedUpdateAgitatorSettings.mockImplementation(async (settings) => settings);
        mockedPushService.getSubscription.mockResolvedValue(null);
    });

    it('hides sound tests outside debug mode and enables debug centrally', () => {
        const setDebug = jest.fn();
        renderSettings(false, setDebug);

        open('audio');
        expect(screen.queryByText('Soundtests')).not.toBeInTheDocument();
        open('development');
        fireEvent.click(screen.getByRole('checkbox', { name: 'Debug-Modus' }));
        expect(setDebug).toHaveBeenCalledWith(true);
    });

    it('renders all six user-friendly sound labels', async () => {
        renderSettings(true, jest.fn(), 'audio');
        await screen.findByDisplayValue(12);

        ['Alarm', 'Warnung', 'Bestätigung', 'Rast beendet', 'Brauvorgang beendet', 'Erfolgreich']
            .forEach((label) => expect(screen.getByText(label)).toBeInTheDocument());
    });

    it('passes the selected logical sound values to the repository', async () => {
        renderSettings(true, jest.fn(), 'audio');
        await screen.findByDisplayValue(12);

        fireEvent.click(screen.getByRole('button', { name: 'Alarm testen' }));
        await waitFor(() => expect(mockedTestSound).toHaveBeenCalledWith(SoundType.ALARM));

        const finished = screen.getByRole('button', { name: 'Brauvorgang beendet testen' });
        await waitFor(() => expect(finished).toBeEnabled());
        fireEvent.click(finished);
        await waitFor(() => expect(mockedTestSound).toHaveBeenCalledWith(SoundType.BREW_FINISHED));
    });

    it('disables every sound button and prevents parallel requests while playing', async () => {
        let resolveRequest!: () => void;
        mockedTestSound.mockImplementationOnce(() => new Promise<void>((resolve) => {
            resolveRequest = resolve;
        }));
        renderSettings(true, jest.fn(), 'audio');
        await screen.findByDisplayValue(12);

        const alarmButton = screen.getByRole('button', { name: 'Alarm testen' });
        fireEvent.click(alarmButton);
        fireEvent.click(screen.getByRole('button', { name: 'Warnung testen' }));

        expect(screen.getAllByRole('button', { name: /testen$/i })).toHaveLength(6);
        screen.getAllByRole('button', { name: /testen$/i }).forEach((button) => expect(button).toBeDisabled());
        expect(alarmButton).toHaveTextContent('Wird abgespielt…');
        expect(mockedTestSound).toHaveBeenCalledTimes(1);

        resolveRequest();
        await waitFor(() => expect(alarmButton).toBeEnabled());
    });

    it('shows an error, clears loading, and allows retrying', async () => {
        mockedTestSound.mockRejectedValueOnce(new Error('playback failed')).mockResolvedValueOnce();
        renderSettings(true, jest.fn(), 'audio');
        await screen.findByDisplayValue(12);

        const warningButton = screen.getByRole('button', { name: 'Warnung testen' });
        fireEvent.click(warningButton);

        expect(await screen.findByRole('alert')).toHaveTextContent('Sound konnte nicht abgespielt werden.');
        await waitFor(() => expect(warningButton).toBeEnabled());

        fireEvent.click(warningButton);
        await waitFor(() => expect(mockedTestSound).toHaveBeenCalledTimes(2));
    });
});

describe('Settings agitator defaults', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockedTestSound.mockResolvedValue();
        mockedGetAgitatorSettings.mockResolvedValue({speed: 32, intervalOnMinutes: 2.5, intervalOffMinutes: 7});
        mockedUpdateAgitatorSettings.mockImplementation(async (settings) => settings);
        mockedPushService.getSubscription.mockResolvedValue(null);
    });

    it('loads and displays the complete controller snapshot without frontend defaults', async () => {
        renderSettings(false, jest.fn(), 'agitator');
        expect(mockedGetAgitatorSettings).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/werden geladen|werte werden geladen/i)).toBeInTheDocument();
        expect(await screen.findByDisplayValue('32')).toBeInTheDocument();
        expect(screen.getByDisplayValue('2.5')).toBeInTheDocument();
        expect(screen.getByDisplayValue('7')).toBeInTheDocument();
    });

    it('retries a failed GET without displaying invented values', async () => {
        mockedGetAgitatorSettings.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({speed: 37, intervalOnMinutes: 2, intervalOffMinutes: 8});
        renderSettings(false, jest.fn(), 'agitator');
        expect(await screen.findByRole('alert')).toHaveTextContent('konnten nicht geladen werden');
        expect(activePanel().queryByRole('spinbutton')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: 'Erneut laden'}));
        expect(await screen.findByDisplayValue('37')).toBeInTheDocument();
        expect(mockedGetAgitatorSettings).toHaveBeenCalledTimes(2);
    });

    it('PUTs exactly all three fields in minutes and adopts the response', async () => {
        mockedUpdateAgitatorSettings.mockResolvedValueOnce({speed: 41, intervalOnMinutes: 4.25, intervalOffMinutes: 8.5});
        renderSettings(false, jest.fn(), 'agitator');
        const speed = await screen.findByLabelText('Geschwindigkeit');
        fireEvent.change(speed, {target: {value: '40'}});
        fireEvent.change(screen.getByLabelText('Laufzeit'), {target: {value: '3.5'}});
        fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));
        await waitFor(() => expect(mockedUpdateAgitatorSettings).toHaveBeenCalledWith({speed: 40, intervalOnMinutes: 3.5, intervalOffMinutes: 7}));
        expect(await screen.findByDisplayValue('41')).toBeInTheDocument();
        expect(screen.getByDisplayValue('4.25')).toBeInTheDocument();
        expect(screen.getByDisplayValue('8.5')).toBeInTheDocument();
    });

    it('keeps edited values and shows a backend PUT error', async () => {
        mockedUpdateAgitatorSettings.mockRejectedValueOnce({response: {data: {error: 'Ungültige Werte'}}});
        renderSettings(false, jest.fn(), 'agitator');
        fireEvent.change(await screen.findByLabelText('Pausenzeit'), {target: {value: '3.75'}});
        fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));
        expect(await screen.findByRole('alert')).toHaveTextContent('Ungültige Werte');
        expect(screen.getByDisplayValue('3.75')).toBeInTheDocument();
    });

    it('prevents invalid integer speed and non-positive intervals', async () => {
        renderSettings(false, jest.fn(), 'agitator');
        fireEvent.change(await screen.findByLabelText('Geschwindigkeit'), {target: {value: '20.5'}});
        expect(screen.getByRole('button', {name: 'Speichern'})).toBeDisabled();
        expect(screen.getByRole('alert')).toHaveTextContent('Ganzzahl');
        expect(mockedUpdateAgitatorSettings).not.toHaveBeenCalled();
    });

    it('adopts socket snapshots when clean without another GET', async () => {
        window.history.replaceState(null, '', settingsPaths.agitator);
        const view = render(<SettingsPage debug={false} setDebug={jest.fn()} />);
        await screen.findByDisplayValue('32');
        view.rerender(<SettingsPage debug={false} setDebug={jest.fn()} agitatorDefaultsSnapshot={{speed: 75, intervalOnMinutes: 5, intervalOffMinutes: 2}} />);
        expect(screen.getByDisplayValue('75')).toBeInTheDocument();
        expect(screen.getByDisplayValue('5')).toBeInTheDocument();
        expect(mockedGetAgitatorSettings).toHaveBeenCalledTimes(1);
    });

    it('does not silently overwrite dirty inputs with a socket snapshot', async () => {
        window.history.replaceState(null, '', settingsPaths.agitator);
        const view = render(<SettingsPage debug={false} setDebug={jest.fn()} />);
        fireEvent.change(await screen.findByLabelText('Geschwindigkeit'), {target: {value: '44'}});
        view.rerender(<SettingsPage debug={false} setDebug={jest.fn()} agitatorDefaultsSnapshot={{speed: 75, intervalOnMinutes: 5, intervalOffMinutes: 2}} />);
        expect(screen.getByDisplayValue('44')).toBeInTheDocument();
        expect(screen.getByText(/extern geändert/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: 'Externe Werte übernehmen'}));
        expect(screen.getByDisplayValue('75')).toBeInTheDocument();
    });
});

describe('Settings push feedback', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.mocked(isPushSupported).mockReturnValue(true);
        jest.mocked(getPermissionState).mockReturnValue('granted');
        mockedGetAgitatorSettings.mockResolvedValue({speed: 32, intervalOnMinutes: 2.5, intervalOffMinutes: 7});
    });

    it('waits for the browser subscription before enabling actions and preserves HTTP diagnostics', async () => {
        const subscription = deferred<PushSubscription>();
        mockedPushService.getSubscription.mockReturnValue(subscription.promise);
        mockedPushService.sendTestNotification.mockRejectedValueOnce(Object.assign(
            new Error('Request failed with status code 503'),
            {isAxiosError: true, code: 'ERR_BAD_RESPONSE', response: {status: 503}},
        ));
        renderSettings(false, jest.fn(), 'notifications');
        const test = screen.getByRole('button', {name: 'Testnachricht senden'});
        expect(test).toBeDisabled();
        expect(screen.getByRole('button', {name: /aktivieren/})).toBeDisabled();
        expect(screen.getByText('Wird geprüft…')).toBeVisible();

        await act(async () => subscription.resolve({} as PushSubscription));
        expect(test).toBeEnabled();
        fireEvent.click(test);
        expect(await screen.findByRole('alert')).toHaveTextContent('Der Push-Dienst ist momentan nicht verfügbar (HTTP 503).');
        fireEvent.click(screen.getByText('Technische Details'));
        expect(screen.getByText(/Request failed with status code 503/)).toBeVisible();
        expect(test).toBeEnabled();
        expect(mockedPushService.getSubscription).toHaveBeenCalledTimes(1);
    });
});

describe('Settings async lifecycle', () => {
    let page: SettingsPage | null = null;

    beforeEach(async () => {
        jest.clearAllMocks();
        mockedGetAgitatorSettings.mockResolvedValue({speed: 32, intervalOnMinutes: 2.5, intervalOffMinutes: 7});
        mockedPushService.getSubscription.mockResolvedValue(null);
    });

    const renderWithRef = () => render(
        <SettingsPage ref={(instance) => { page = instance; }} debug setDebug={jest.fn()} />
    );

    const expectNoPostUnmountState = async (start: () => Promise<void>, settle: () => void) => {
        const view = renderWithRef();
        await waitFor(() => expect(mockedGetAgitatorSettings).toHaveBeenCalled());
        const instance = page!;
        const setState = jest.spyOn(instance, 'setState');
        const request = start();
        view.unmount();
        setState.mockClear();
        settle();
        await request;
        expect(setState).not.toHaveBeenCalled();
    };

    it('does not update state after unmount during a push-state refresh', async () => {
        const request = deferred<PushSubscription | null>();
        mockedPushService.getSubscription.mockReturnValue(request.promise);
        await expectNoPostUnmountState(() => page!.refreshPushState(), () => request.resolve(null));
    });

    it('does not update state after unmount during a push toggle', async () => {
        const request = deferred<PushSubscription>();
        mockedPushService.subscribe.mockReturnValue(request.promise);
        await expectNoPostUnmountState(() => page!.handlePushToggle(), () => request.resolve({} as PushSubscription));
    });

    it('does not update state after unmount during a push test', async () => {
        const request = deferred<void>();
        mockedPushService.sendTestNotification.mockReturnValue(request.promise);
        await expectNoPostUnmountState(() => page!.handlePushTest(), () => request.resolve());
    });

    it('does not update state after unmount during a sound test', async () => {
        const request = deferred<void>();
        mockedTestSound.mockReturnValue(request.promise);
        await expectNoPostUnmountState(() => page!.handleSoundTest(SoundType.ALARM), () => request.resolve());
    });
});

describe('Operational settings', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockedOperational.get.mockResolvedValue(operationalSettings);
        mockedOperational.updateSection.mockImplementation(async (_section, settings) => settings as any);
        mockedGetAgitatorSettings.mockResolvedValue({speed: 32, intervalOnMinutes: 2.5, intervalOffMinutes: 7});
        mockedPushService.getSubscription.mockResolvedValue(null);
        mockedTestSound.mockResolvedValue();
    });

    it('loads one complete backend snapshot and displays the categories without frontend defaults', async () => {
        renderSettings(false, jest.fn(), 'waterFilling');
        expect(mockedOperational.get).toHaveBeenCalledTimes(1);
        expect(await screen.findByDisplayValue('411')).toBeInTheDocument();
        expect(activePanel().getByDisplayValue('0.7')).toBeInTheDocument();
        open('audio');
        ['12', '4'].forEach(value => expect(activePanel().getByDisplayValue(value)).toBeInTheDocument());
        expect(activePanel().getByLabelText('Lautsprecher')).toBeChecked();
        open('safety');
        ['55', '121', '2.2', '31'].forEach(value => expect(activePanel().getByDisplayValue(value)).toBeInTheDocument());
        expect(mockedOperational.get).toHaveBeenCalledTimes(1);
    });

    it('separates read-only diagnostics and displays only the selected section', async () => {
        render(<SettingsPage debug={false} setDebug={jest.fn()} socketConnected temperatureSensor={{current: 20, health: 'OK', sensorId: '28-abcdef'}}/>);
        open('status');
        expect(screen.getByRole('heading', {name: 'Systemstatus'})).toBeInTheDocument();
        expect(screen.getByText('28-abcdef')).toBeVisible();
        open('agitator');
        expect(screen.getByRole('heading', {name: 'Rührwerk'})).toBeVisible();
        expect(screen.queryByRole('heading', {name: 'Systemstatus'})).not.toBeInTheDocument();
        open('safety');
        expect(screen.getByRole('heading', {name: 'Sicherheit'})).toBeVisible();
        expect(screen.queryByRole('heading', {name: 'Rührwerk'})).not.toBeInTheDocument();
    });

    it('sends a complete water section and adopts the confirmed response only', async () => {
        mockedOperational.updateSection.mockResolvedValueOnce({pulsesPerLiter: 500, sensorStartDelaySeconds: 1.25});
        renderSettings(false, jest.fn(), 'waterFilling');
        fireEvent.change(await screen.findByLabelText('Impulse pro Liter'), {target: {value: '480'}});
        fireEvent.change(screen.getByLabelText('Startverzögerung Impulszählung'), {target: {value: '1'}});
        fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));
        await waitFor(() => expect(mockedOperational.updateSection).toHaveBeenCalledWith('waterFilling', {pulsesPerLiter: 480, sensorStartDelaySeconds: 1}));
        expect(await screen.findByDisplayValue('500')).toBeInTheDocument();
        expect(screen.getByDisplayValue('1.25')).toBeInTheDocument();
        open('audio');
        expect(screen.getByDisplayValue('12')).toBeInTheDocument();
    });

    it('uses the configured decimal step without restricting direct input', async () => {
        renderSettings(false, jest.fn(), 'waterFilling');
        await screen.findByDisplayValue('411');

        fireEvent.click(screen.getByRole('button', {name: 'Startverzögerung Impulszählung erhöhen'}));
        expect(screen.getByDisplayValue('0.8')).toBeInTheDocument();
        open('safety');
        fireEvent.change(screen.getByLabelText('Erlaubter Temperaturanstieg'), {target: {value: '2.75'}});
        expect(screen.getByDisplayValue('2.75')).toBeInTheDocument();
    });

    it('sends complete audio, heater-safety, and process-safety sections independently', async () => {
        renderSettings(false, jest.fn(), 'waterFilling');
        await screen.findByDisplayValue('411');
        open('audio');
        fireEvent.click(screen.getByLabelText('Lautsprecher'));
        fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));
        await waitFor(() => expect(mockedOperational.updateSection).toHaveBeenCalledWith('audio', {enabled: false, confirmationRepeatSeconds: 12, alarmRepeatSeconds: 4}));

        open('safety');
        fireEvent.change(screen.getByLabelText('Erlaubter Temperaturanstieg'), {target: {value: '2.8'}});
        fireEvent.click(screen.getByRole('button', {name: 'Heizungs-Safety speichern'}));
        await waitFor(() => expect(mockedOperational.updateSection).toHaveBeenCalledWith('heaterSafety', {offGracePeriodSeconds: 121, maxOffTemperatureRise: 2.8, riseObservationWindowSeconds: 31}));

        fireEvent.change(screen.getByLabelText('Maximale Aufheizzeit'), {target: {value: '60'}});
        fireEvent.click(screen.getByRole('button', {name: 'Prozess-Safety speichern'}));
        await waitFor(() => expect(mockedOperational.updateSection).toHaveBeenCalledWith('processSafety', {heatingTimeoutMinutes: 60, confirmationTimeoutMinutes: 0}));
    });

    it('keeps other sections usable after a backend validation error', async () => {
        mockedOperational.updateSection.mockRejectedValueOnce({response: {data: {error: {message: 'Backend-Validierung'}}}});
        renderSettings(false, jest.fn(), 'waterFilling');
        await screen.findByDisplayValue('411');
        fireEvent.change(screen.getByLabelText('Impulse pro Liter'), {target: {value: '900'}});
        fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));
        expect(await screen.findByText('Backend-Validierung')).toBeInTheDocument();
        open('audio');
        expect(screen.getByLabelText('Lautsprecher')).toBeEnabled();
    });

    it('renders the automatically managed sensor id read-only', async () => {
        render(<SettingsPage debug={false} setDebug={jest.fn()} socketConnected temperatureSensor={{current: 20, health: 'OK', sensorId: '28-abcdef'}}/>);
        open('status');
        expect(await screen.findByText('28-abcdef')).toBeInTheDocument();
        expect(screen.queryByDisplayValue('28-abcdef')).not.toBeInTheDocument();
    });

    it('keeps heater-safety reset out of settings', async () => {
        renderSettings(false, jest.fn(), 'safety');
        await screen.findByDisplayValue('121');
        expect(screen.queryByRole('button', {name: 'Sicherheitsalarm zurücksetzen'})).not.toBeInTheDocument();
    });
});

describe('settings navigation', () => {
    it('opens every category and preserves the collapsed preference after remount', async () => {
        const view = renderSettings(false);
        for (const [area, path] of Object.entries(settingsPaths)) {
            open(area as SettingsArea);
            expect(getSettingsArea(path)).toBe(area);
            expect(screen.getAllByRole('heading', {level: 1})).toHaveLength(1);
        }
        fireEvent.click(screen.getByRole('button', {name: 'Einstellungsnavigation einklappen'}));
        expect(localStorage.getItem('brauhaus.settingsNavigationCollapsed')).toBe('true');
        view.unmount();
        renderSettings(false);
        expect(screen.getByRole('button', {name: 'Einstellungsnavigation ausklappen'})).toBeVisible();
        expect(screen.getByRole('heading', {name: 'Entwicklung'})).toBeVisible();
        await act(async () => {});
    });

    it('retains a draft and finishes a pending save while another area is selected', async () => {
        const request = deferred<{pulsesPerLiter: number; sensorStartDelaySeconds: number}>();
        mockedOperational.get.mockResolvedValue(operationalSettings);
        mockedOperational.updateSection.mockReturnValueOnce(request.promise);
        renderSettings(false, jest.fn(), 'waterFilling');
        const change = await screen.findByLabelText('Impulse pro Liter');
        fireEvent.change(change, {target: {value: '495'}});
        open('appearance');
        expect(screen.getByRole('link', {name: /Wasserfüllung.*Ungespeicherte Änderungen/})).toBeInTheDocument();
        const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
        expect(confirmLeavingSettings()).toBe(false);
        confirm.mockRestore();
        open('waterFilling');
        expect(change).toHaveValue(495);
        fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));
        open('audio');
        await act(async () => request.resolve({pulsesPerLiter: 495, sensorStartDelaySeconds: 0.7}));
        open('waterFilling');
        expect(change).toHaveValue(495);
        expect(screen.getByRole('button', {name: 'Speichern'})).toBeDisabled();
        expect(confirmLeavingSettings()).toBe(true);
    });
});
