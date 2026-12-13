import React from 'react';
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {SENSOR_SNAPSHOT_TIMEOUT_MS, SettingsPage} from './SettingsPage';
import {AgitatorSettingsRepository} from '../../../repositorys/AgitatorSettingsRepository';
import {OperationalSettingsRepository} from '../../../repositorys/OperationalSettingsRepository';
import {ThermalRepository} from '../../../repositorys/ThermalRepository';

jest.mock('axios', () => jest.requireActual('axios/dist/node/axios.cjs'));
jest.mock('file-saver', () => ({saveAs: jest.fn()}));
jest.mock('recharts', () => ({...jest.requireActual('recharts'), ResponsiveContainer: () => null}));
jest.mock('../../../repositorys/AgitatorSettingsRepository');
jest.mock('../../../repositorys/OperationalSettingsRepository');
jest.mock('../../../repositorys/ThermalRepository');
jest.mock('../../../repositorys/FermentationNotificationSettingsRepository', () => ({
    FermentationNotificationSettingsRepository: {getSettings: jest.fn(() => new Promise(() => undefined))},
}));
jest.mock('../../../utils/pushService', () => ({
    isPushSupported: jest.fn(() => false),
    getPermissionState: jest.fn(() => 'default'),
    PushService: {getSubscription: jest.fn()},
}));

const agitator = AgitatorSettingsRepository as jest.Mocked<typeof AgitatorSettingsRepository>;
const operational = OperationalSettingsRepository as jest.Mocked<typeof OperationalSettingsRepository>;
const thermal = ThermalRepository as jest.Mocked<typeof ThermalRepository>;

const thermalSettings = {
    hysteresisWidth: 0.8, waterHeatingLead: 1.5, waterHoldingLead: 0.3, mashHeatingLead: 0.4,
    mashHoldingLead: 0.2, minimumOnSeconds: 0, minimumOffSeconds: 2,
};
const baseSettings = () => ({
    waterFilling: {pulsesPerLiter: 411, sensorStartDelaySeconds: 0.7},
    audio: {enabled: true, confirmationRepeatSeconds: 12, alarmRepeatSeconds: 4},
    processSafety: {heatingTimeoutMinutes: 55, confirmationTimeoutMinutes: 0},
    heaterSafety: {offGracePeriodSeconds: 121, maxOffTemperatureRise: 2.2, riseObservationWindowSeconds: 31},
    temperatureControl: {...thermalSettings, shadowEnabled: false, adaptiveEnabled: false, maximumAdaptiveLead: 1},
});
const sensors: any = {
    epoch: 'e', revision: 1, canConfigure: true, settings: {ambientEnabled: false, ambientIntervalSeconds: 60, processSensorId: 'p'},
    setup: null, process: {sensorId: 'p', health: 'OK', current: 20, lastValidAt: null},
    ambient: {sensorId: null, health: 'DISABLED', current: null, lastValidAt: null},
};

const TITLES = ['Rührwerk', 'Wasserfüllung', 'Audio', 'Temperaturregelung', 'Temperatursensoren',
    'Temperaturkalibrierung', 'Sicherheit'];
const link = (title: string) => screen.getByText(title, {selector: '.settings-nav-label'}).closest('a')!;
const section = (title: string) => screen.getByText(title, {selector: 'h1'}).closest('section')!;
const open = (title: string) => fireEvent.click(link(title));
const status = (title: string) => link(title).getAttribute('aria-label')?.split(' · ')[1] ?? 'Bereit';
const numberInputs = (title: string) => within(section(title)).queryAllByRole('spinbutton', {hidden: true});
const unreachable = () => Object.assign(new Error('Network Error'), {response: undefined});

type Props = Partial<React.ComponentProps<typeof SettingsPage>>;
const page = (props: Props = {}) => <SettingsPage debug={false} setDebug={jest.fn()} {...props}/>;
const deferred = <T,>() => {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return {promise, resolve, reject};
};

