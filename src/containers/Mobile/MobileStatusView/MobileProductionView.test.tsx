import React from 'react';
import {fireEvent, render, screen, within} from '@testing-library/react';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';
import {MobileProductionView} from './MobileProductionView';
import {BrewingStatus, ProcessMode, ProcessPhase, ProcessState, WaitingFor} from '../../../model/brewingStatus.types';
import {rootReducer} from '../../../reducers/rootReducer';
import * as pushService from '../../../utils/pushService';
import {ConfirmStates} from '../../../enums/eConfirmStates';

jest.mock('../MobileBrewingCalculationsView/MobileBrewingCalculationsView', () => () => <div>Berechnungen Mock</div>);

const makeStatus = (): BrewingStatus => ({
    elapsedTime: 23,
    process: {state: ProcessState.ACTIVE},
    currentStep: {
        index: 1,
        count: 4,
        phase: ProcessPhase.MASHING_IN,
        mode: ProcessMode.HEATING,
        name: 'Einmaischen',
        duration: 120,
        elapsedTime: 23,
        remainingTime: 97,
    },
    temperature: {current: 24, target: 65},
    waiting: {waitingFor: WaitingFor.NONE, canConfirm: false},
    error: {code: null, details: null},
});

const renderMobileView = (overrides: Partial<React.ComponentProps<typeof MobileProductionView>> = {}) => {
    const store = configureStore({reducer: rootReducer});
    const props = {
        temperature: 24,
        brewingStatus: makeStatus(),
        isConfirmPending: false,
        isBrewingStatusStale: false,
        confirm: jest.fn(),
        ...overrides,
    };
    return {props, ...render(
        <Provider store={store}>
            <MobileProductionView {...props} />
        </Provider>
    )};
};

