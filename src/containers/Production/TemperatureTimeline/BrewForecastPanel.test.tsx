import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {Beer} from '../../../model/Beer';
import {ThermalRepository} from '../../../repositorys/ThermalRepository';
import {BrewForecastPreview, LiveForecastReadout, PhaseForecastComparison} from './BrewForecastPanel';

jest.mock('../../../repositorys/ThermalRepository', () => ({ThermalRepository: {forecast: jest.fn()}}));

const beer = {id: 'example', mashVolume: 20, cookingTime: 60, cookingTemperatur: 99,
    fermentation: [{type: 'Einmaischen', temperature: 60}, {type: 'Abmaischen', temperature: 78}],
    malts: [{quantity: 4500}]} as Beer;

it('uses the controller estimate and keeps the overall duration open for manual phases', async () => {
    const forecast = ThermalRepository.forecast as jest.MockedFunction<typeof ThermalRepository.forecast>;
    forecast.mockResolvedValue({modelVersion: 1, calculatedAt: '2026-12-03T10:00:00Z', knownSeconds: 3900,
        totalSeconds: null, unknownPhases: ['Einmaischen'], phases: [
            {name: 'Einmaischwasser aufheizen', kind: 'HEATING', seconds: 300, lowerSeconds: 240, upperSeconds: 360, source: 'CALIBRATION'},
            {name: 'Einmaischen', kind: 'MANUAL', seconds: null, reason: 'MANUAL_PHASE'},
        ]});
    render(<BrewForecastPreview beer={beer} currentTemperature={22} actualWater={19.8}/>);
    fireEvent.click(screen.getByText('Aufheiz- und Brauzeitprognose'));
    fireEvent.click(screen.getByRole('button', {name: 'Zeitprognose berechnen'}));
    expect(await screen.findByText(/Gesamtdauer offen/)).toBeInTheDocument();
    expect(forecast).toHaveBeenCalledWith(expect.objectContaining({waterLiters: 19.8, maltKg: 4.5, startTemperature: 22}));
    expect(screen.getByText(/5 min.*4–6 min.*Wasserkalibrierung/)).toBeInTheDocument();
});

it('changes the readout for live, paused and stale forecasts and compares measured time', () => {
    const forecast = {modelVersion: 1, phaseSequence: 4, calculatedAt: '2026-12-03T10:00:00Z', remainingSeconds: 120,
        source: 'LIVE', originalEndSeconds: 900, currentEndSeconds: 960, deviationSeconds: 60};
    const view = render(<LiveForecastReadout forecast={forecast}/>);
    expect(screen.getByText(/Bis zur Zieltemperatur ca. 2 min/)).toBeInTheDocument();
    expect(screen.getByText(/Ursprünglich 15 min nach Start.*Aktuell 16 min nach Start/)).toBeInTheDocument();
    view.rerender(<LiveForecastReadout forecast={{...forecast, remainingSeconds: null, reason: 'PAUSED'}}/>);
    expect(screen.getByRole('status')).toHaveTextContent('Brauvorgang pausiert');
    view.rerender(<LiveForecastReadout forecast={forecast} stale/>);
    expect(screen.getByRole('status')).toHaveTextContent('veraltet');
    view.rerender(<PhaseForecastComparison phases={[{phaseSequence: 4, stepName: 'Maltoserast',
        original: {seconds: 240}, actualSeconds: 300, errorSeconds: 60}]}/>);
    expect(screen.getByText(/Maltoserast.*Prognose ca. 4 min.*Ist ca. 5 min/)).toBeInTheDocument();
});