beforeEach(() => {
    window.history.replaceState(null, '', '/settings');
    jest.resetAllMocks();
    agitator.get.mockResolvedValue({speed: 32, intervalOnMinutes: 2.5, intervalOffMinutes: 7});
    agitator.update.mockImplementation(async settings => settings);
    operational.get.mockResolvedValue(baseSettings() as any);
    operational.updateSection.mockImplementation(async (_section, settings) => settings as any);
    operational.getTemperatureLearning.mockResolvedValue({validCycles: {}, resetAt: null, durable: true});
    operational.resetTemperatureLearning.mockResolvedValue({validCycles: {}, resetAt: null, durable: true});
    thermal.overview.mockReturnValue(new Promise(() => undefined));
});

describe('controller unreachable when opening', () => {
    beforeEach(() => {
        agitator.get.mockRejectedValue(unreachable());
        operational.get.mockRejectedValue(unreachable());
    });

    it('keeps every area with a status, no invented values and no editable controls', async () => {
        render(page({socketConnected: false}));
        await waitFor(() => expect(status('Wasserfüllung')).toBe('Nicht erreichbar'));
        TITLES.forEach(title => expect(link(title)).toBeInTheDocument());
        ['Rührwerk', 'Wasserfüllung', 'Audio', 'Temperaturregelung', 'Temperaturkalibrierung', 'Sicherheit']
            .forEach(title => {
                expect(status(title)).toBe('Nicht erreichbar');
                open(title);
                expect(numberInputs(title)).toHaveLength(0);
                expect(within(section(title)).queryByRole('button', {name: 'Speichern', hidden: true})).not.toBeInTheDocument();
            });
        expect(status('Temperatursensoren')).toBe('Nicht erreichbar');
        expect(operational.updateSection).not.toHaveBeenCalled();
        expect(agitator.update).not.toHaveBeenCalled();
    });

    it('offers reloading that recovers once the controller answers', async () => {
        render(page({socketConnected: false}));
        await waitFor(() => expect(status('Wasserfüllung')).toBe('Nicht erreichbar'));
        operational.get.mockResolvedValue(baseSettings() as any);
        open('Wasserfüllung');
        fireEvent.click(within(section('Wasserfüllung')).getByRole('button', {name: 'Erneut laden', hidden: true}));
        open('Wasserfüllung');
        expect(await screen.findByDisplayValue('411')).toBeInTheDocument();
        expect(status('Wasserfüllung')).toBe('Bereit');
    });
});

describe('controller reachable when opening', () => {
    it('shows ready sections with controller values', async () => {
        render(page({socketConnected: true, temperatureSensors: sensors, temperatureSensorsFresh: true}));
        open('Wasserfüllung');
        expect(await screen.findByDisplayValue('411')).toBeInTheDocument();
        await waitFor(() => expect(status('Rührwerk')).toBe('Bereit'));
        ['Wasserfüllung', 'Audio', 'Temperaturregelung', 'Temperatursensoren', 'Temperaturkalibrierung', 'Sicherheit']
            .forEach(title => expect(status(title)).toBe('Bereit'));
        expect(operational.get).toHaveBeenCalledTimes(1);
    });

    it('stays operable when only the WebSocket is disconnected', async () => {
        render(page({socketConnected: false}));
        open('Wasserfüllung');
        fireEvent.change(await screen.findByLabelText('Impulse pro Liter'), {target: {value: '420'}});
        open('Wasserfüllung');
        fireEvent.click(within(section('Wasserfüllung')).getByRole('button', {name: 'Speichern', hidden: true}));
        await waitFor(() => expect(operational.updateSection).toHaveBeenCalledWith('waterFilling', {pulsesPerLiter: 420, sensorStartDelaySeconds: 0.7}));
        expect(status('Temperaturkalibrierung')).toBe('Nicht erreichbar');
        expect(thermal.overview).not.toHaveBeenCalled();
    });
});

