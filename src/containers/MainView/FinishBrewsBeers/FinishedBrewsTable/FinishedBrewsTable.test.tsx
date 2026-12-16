import {fireEvent, render, screen, within} from '@testing-library/react';
import {useState} from 'react';
import {Provider, useSelector} from 'react-redux';
import {createStore} from 'redux';
import type {FinishedBrewsReport} from '../../../../model/PdfReport';
import {RootState, rootReducer} from '../../../../reducers/rootReducer';
import {Views} from '../../../../enums/eViews';
import ConnectedFinishedBrewsTable from './FinishedBrewsTable.connect';
import FermentationMeasurementsPage from '../FermentationMeasurements/FermentationMeasurementsPage/FermentationMeasurementsPage';
import * as fs from 'fs';
import * as path from 'path';
import {FinishedBrewsTable as TableView} from './FinishedBrewsTable';
import {eBrewState} from '../../../../enums/eBrewState';

const brew: any = {id: 'brew/id 1', name: 'Test IPA', startDate: '2026-09-01', liters: 20, originalwort: 13, residual_extract: 4, note: '', active: true, state: eBrewState.FERMENTATION};
const props: any = {brews: [brew], beers: [], onSave: jest.fn(), onCreate: jest.fn(), exportPdf: jest.fn(), getFinishedBrews: jest.fn(), onDelete: jest.fn(), savingFinishedBrewIds: [], finishedBrewUpdateErrors: {}, isAddingFinishedBrew: false, deletingFinishedBrewIds: [], openMeasurements: jest.fn()};

jest.mock('../../../../components/ManualMeasurementDialog/ManualMeasurementDialog', () => ({
  ...jest.requireActual('../../../../components/ManualMeasurementDialog/ManualMeasurementDialog'),
  __esModule: true,
  default: ({beerId}: {beerId: string}) => <section role="dialog" aria-label="Messung erfassen">{beerId}</section>,
}));

const FinishedBrewsTable = (tableProps: typeof props) => {
  const [filters, setFilters] = useState<FinishedBrewsReport>({active: 'all'});
  return <TableView {...tableProps} filters={filters} setFilters={setFilters} />;
};

