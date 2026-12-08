import {fireEvent, render, screen} from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';
import {FinishedBrewsTable} from './FinishedBrewsTable';
import {eBrewState} from '../../../../enums/eBrewState';

const brew: any = {id: 'brew/id 1', name: 'Test IPA', startDate: '2026-09-01', liters: 20, originalwort: 13, residual_extract: 4, note: '', active: true, state: eBrewState.FERMENTATION};
const props: any = {brews: [brew], beers: [], onSave: jest.fn(), onCreate: jest.fn(), exportPdf: jest.fn(), getFinishedBrews: jest.fn(), onDelete: jest.fn(), savingFinishedBrewIds: [], finishedBrewUpdateErrors: {}, isAddingFinishedBrew: false, deletingFinishedBrewIds: [], openMeasurements: jest.fn()};

describe('FinishedBrewsTable measurement action', () => {
  it('opens measurements directly with the unchanged finished-beer id', () => {
    const openMeasurements = jest.fn();
    render(<FinishedBrewsTable {...props} openMeasurements={openMeasurements} />);
    fireEvent.click(screen.getByRole('button', {name: 'Details für Test IPA'}));
    expect(openMeasurements).toHaveBeenCalledWith('brew/id 1');
    expect(screen.queryByRole('button', {name: 'Messdaten für Test IPA'})).not.toBeInTheDocument();
    expect(screen.getByRole('button', {name: 'Messung für Test IPA erfassen'})).toBeInTheDocument();
  });

  it('renders the requested read-only overview with a compact active marker', () => {
    const {container} = render(<FinishedBrewsTable {...props} />);

    expect(screen.getAllByRole('columnheader').map(header => header.textContent)).toEqual([
      'Name', 'Zeitraum', 'Volumen', 'Stammwürze', 'Alkohol', 'Status', 'Beschreibung', 'Aktionen'
    ]);
    expect(screen.getByRole('row', {name: /Test IPA/})).toHaveTextContent(/01\.09\.2026\s*–\s*–/);
    expect(screen.getByText('20 l')).toBeInTheDocument();
    expect(screen.getByText('13 °P')).toBeInTheDocument();
    expect(screen.getByText('4.50 %')).toBeInTheDocument();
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