describe('connection loss and reconnect', () => {
    it('keeps last loaded values visible but marked stale and blocks every write', async () => {
        const view = render(page({socketConnected: true, temperatureSensors: sensors, temperatureSensorsFresh: true}));
        open('Wasserfüllung');
        await screen.findByDisplayValue('411');
        operational.get.mockRejectedValue(unreachable());
        agitator.get.mockRejectedValue(unreachable());
        view.rerender(page({socketConnected: false, temperatureSensors: sensors, temperatureSensorsFresh: false}));

        await waitFor(() => expect(operational.get).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(status('Wasserfüllung')).toBe('Möglicherweise veraltet'));
        expect(screen.getByDisplayValue('411')).toBeDisabled();
        ['Rührwerk', 'Audio', 'Temperaturregelung', 'Sicherheit', 'Temperatursensoren']
            .forEach(title => expect(status(title)).toBe('Möglicherweise veraltet'));
        expect(section('Wasserfüllung')).toHaveTextContent('Zuletzt geladene Werte');
        ['Wasserfüllung', 'Sicherheit', 'Temperaturregelung', 'Temperaturkalibrierung'].forEach(open);
        numberInputs('Wasserfüllung').forEach(input => expect(input).toBeDisabled());
        within(section('Sicherheit')).getAllByRole('button', {hidden: true})
            .filter(button => button.textContent === 'Speichern').forEach(button => expect(button).toBeDisabled());
        expect(await within(section('Temperaturregelung')).findByRole('button', {name: 'Lernwerte zurücksetzen', hidden: true})).toBeDisabled();
        expect(within(section('Temperaturkalibrierung')).queryByRole('button', {hidden: true, name: /start/i})).not.toBeInTheDocument();
        expect(status('Temperaturkalibrierung')).toBe('Möglicherweise veraltet');
        expect(operational.updateSection).not.toHaveBeenCalled();
        expect(operational.resetTemperatureLearning).not.toHaveBeenCalled();
        expect(agitator.update).not.toHaveBeenCalled();
    });

    it('treats the values as current again when HTTP answers after a WebSocket loss', async () => {
        const view = render(page({socketConnected: true}));
        open('Wasserfüllung');
        await screen.findByDisplayValue('411');
        view.rerender(page({socketConnected: false}));
        await waitFor(() => expect(operational.get).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(status('Wasserfüllung')).toBe('Bereit'));
        expect(screen.getByDisplayValue('411')).toBeEnabled();
    });

    it('reloads exactly once on reconnect and adopts new values', async () => {
        const view = render(page({socketConnected: false}));
        open('Wasserfüllung');
        await screen.findByDisplayValue('411');
        operational.get.mockResolvedValue({...baseSettings(), waterFilling: {pulsesPerLiter: 500, sensorStartDelaySeconds: 0.7}} as any);
        view.rerender(page({socketConnected: true}));
        expect(await screen.findByDisplayValue('500')).toBeInTheDocument();
        view.rerender(page({socketConnected: true, debug: true}));
        await act(async () => undefined);
        expect(operational.get).toHaveBeenCalledTimes(2);
        expect(agitator.get).toHaveBeenCalledTimes(2);
    });

    it('does not overwrite unsaved input on reconnect', async () => {
        const view = render(page({socketConnected: false}));
        open('Wasserfüllung');
        fireEvent.change(await screen.findByLabelText('Impulse pro Liter'), {target: {value: '777'}});
        operational.get.mockResolvedValue({
            ...baseSettings(),
            waterFilling: {pulsesPerLiter: 500, sensorStartDelaySeconds: 0.7},
            audio: {enabled: true, confirmationRepeatSeconds: 30, alarmRepeatSeconds: 4},
        } as any);
        view.rerender(page({socketConnected: true}));
        open('Audio');
        expect(await screen.findByDisplayValue('30')).toBeInTheDocument();
        expect(screen.getByDisplayValue('777')).toBeInTheDocument();
        expect(screen.queryByDisplayValue('500')).not.toBeInTheDocument();
    });

    it('retains a draft while a reconnect response lacks its section', async () => {
        const view = render(page({socketConnected: true}));
        open('Wasserfüllung');
        fireEvent.change(await screen.findByLabelText('Impulse pro Liter'), {target: {value: '777'}});
        const {waterFilling, ...incomplete} = baseSettings();
        operational.get.mockResolvedValueOnce(incomplete as any);
        view.rerender(page({socketConnected: false}));
        await waitFor(() => expect(status('Wasserfüllung')).toBe('Fehler'));
        expect(numberInputs('Wasserfüllung')).toHaveLength(0);
        expect(link('Wasserfüllung')).toHaveAccessibleName(/Ungespeicherte Änderungen/);

        operational.get.mockResolvedValueOnce({...baseSettings(),
            waterFilling: {...waterFilling, pulsesPerLiter: 500, sensorStartDelaySeconds: 1.25}});
        view.rerender(page({socketConnected: true}));
        await waitFor(() => expect(screen.getByLabelText('Impulse pro Liter')).toHaveValue(777));
        expect(screen.getByLabelText('Startverzögerung Impulszählung')).toHaveValue(1.25);
        expect(operational.updateSection).not.toHaveBeenCalled();
    });

    it('does not overwrite unsaved agitator input on reconnect', async () => {
        const view = render(page({socketConnected: false}));
        open('Rührwerk');
        fireEvent.change(await screen.findByLabelText('Geschwindigkeit'), {target: {value: '44'}});
        agitator.get.mockResolvedValue({speed: 80, intervalOnMinutes: 2.5, intervalOffMinutes: 7});
        view.rerender(page({socketConnected: true}));
        expect(await screen.findByText(/extern geändert/)).toBeInTheDocument();
        expect(screen.getByDisplayValue('44')).toBeInTheDocument();
    });

    it('avoids parallel requests and queues a single follow-up', async () => {
        const first = deferred<any>();
        operational.get.mockReturnValueOnce(first.promise);
        const view = render(page({socketConnected: false}));
        view.rerender(page({socketConnected: true}));
        view.rerender(page({socketConnected: false}));
        expect(operational.get).toHaveBeenCalledTimes(1);
        await act(async () => first.resolve(baseSettings()));
        await waitFor(() => expect(operational.get).toHaveBeenCalledTimes(2));
        await act(async () => undefined);
        expect(operational.get).toHaveBeenCalledTimes(2);
    });

    it('discards a load response that predates a completed save', async () => {
        let instance: SettingsPage | null = null;
        render(<SettingsPage ref={ref => { instance = ref; }} debug={false} setDebug={jest.fn()} socketConnected/>);
        open('Wasserfüllung');
        await screen.findByDisplayValue('411');
        const old = deferred<any>();
        operational.get.mockReturnValueOnce(old.promise);
        operational.get.mockResolvedValue({...baseSettings(), waterFilling: {pulsesPerLiter: 480, sensorStartDelaySeconds: 0.7}} as any);
        void instance!.loadOperationalSettingsSnapshot();
        fireEvent.change(screen.getByLabelText('Impulse pro Liter'), {target: {value: '480'}});
        open('Wasserfüllung');
        fireEvent.click(within(section('Wasserfüllung')).getByRole('button', {name: 'Speichern', hidden: true}));
        await waitFor(() => expect(operational.updateSection).toHaveBeenCalled());
        await act(async () => old.resolve(baseSettings()));
        await waitFor(() => expect(operational.get).toHaveBeenCalledTimes(3));
        expect(screen.getByDisplayValue('480')).toBeInTheDocument();
        expect(screen.queryByDisplayValue('411')).not.toBeInTheDocument();
    });
});