describe('FinishedBrewsTable navigation and row actions', () => {
  it('opens the clicked brew from its row and removes the eye action', () => {
    const openMeasurements = jest.fn();
    const other = {...brew, id: 'another-brew', name: 'Anderer Sud'};
    render(<FinishedBrewsTable {...props} brews={[brew, other]} openMeasurements={openMeasurements} />);
    const row = screen.getByRole('row', {name: 'Sud-Dashboard für Test IPA öffnen'});
    fireEvent.click(within(row).getByText('20 l'));
    expect(openMeasurements).toHaveBeenCalledWith('brew/id 1');
    fireEvent.click(screen.getByRole('row', {name: 'Sud-Dashboard für Anderer Sud öffnen'}));
    expect(openMeasurements).toHaveBeenLastCalledWith('another-brew');
    expect(within(row).queryByRole('button', {name: /Details für/})).not.toBeInTheDocument();
    expect(row.querySelector('[data-testid="VisibilityIcon"]')).not.toBeInTheDocument();
  });

  it.each(['Enter', ' '])('opens the focused row with %j', key => {
    const openMeasurements = jest.fn();
    render(<FinishedBrewsTable {...props} openMeasurements={openMeasurements} />);
    const row = screen.getByRole('row', {name: 'Sud-Dashboard für Test IPA öffnen'});
    expect(row).toHaveAttribute('tabindex', '0');
    row.focus();
    expect(row).toHaveFocus();
    fireEvent.keyDown(row, {key});
    fireEvent.keyDown(row, {key, repeat: true});
    expect(openMeasurements).toHaveBeenCalledTimes(1);
    expect(openMeasurements).toHaveBeenCalledWith(brew.id);
  });

  it.each([
    ['Löschen', 'Sud löschen'],
    ['Messung für Test IPA erfassen', 'Messung erfassen'],
  ])('runs %s independently of row navigation', (buttonName, dialogName) => {
    const openMeasurements = jest.fn();
    const onDelete = jest.fn();
    render(<FinishedBrewsTable {...props} openMeasurements={openMeasurements} onDelete={onDelete} />);
    const button = screen.getByRole('button', {name: buttonName});
    button.focus();
    fireEvent.keyDown(button, {key: 'Enter'});
    fireEvent.keyDown(button, {key: ' '});
    expect(openMeasurements).not.toHaveBeenCalled();
    fireEvent.click(button);
    const dialog = within(screen.getByRole('dialog', {name: dialogName}));
    if (buttonName === 'Löschen') {
      fireEvent.click(dialog.getByRole('button', {name: 'Ok'}));
      expect(onDelete).toHaveBeenCalledWith(brew.id);
    } else {
      expect(dialog.getByText(brew.id)).toBeInTheDocument();
    }
    expect(openMeasurements).not.toHaveBeenCalled();
  });

  it('renders the requested read-only overview with a compact active marker', () => {
    const {container} = render(<FinishedBrewsTable {...props} />);

    expect(screen.getAllByRole('columnheader').map(header => header.textContent)).toEqual([
      'Name', 'Zeitraum', 'Volumen', 'Stammwürze', 'Alkohol', 'Status', 'Beschreibung', 'Aktionen'
    ]);
    expect(screen.getByRole('row', {name: /Test IPA/})).toHaveTextContent(/01\.09\.2026\s*–\s*–/);
    expect(screen.getByText('20 l')).toBeInTheDocument();
    expect(screen.getByText('13 °P')).toBeInTheDocument();
    expect(screen.getByText('≈ 4,5 % vol')).toBeInTheDocument();
    expect(screen.getByText('Gärung')).toHaveClass('brew-status-badge', 'is-active');
    expect(screen.getByLabelText('Aktives Bier')).toHaveClass('active-brew-dot');
    expect(container.querySelector('.active-row')).toHaveClass('active-row');
    const tableCss = fs.readFileSync(path.join(__dirname, './FinishedBrewsTable.css'), 'utf8');
    expect(tableCss).toMatch(/\.FinishedBrewsTable \.active-row\s*\{[^}]*background:\s*var\(--bg-panel\);/s);
    expect(screen.getByRole('table').querySelector('input')).toBeNull();
  });

  it('uses placeholders and a neutral badge for completed beers', () => {
    const completed = {...brew, active: false, state: eBrewState.FINISHED, liters: undefined, originalwort: undefined, residual_extract: null, note: '', endDate: undefined};
    render(<FinishedBrewsTable {...props} brews={[completed]} />);

    expect(screen.getAllByText('–').length).toBeGreaterThan(0);
    expect(screen.getByText('Fertig')).toHaveClass('brew-status-badge');
    expect(screen.getByText('Fertig')).not.toHaveClass('is-active');
    expect(screen.queryByLabelText('Aktives Bier')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', {name: 'Messung für Test IPA erfassen'})).not.toBeInTheDocument();
  });

  it.each([[eBrewState.DIACETYL_REST, 'Diacetylrast'], [eBrewState.COLD_CRASH, 'Cold Crash']])('shows %s as an active brew with measurement action', (state, label) => {
    render(<FinishedBrewsTable {...props} brews={[{...brew, state}]} />);
    expect(screen.getByText(label)).toHaveClass('is-active');
    expect(screen.getByRole('button', {name: 'Messung für Test IPA erfassen'})).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Nur aktive anzeigen'));
    expect(screen.getByText(label)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Nur aktive anzeigen'));
    fireEvent.click(screen.getByLabelText('Aktive ausfiltern'));
    expect(screen.queryByText(label)).not.toBeInTheDocument();
  });
});

it('preserves the overview filters across a dashboard round trip', () => {
  const initial = rootReducer(undefined, {type: '@@test/init'});
  const store = createStore(rootReducer, {
    ...initial,
    applicationReducer: {...initial.applicationReducer, view: Views.FINISHED_BREWS},
    beerDataReducer: {...initial.beerDataReducer, finishedBrews: [brew, {...brew, id: 'historic', name: 'Historischer Sud', startDate: '2025-01-02', active: false}]},
  });
  const Navigation = () => {
    const view = useSelector((state: RootState) => state.applicationReducer.view);
    return view === Views.MEASUREMENT_DATA ? <FermentationMeasurementsPage /> : <ConnectedFinishedBrewsTable />;
  };
  const pathBefore = window.location.pathname;
  window.history.replaceState(null, '', '/finished-brews');
  try {
    render(<Provider store={store}><Navigation /></Provider>);
    fireEvent.change(screen.getByLabelText('Jahr filtern:'), {target: {value: '2026'}});
    fireEvent.click(screen.getByLabelText('Nur aktive anzeigen'));
    fireEvent.click(screen.getByRole('row', {name: 'Sud-Dashboard für Test IPA öffnen'}));
    expect(window.location.pathname).toBe('/finished-brews/brew%2Fid%201/measurements');
    expect(screen.getByRole('heading', {name: 'Messdaten · Test IPA'})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Zur Übersicht'}));
    expect(window.location.pathname).toBe('/finished-brews');
    expect(screen.getByRole('heading', {name: 'Biere / Sudhistorie'})).toBeInTheDocument();
    expect(screen.getByLabelText('Jahr filtern:')).toHaveValue('2026');
    expect(screen.getByLabelText('Nur aktive anzeigen')).toBeChecked();
    expect(screen.queryByText('Historischer Sud')).not.toBeInTheDocument();
  } finally {
    window.history.replaceState(null, '', pathBefore);
  }
});

it('sends the visible report filters, blocks duplicate clicks and supports a retry after failure', () => {
  const exportPdf = jest.fn();
  const {rerender} = render(<FinishedBrewsTable {...props} exportPdf={exportPdf} />);
  fireEvent.change(screen.getByLabelText('Jahr filtern:'), {target: {value: '2026'}});
  fireEvent.click(screen.getByLabelText('Nur aktive anzeigen'));
  fireEvent.click(screen.getByRole('button', {name: 'PDF exportieren'}));
  expect(exportPdf).toHaveBeenLastCalledWith({year: '2026', active: 'active'});

  rerender(<FinishedBrewsTable {...props} exportPdf={exportPdf} finishedBrewsPdf={{pending: true}} />);
  const pending = screen.getByRole('button', {name: 'PDF wird erstellt …'});
  expect(pending).toBeDisabled();
  fireEvent.click(pending);
  expect(exportPdf).toHaveBeenCalledTimes(1);

  rerender(<FinishedBrewsTable {...props} exportPdf={exportPdf}
                            finishedBrewsPdf={{pending: false, error: 'Das PDF konnte nicht erstellt werden.'}} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Das PDF konnte nicht erstellt werden.');
  fireEvent.click(screen.getByRole('button', {name: 'PDF exportieren'}));
  expect(exportPdf).toHaveBeenCalledTimes(2);
});
