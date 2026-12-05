import React from 'react';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {OperationalSettingsRepository} from '../../../repositorys/OperationalSettingsRepository';
import {SettingsPage} from './SettingsPage';

jest.mock('axios', () => jest.requireActual('axios/dist/node/axios.cjs'));
jest.mock('recharts', () => ({...jest.requireActual('recharts'), ResponsiveContainer: () => null}));
jest.mock('../../../repositorys/AgitatorSettingsRepository', () => ({
    AgitatorSettingsRepository: {get: jest.fn().mockResolvedValue({speed: 32, intervalOnMinutes: 2.5, intervalOffMinutes: 7})},
}));
jest.mock('../../../repositorys/OperationalSettingsRepository');
jest.mock('../../../repositorys/FermentationNotificationSettingsRepository', () => ({
    FermentationNotificationSettingsRepository: {getSettings: jest.fn().mockResolvedValue({
        fermentationActionWarningSeconds: 10800, fermentationActionReminderIntervalSeconds: 7200,
    })},
}));

it('updates the thermal preview from the loaded settings and persists only on save', async () => {
    const repository = OperationalSettingsRepository as jest.Mocked<typeof OperationalSettingsRepository>;
    const saved = {
        hysteresisWidth: 0.8, waterHeatingLead: 1.5, waterHoldingLead: 0.3,
        mashHeatingLead: 0.4, mashHoldingLead: 0.2, minimumOnSeconds: 0, minimumOffSeconds: 2,
    };
    repository.get.mockResolvedValueOnce({
        waterFilling: {pulsesPerLiter: 411, sensorStartDelaySeconds: 0.7},
        audio: {enabled: true, confirmationRepeatSeconds: 12, alarmRepeatSeconds: 4},
        processSafety: {heatingTimeoutMinutes: 55, confirmationTimeoutMinutes: 0},
        heaterSafety: {offGracePeriodSeconds: 121, maxOffTemperatureRise: 2.2, riseObservationWindowSeconds: 31},
        temperatureControl: saved,
        temperatureControlDefaults: {...saved, hysteresisWidth: 1},
    });
    render(<SettingsPage debug={false} setDebug={jest.fn()}/>);
    fireEvent.click(screen.getByRole('link', {name: /Temperaturregelung/}));
    const hysteresis = await screen.findByLabelText('Hysteresebreite');
    expect(hysteresis).toHaveValue(0.8);
    expect(screen.getByText('64.00 °C')).toBeInTheDocument();
    expect(screen.getByText('64.80 °C')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Regelungskontext'), {target: {value: 'waterHeatingLead'}});
    fireEvent.click(screen.getByRole('button', {name: 'Standardwerte laden'}));
    expect(screen.getByText('62.50 °C')).toBeInTheDocument();
    expect(screen.getByText('63.50 °C')).toBeInTheDocument();
    fireEvent.change(hysteresis, {target: {value: '0.6'}});
    expect(screen.getByText('62.90 °C')).toBeInTheDocument();
    expect(screen.getByText('63.50 °C')).toBeInTheDocument();
    expect(repository.updateSection).not.toHaveBeenCalled();

    const save = screen.getByRole('button', {name: 'Temperaturregelung speichern'});
    repository.updateSection.mockRejectedValueOnce({response: {data: {error: 'Ungültige Hysterese'}}});
    fireEvent.click(save);
    expect(await screen.findByText('Ungültige Hysterese')).toBeInTheDocument();
    expect(hysteresis).toHaveValue(0.6);
    repository.updateSection.mockResolvedValueOnce({...saved, hysteresisWidth: 0.7});
    fireEvent.click(save);
    await waitFor(() => expect(hysteresis).toHaveValue(0.7));
    expect(repository.updateSection).toHaveBeenLastCalledWith('temperatureControl', {...saved, hysteresisWidth: 0.6});
});