describe('MobileProductionView navigation', () => {
    beforeEach(() => {
        const desktop = {matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn()};
        const mobile = {...desktop, matches: true};
        Object.defineProperty(window, 'matchMedia', {configurable: true, value: (query: string) => query.includes('max-width: 767px') ? mobile : desktop});
        window.history.replaceState(null, '', '/');
        jest.spyOn(pushService, 'isPushSupported').mockReturnValue(false);
        jest.spyOn(pushService, 'getPermissionState').mockReturnValue('default');
        jest.spyOn(pushService.PushService, 'getSubscription').mockResolvedValue(null);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('shows settings as a mobile tab and opens the existing SettingsPage without requesting push permission', async () => {
        renderMobileView();

        expect(screen.getByRole('button', {name: 'Einstellungen'})).toBeInTheDocument();
        expect(screen.getByTestId('mobile-scroll-content')).toHaveClass('mobile-content');

        fireEvent.click(screen.getByRole('button', {name: 'Einstellungen'}));

        expect(await screen.findByRole('heading', {name: 'Oberfläche'}, {timeout: 5000})).toBeInTheDocument();
        const menu = screen.getByRole('button', {name: 'Einstellungsnavigation ausklappen'});
        fireEvent.click(menu);
        const notifications = screen.getByRole('link', {name: /^Benachrichtigungen/});
        expect(screen.getByRole('link', {name: 'Oberfläche'})).toHaveFocus();
        fireEvent.keyDown(notifications, {key: 'Escape'});
        expect(menu).toHaveFocus();
        fireEvent.click(menu);
        fireEvent.click(screen.getByRole('link', {name: /^Benachrichtigungen/}));
        expect(screen.getByRole('heading', {name: 'Benachrichtigungen', exact: true})).toHaveFocus();
        expect(screen.getByRole('heading', {name: 'Push-Benachrichtigungen'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Push-Benachrichtigungen aktivieren'})).toBeDisabled();
        expect(screen.getByRole('button', {name: 'Testnachricht senden'})).toBeDisabled();
    });

    it('returns from settings to the mobile status page', () => {
        renderMobileView();

        fireEvent.click(screen.getByRole('button', {name: 'Einstellungen'}));
        fireEvent.click(screen.getByRole('button', {name: 'Status'}));

        expect(screen.queryByRole('heading', {name: 'Brauhaus Mobile'})).not.toBeInTheDocument();
    });
});

describe('MobileProductionView confirmations', () => {
    it('confirms a valid waiting state through the shared mapping and prevents repeated clicks', () => {
        const status = makeStatus();
        status.currentStep.mode = ProcessMode.WAITING;
        status.waiting = {waitingFor: WaitingFor.IODINE_TEST, canConfirm: true};
        const confirm = jest.fn();
        const {props, rerender} = renderMobileView({brewingStatus: status, confirm, socketConnected: true,
            realtimeState: {alarms: [], alarmsReceived: true,
                temperatureSensor: {current: 24, health: 'OK', sensorId: '28-1'}}});

        fireEvent.click(screen.getByRole('button', {name: 'Jodprobe abgeschlossen'}));
        expect(confirm).toHaveBeenCalledWith(ConfirmStates.IODINE);
        rerender(
            <Provider store={configureStore({reducer: rootReducer})}>
                <MobileProductionView {...props} brewingStatus={status} confirm={confirm} isConfirmPending={true} />
            </Provider>
        );
        expect(screen.getByRole('button', {name: 'Wird verarbeitet …'})).toBeDisabled();
        fireEvent.click(screen.getByRole('button', {name: 'Wird verarbeitet …'}));
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(within(screen.getByText('Temperatur:').parentElement!).getByText('24 °C')).toBeInTheDocument();
        expect(screen.getByText('Zieltemperatur:').parentElement).toHaveTextContent('65 °C');
    });

    it('allows retry with the same waiting state after pending is cleared', () => {
        const status = makeStatus();
        status.currentStep.mode = ProcessMode.WAITING;
        status.waiting = {waitingFor: WaitingFor.IODINE_TEST, canConfirm: true};
        const confirm = jest.fn();
        const {props, rerender} = renderMobileView({brewingStatus: status, confirm, isConfirmPending: true});

        expect(screen.getByRole('button', {name: 'Wird verarbeitet …'})).toBeDisabled();
        rerender(
            <Provider store={configureStore({reducer: rootReducer})}>
                <MobileProductionView {...props} brewingStatus={status} confirm={confirm} isConfirmPending={false} />
            </Provider>
        );
        fireEvent.click(screen.getByRole('button', {name: 'Jodprobe abgeschlossen'}));
        expect(confirm).toHaveBeenCalledWith(ConfirmStates.IODINE);
    });

    it('shows a confirm failure while keeping retry available', () => {
        const status = makeStatus();
        status.currentStep.mode = ProcessMode.WAITING;
        status.waiting = {waitingFor: WaitingFor.IODINE_TEST, canConfirm: true};
        renderMobileView({brewingStatus: status, isConfirmPending: false, confirmError: 'Netzwerkfehler'});

        expect(screen.getByRole('alert')).toHaveTextContent('Bestätigung fehlgeschlagen: Netzwerkfehler');
        expect(screen.getByRole('button', {name: 'Jodprobe abgeschlossen'})).toBeEnabled();
    });

    it('confirms the decoction return through DecoctionReturned', () => {
        const status = makeStatus();
        status.currentStep = {phase: ProcessPhase.DECOCTION, mode: ProcessMode.WAITING};
        status.waiting = {waitingFor: WaitingFor.DECOCTION_RETURN_CONFIRMATION, canConfirm: true};
        const confirm = jest.fn();
        renderMobileView({brewingStatus: status, confirm});

        fireEvent.click(screen.getByRole('button', {name: 'Abgeschlossen'}));
        expect(confirm).toHaveBeenCalledWith(ConfirmStates.DECOCTION_RETURNED);
    });
});

describe('MobileProductionView stale status', () => {
    it('does not present stale hardware and temperature values as current', () => {
        renderMobileView({isBrewingStatusStale: true});
        expect(screen.getByText('Status veraltet – Controller nicht erreichbar')).toBeInTheDocument();
        expect(screen.getByText('Temperatur:').parentElement).toHaveTextContent('-- °C');
        expect(screen.getByText('Heizung:').parentElement).toHaveTextContent('Unbekannt');
        expect(screen.getByText('Rührwerk:').parentElement).toHaveTextContent('Unbekannt');
        expect(screen.queryByText('24 °C')).not.toBeInTheDocument();
    });
});

describe('MobileProductionView heater status', () => {
    it('shows the connected realtime heater state', () => {
        const status = makeStatus();
        status.heating = {followsDecoction: true};

        renderMobileView({brewingStatus: status, socketConnected: true, realtimeState: {heatingRunning: false, alarms: [], alarmsReceived: true}});

        expect(screen.getByText('Aus')).toBeInTheDocument();
        expect(screen.queryByText('Heizung bereit')).not.toBeInTheDocument();
    });
});


describe('MobileProductionView polling lifecycle', () => {
    it('does not start or stop global polling as the mobile view mounts and unmounts', () => {
        const {unmount} = renderMobileView();
        unmount();
        expect((MobileProductionView.prototype as any).componentDidMount).toBeUndefined();
        expect((MobileProductionView.prototype as any).componentWillUnmount).toBeUndefined();
    });
});
