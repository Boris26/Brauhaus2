import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { DashboardPage } from './DashboardPage';
import { Beer } from '../../model/Beer';
import { FinishedBrew } from '../../model/FinishedBrew';
import { TriggerType } from '../../model/FermentationRecipeAction';
import { eBrewState } from '../../enums/eBrewState';
import { BrewingStatus, ProcessMode, ProcessPhase, ProcessState, WaitingFor } from '../../model/brewingStatus.types';

const beer: Beer = {
  id: 'beer-1',
  name: 'Boris Kellerbräu',
  type: 'Kellerbier',
  color: 'bernstein',
  alcohol: 5,
  originalwort: 12,
  bitterness: 25,
  description: '',
  rating: 5,
  mashVolume: 20,
  spargeVolume: 10,
  cookingTime: 60,
  cookingTemperatur: 99,
  fermentation: [],
  malts: [{ id: 'm1', quantity: 5000 }],
  wortBoiling: { totalTime: 60, hops: [{ id: 'h1', quantity: 50, additionTime: 60, usage: 'BOIL' as any }] },
  fermentationMaturation: { fermentationTemperature: 18, carbonation: 5, yeast: [{ id: 'y1', quantity: 1 }] },
  additionalIngredients: [],
};

const brew: FinishedBrew = {
  id: 'finished-1',
  name: 'Boris Kellerbräu',
  beer_id: 'beer-1',
  startDate: '2026-07-01',
  liters: 20,
  originalwort: 12,
  residual_extract: 3,
  note: 'läuft gut',
  active: true,
  state: eBrewState.FERMENTATION,
};

const activeStatus: BrewingStatus = {
  elapsedTime: 300,
  process: { state: ProcessState.ACTIVE },
  currentStep: { phase: ProcessPhase.RAST, mode: ProcessMode.TIMER_RUNNING, name: 'Maltoserast', duration: 600, elapsedTime: 300, remainingTime: 300 },
  temperature: { current: 64.2, target: 65 },
  waiting: { waitingFor: WaitingFor.NONE, canConfirm: false },
  error: { code: null, details: null },
};

const renderDashboard = (overrides: Partial<React.ComponentProps<typeof DashboardPage>> = {}) => render(
  <DashboardPage
    beers={[beer]}
    finishedBrews={[brew]}
    isFetching={false}
    beerToBrew={beer}
    brewingStatus={undefined}
    isBackendAvailable={true}
    getBeers={jest.fn()}
    getFinishedBrews={jest.fn()}
    {...overrides}
  />
);