describe('missing or older controller sections', () => {
    it('marks a missing temperatureControl section unsupported while other sections stay editable', async () => {
        const {temperatureControl, ...withoutThermal} = baseSettings();
        operational.get.mockResolvedValue(withoutThermal as any);
        render(page({socketConnected: true}));
        open('Wasserfüllung');
        await screen.findByDisplayValue('411');
        ['Temperaturregelung', 'Temperaturkalibrierung'].forEach(title => {
            expect(status(title)).toBe('Nicht unterstützt');
            open(title);
            expect(numberInputs(title)).toHaveLength(0);
        });
        expect(screen.getByDisplayValue('411')).toBeEnabled();
        expect(status('Sicherheit')).toBe('Bereit');
    });

    it('marks adaptive control unsupported on an older controller without hiding temperature control', async () => {
        operational.get.mockResolvedValue({...baseSettings(), temperatureControl: thermalSettings} as any);
        render(page({socketConnected: true}));
        open('Wasserfüllung');
        await screen.findByDisplayValue('411');
        expect(status('Temperaturregelung')).toBe('Bereit');
        open('Temperaturregelung');
        expect(await within(section('Temperaturregelung')).findByRole('heading', {name: 'Adaptive Regelung'})).toBeInTheDocument();
        expect(section('Temperaturregelung')).toHaveTextContent('ältere Version');
        expect(numberInputs('Temperaturregelung')).not.toHaveLength(0);
    });

    it('reports an HTTP error response as an error, not as unreachable', async () => {
        operational.get.mockRejectedValue({response: {status: 500}});
        render(page({socketConnected: true}));
        await waitFor(() => expect(status('Wasserfüllung')).toBe('Fehler'));
        expect(status('Rührwerk')).toBe('Bereit');
        open('Rührwerk');
        expect(screen.getByDisplayValue('32')).toBeEnabled();
    });

    it('does not treat a 404 as missing controller support', async () => {
        operational.get.mockRejectedValue({response: {status: 404}});
        render(page({socketConnected: true}));
        await waitFor(() => expect(status('Wasserfüllung')).toBe('Fehler'));
    });

    it.each([502, 503, 504])('treats HTTP %i from the reverse proxy as controller unreachable', async code => {
        operational.get.mockRejectedValue({response: {status: code}});
        render(page({socketConnected: true}));
        await waitFor(() => expect(status('Wasserfüllung')).toBe('Nicht erreichbar'));
        open('Wasserfüllung');
        expect(numberInputs('Wasserfüllung')).toHaveLength(0);
    });

    it('does not accept a malformed section as controller values', async () => {
        operational.get.mockResolvedValue({...baseSettings(), audio: {enabled: true}} as any);
        render(page({socketConnected: true}));
        open('Wasserfüllung');
        await screen.findByDisplayValue('411');
        expect(status('Audio')).toBe('Fehler');
        open('Audio');
        expect(section('Audio')).toHaveTextContent('unvollständig oder ungültig');
        expect(status('Wasserfüllung')).toBe('Bereit');
    });

    it('reports a malformed temperatureControl section as error, not unsupported', async () => {
        operational.get.mockResolvedValue({...baseSettings(), temperatureControl: {hysteresisWidth: 'x'}} as any);
        render(page({socketConnected: true}));
        open('Wasserfüllung');
        await screen.findByDisplayValue('411');
        expect(status('Temperaturregelung')).toBe('Fehler');
    });
});

