import {render, screen} from '@testing-library/react';
import {Provider} from 'react-redux';
import {createStore} from 'redux';
import App from './App';
import {Views} from '../enums/eViews';
import {AlarmType} from '../model/brewingStatus.types';

jest.mock('./MainView/Header/Header.connect', () => () => <nav>Hauptnavigation</nav>);
jest.mock('../components/BrewRecoveryDialog/BrewRecoveryDialog', () => () => null);
jest.mock('../repositorys/HeaterSafetyRepository', () => ({HeaterSafetyRepository: {reset: jest.fn()}}));
jest.mock('./Version/VersionPage', () => () => {
    throw new Error('Simulierter Renderfehler');
});

it('keeps the active heater safety dialog mounted when a desktop view fails', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const store = createStore(() => ({
        applicationReducer: {view: Views.VERSION},
        productionReducer: {
            socketConnection: {connected: true},
            realtimeState: {
                alarmsReceived: true,
                alarms: [{type: AlarmType.HEATER_STUCK_ON, active: true}],
            },
        },
    }));
    try {
        render(<Provider store={store}><App /></Provider>);
        expect(await screen.findByText('Ansicht konnte nicht dargestellt werden.')).toBeVisible();
        expect(screen.getByRole('dialog', {name: 'Heizungs-Sicherheitsalarm'})).toBeVisible();
        expect(screen.getByRole('button', {name: 'Sicherheitsalarm zurücksetzen'})).toBeEnabled();
    } finally {
        log.mockRestore();
    }
});