describe('DashboardPage', () => {
  afterEach(() => jest.useRealTimers());
  it('does not reload fermentation histories when an active brew changes phase', () => {
    const loadFermentation = jest.fn();
    const props = {beers: [beer], finishedBrews: [brew], isFetching: false, isBackendAvailable: true, getBeers: jest.fn(), getFinishedBrews: jest.fn(), loadFermentation};
    const {rerender} = render(<DashboardPage {...props} />);
    expect(loadFermentation).toHaveBeenCalledTimes(1);
    rerender(<DashboardPage {...props} finishedBrews={[{...brew, state: eBrewState.COLD_CRASH}]} />);
    expect(loadFermentation).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Cold Crash')).toBeInTheDocument();
  });
  it('prefers canonical runtime actions over the embedded brew snapshot', () => {
    const snapshot = {actionId: 'a', sourceType: 'DRY_HOP', name: 'Alter Hopfen', status: 'PENDING' as const};
    const runtime = {...snapshot, name: 'Aktueller Hopfen', due: true};
    renderDashboard({finishedBrews: [{...brew, fermentationActions: [snapshot]}], fermentationByBrewId: {[brew.id]: {measurements: [], devices: [], actions: [runtime]}}});
    expect(screen.getByText(/Aktueller Hopfen/)).toBeInTheDocument();
    expect(screen.queryByText(/Alter Hopfen/)).not.toBeInTheDocument();
  });
  it('renders KPI cards and empty production status', () => {
    renderDashboard();

    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Rezepte')).toBeInTheDocument();
    expect(screen.getByText('Sude gesamt')).toBeInTheDocument();
    expect(screen.getByText('Keine aktive Produktion')).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });

  it('renders an active production as compact status card', () => {
    renderDashboard({ brewingStatus: activeStatus });

    expect(screen.getAllByText('Boris Kellerbräu').length).toBeGreaterThan(0);
    expect(screen.getByText(/Maltoserast/)).toBeInTheDocument();
    expect(screen.getByText('Heizung')).toBeInTheDocument();
    expect(screen.getByText('Rührwerk')).toBeInTheDocument();
    expect(screen.getByText('50 %')).toBeInTheDocument();
  });

  it('opens fermentation measurements from an active fermentation row by click or keyboard', () => {
    const openMeasurements = jest.fn();
    renderDashboard({openMeasurements});

    const row = screen.getByRole('button', {name: 'Messdaten für Boris Kellerbräu öffnen'});
    fireEvent.click(row);
    expect(openMeasurements).toHaveBeenLastCalledWith('finished-1');

    fireEvent.keyDown(row, {key: 'Enter'});
    expect(openMeasurements).toHaveBeenCalledTimes(2);
    expect(openMeasurements).toHaveBeenLastCalledWith('finished-1');
  });

  it('rounds gram amounts for pending additional ingredients without changing their unit display', () => {
    const brewWithPendingIngredient: FinishedBrew = {
      ...brew,
      fermentationActions: [{
        actionId: 'action-1',
        sourceType: 'ADDITIONAL_INGREDIENT',
        name: 'Koriander',
        amount: 100.38,
        unit: 'GRAMS',
        triggerType: TriggerType.MANUAL,
        status: 'PENDING',
      }],
    };

    renderDashboard({finishedBrews: [brewWithPendingIngredient]});

    expect(screen.getByText(/100 GRAMS Koriander/)).toBeInTheDocument();
  });

  it('projects timed-step progress locally and accepts authoritative resync', () => {
    jest.useFakeTimers();
    const {rerender} = renderDashboard({brewingStatus: activeStatus});
    expect(screen.getByText('5:00 / 10:00')).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(5000));
    expect(screen.getByText('5:05 / 10:00')).toBeInTheDocument();

    const resynced = {...activeStatus, currentStep: {...activeStatus.currentStep, elapsedTime: 290, remainingTime: 310}};
    rerender(<DashboardPage beers={[beer]} finishedBrews={[brew]} isFetching={false} beerToBrew={beer} brewingStatus={resynced} isBackendAvailable={true} getBeers={jest.fn()} getFinishedBrews={jest.fn()} />);
    expect(screen.getByText('4:50 / 10:00')).toBeInTheDocument();
  });

  it('does not advance a waiting step locally', () => {
    jest.useFakeTimers();
    const waiting = {...activeStatus, currentStep: {...activeStatus.currentStep, mode: ProcessMode.WAITING}};
    renderDashboard({brewingStatus: waiting});
    act(() => jest.advanceTimersByTime(5000));
    expect(screen.queryByText('5:05 / 10:00')).not.toBeInTheDocument();
  });

  it('keeps partial backend errors local to production card', () => {
    renderDashboard({ isBackendAvailable: false, brewingStatus: undefined });

    expect(screen.getByText('Der aktuelle Produktionsstatus konnte nicht geladen werden.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Gesamtverbrauch' })).toBeInTheDocument();
  });

  it('loads missing recipes and finished brews through existing actions', () => {
    const getBeers = jest.fn();
    const getFinishedBrews = jest.fn();
    renderDashboard({ beers: undefined, finishedBrews: undefined, getBeers, getFinishedBrews });

    expect(getBeers).toHaveBeenCalledWith(true);
    expect(getFinishedBrews).toHaveBeenCalledWith(true);
  });

  it('shows the newest valid beer, ambient and Plato readings compactly without exposing their source', () => {
    renderDashboard({fermentationByBrewId: {'finished-1': {
      measurements: [
        {id: 'm1', finishedBeerId: 'finished-1', measuredAt: '2026-09-01T10:00:00Z', beerTemperatureC: 18.2, plato: 5.1, source: 'MANUAL'},
        {id: 's1', finishedBeerId: 'finished-1', measuredAt: '2026-09-02T10:00:00Z', beerTemperatureC: 18.7, ambientTemperatureC: 16.3, source: 'SENSOR'},
        {id: 'm2', finishedBeerId: 'finished-1', measuredAt: '2026-09-03T10:00:00Z', plato: 4.4, source: 'MANUAL'},
      ],
      actions: [], devices: [],
    }}});

    expect(screen.getByText('18,7 °C')).toBeInTheDocument();
    expect(screen.getByText('16,3 °C')).toBeInTheDocument();
    expect(screen.getByText('4,4 °P')).toBeInTheDocument();
    expect(screen.queryByText(/manuell|automatisch/i)).not.toBeInTheDocument();
  });

  it('uses neutral placeholders when active-fermentation readings are unavailable', () => {
    renderDashboard();

    expect(screen.getAllByText('–')).toHaveLength(3);
  });
});
