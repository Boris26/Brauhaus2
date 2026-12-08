import {fireEvent, render, screen, within} from '@testing-library/react';
import {FinishedBrewDetailsView} from './FinishedBrewDetails';
import {eBrewState} from '../../../../enums/eBrewState';

const brew: any = {
  id: 'brew-1',
  name: 'West Coast IPA',
  startDate: '2026-09-01',
  fermentationStartedAt: '2026-09-01T12:00:00+02:00',
  liters: 20,
  originalwort: 13.2,
  residual_extract: null,
  note: '',
  active: true,
  state: eBrewState.FERMENTATION,
};

const base: any = {
  brew,
  details: {measurements: [], actions: [], devices: []},
  bubbleActivity: [],
  bubbleActivityRange: '24h',
  bubbleActivityLoading: false,
  loading: false,
  saving: false,
  savingLifecycle: false,
  completing: [],
  completeActionErrors: {},
  dismissCompleteError: jest.fn(),
  skipping: [],
  assigning: [],
  unassigning: [],
  updatingDeviceDisplayNames: [],
  deviceDisplayNameErrors: {},
  sensorsByDeviceUid: {},
  load: jest.fn(),
  loadBubbleActivity: jest.fn(),
  save: jest.fn(),
  transition: jest.fn(),
  complete: jest.fn(),
  skip: jest.fn(),
  assign: jest.fn(),
  unassign: jest.fn(),
  updateDeviceDisplayName: jest.fn(),
};

describe('measurement dashboard brew lifecycle controls', () => {
  it('offers the other phases and switches directly to maturation', () => {
    const transition = jest.fn();
    render(<FinishedBrewDetailsView {...base} transition={transition} />);

    const select = screen.getByRole('combobox', {name: 'Gärphase wechseln'});
    expect(within(select).queryByRole('option', {name: 'Gärung'})).not.toBeInTheDocument();
    expect(within(select).getByRole('option', {name: 'Diacetylrast'})).toBeInTheDocument();
    expect(within(select).getByRole('option', {name: 'Cold Crash'})).toBeInTheDocument();
    fireEvent.change(select, {target: {value: eBrewState.MATURATION}});

    expect(transition).toHaveBeenCalledWith(expect.objectContaining({
      id: 'brew-1',
      state: eBrewState.MATURATION,
      active: true,
    }));
    expect(within(select).getByRole('option', {name: 'Bier fertig'})).toBeInTheDocument();
  });

  it('allows direct finish from fermentation and applies the finished invariant', () => {
    const transition = jest.fn();
    render(<FinishedBrewDetailsView {...base} transition={transition} />);

    fireEvent.change(screen.getByRole('combobox', {name: 'Gärphase wechseln'}), {target: {value: eBrewState.FINISHED}});
    expect(screen.getByText(/Reifung übersprungen/)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'Bier fertig'}));

    expect(transition).toHaveBeenCalledWith(expect.objectContaining({
      id: 'brew-1',
      state: eBrewState.FINISHED,
      active: false,
      endDate: expect.any(String),
    }));
  });

  it('offers backward transitions in maturation and no lifecycle action after finish', () => {
    const {rerender} = render(<FinishedBrewDetailsView {...base} brew={{...brew, state: eBrewState.MATURATION}} />);

    const select = screen.getByRole('combobox', {name: 'Gärphase wechseln'});
    expect(within(select).queryByRole('option', {name: 'Reifung'})).not.toBeInTheDocument();
    expect(within(select).getByRole('option', {name: 'Gärung'})).toBeInTheDocument();
    expect(within(select).getByRole('option', {name: 'Bier fertig'})).toBeInTheDocument();

    rerender(<FinishedBrewDetailsView {...base} brew={{...brew, state: eBrewState.FINISHED, active: false}} />);
    expect(screen.queryByRole('combobox', {name: 'Gärphase wechseln'})).not.toBeInTheDocument();
  });

  it('locks lifecycle and measurement actions while a status change is being saved', () => {
    render(<FinishedBrewDetailsView {...base} savingLifecycle />);

    expect(screen.getByRole('combobox', {name: 'Gärphase wechseln'})).toBeDisabled();
    expect(screen.getByRole('button', {name: 'Neue Messung'})).toBeDisabled();
  });

  it.each([
    [eBrewState.FERMENTATION, eBrewState.COLD_CRASH],
    [eBrewState.COLD_CRASH, eBrewState.DIACETYL_REST],
    [eBrewState.MATURATION, eBrewState.FERMENTATION],
    [eBrewState.DIACETYL_REST, eBrewState.FERMENTATION],
  ])('switches from %s to %s', (from, to) => {
    const transition = jest.fn();
    render(<FinishedBrewDetailsView {...base} brew={{...brew, state: from}} transition={transition} />);
    fireEvent.change(screen.getByRole('combobox', {name: 'Gärphase wechseln'}), {target: {value: to}});
    expect(transition).toHaveBeenCalledWith(expect.objectContaining({state: to}));
  });
});