describe('shared temperature control save', () => {
    it('saves static and adaptive changes together in one temperatureControl request only', async () => {
        render(page({socketConnected: true}));
        open('Wasserfüllung');
        await screen.findByDisplayValue('411');
        open('Temperaturregelung');
        const box = within(section('Temperaturregelung'));
        await box.findByLabelText('Hysteresebreite');
        fireEvent.change(box.getByLabelText('Hysteresebreite'), {target: {value: '1.1'}});
        fireEvent.click(box.getByLabelText(/Shadow-Berechnung/));
        fireEvent.change(box.getByLabelText('Maximaler adaptiver Vorlauf'), {target: {value: '2'}});
        expect(box.getAllByRole('button', {name: /speichern/i})).toHaveLength(1);
        fireEvent.click(box.getByRole('button', {name: 'Temperaturregelung speichern'}));
        await waitFor(() => expect(operational.updateSection).toHaveBeenCalledTimes(1));
        expect(operational.updateSection).toHaveBeenCalledWith('temperatureControl', expect.objectContaining({
            hysteresisWidth: 1.1, shadowEnabled: true, maximumAdaptiveLead: 2,
        }));
    });

    it('does not send other sections\' unsaved edits', async () => {
        render(page({socketConnected: true}));
        open('Wasserfüllung');
        await screen.findByDisplayValue('411');
        fireEvent.change(screen.getByDisplayValue('411'), {target: {value: '500'}});
        open('Temperaturregelung');
        const box = within(section('Temperaturregelung'));
        await box.findByLabelText('Hysteresebreite');
        fireEvent.change(box.getByLabelText('Hysteresebreite'), {target: {value: '1.1'}});
        fireEvent.click(box.getByRole('button', {name: 'Temperaturregelung speichern'}));
        await waitFor(() => expect(operational.updateSection).toHaveBeenCalledTimes(1));
        expect(operational.updateSection.mock.calls[0][0]).toBe('temperatureControl');
    });
});

describe('sensor snapshot timeout', () => {
    afterEach(() => jest.useRealTimers());

    it('leaves loading after the timeout without claiming missing support, and accepts a late snapshot', async () => {
        jest.useFakeTimers();
        const {rerender} = render(page({socketConnected: true}));
        await act(async () => { await Promise.resolve(); });
        expect(status('Temperatursensoren')).toBe('Wird geladen');
        await act(async () => { jest.advanceTimersByTime(SENSOR_SNAPSHOT_TIMEOUT_MS + 100); });
        expect(status('Temperatursensoren')).toBe('Nicht erreichbar');
        expect(status('Temperatursensoren')).not.toBe('Nicht unterstützt');
        rerender(page({socketConnected: true, temperatureSensors: sensors, temperatureSensorsFresh: true}));
        expect(status('Temperatursensoren')).toBe('Bereit');
    });

    it('restarts the check after a reconnect', async () => {
        jest.useFakeTimers();
        const {rerender} = render(page({socketConnected: true}));
        await act(async () => { jest.advanceTimersByTime(SENSOR_SNAPSHOT_TIMEOUT_MS + 100); });
        expect(status('Temperatursensoren')).toBe('Nicht erreichbar');
        rerender(page({socketConnected: false}));
        rerender(page({socketConnected: true}));
        expect(status('Temperatursensoren')).toBe('Wird geladen');
        await act(async () => { jest.advanceTimersByTime(SENSOR_SNAPSHOT_TIMEOUT_MS + 100); });
        expect(status('Temperatursensoren')).toBe('Nicht erreichbar');
    });
});

describe('debug sound tests', () => {
    const soundButtons = () => screen.queryAllByRole('button', {name: /testen$/, hidden: true});

    it('are disabled when the controller is unreachable', async () => {
        operational.get.mockRejectedValue(unreachable());
        render(page({debug: true, socketConnected: false}));
        await waitFor(() => expect(status('Audio')).toBe('Nicht erreichbar'));
        open('Audio');
        expect(soundButtons().length).toBeGreaterThan(0);
        soundButtons().forEach(button => expect(button).toBeDisabled());
    });

    it('stay usable with reachable HTTP API and disconnected WebSocket', async () => {
        render(page({debug: true, socketConnected: false}));
        open('Wasserfüllung');
        await screen.findByDisplayValue('411');
        open('Audio');
        expect(soundButtons().length).toBeGreaterThan(0);
        soundButtons().forEach(button => expect(button).toBeEnabled());
    });
});

describe('layout', () => {
    it('renders all sections on a narrow viewport as well', async () => {
        Object.defineProperty(window, 'innerWidth', {configurable: true, value: 375});
        operational.get.mockRejectedValue(unreachable());
        render(page({socketConnected: false}));
        await waitFor(() => expect(status('Wasserfüllung')).toBe('Nicht erreichbar'));
        TITLES.forEach(title => expect(link(title)).toBeInTheDocument());
    });
});
