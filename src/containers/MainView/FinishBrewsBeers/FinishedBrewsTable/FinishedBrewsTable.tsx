import type {FinishedBrewsReport, PdfExportState} from '../../../../model/PdfReport';
import React from 'react';
import { Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import AddIcon from '@mui/icons-material/Add';
import SaveIcon from '@mui/icons-material/Save';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined';
import HistoryIcon from '@mui/icons-material/History';
import SimpleBar from 'simplebar-react';
import './FinishedBrewsTable.css';
import {FinishedBrew, FinishedBrewCreatePayload} from "../../../../model/FinishedBrew";
import isNil from "lodash/isNil";
import { eBrewState, BrewStateGerman, brewStateLabel, isActiveFermentation } from '../../../../enums/eBrewState';
import {createFinishedBrewId} from '../../../../utils/finishedBrewCreateId';
import ModalDialog, {DialogType} from '../../../../components/ModalDialog/ModalDialog';
import ManualMeasurementDialog from '../../../../components/ManualMeasurementDialog/ManualMeasurementDialog';
import {PageLayout} from '../../../../components/PageLayout/PageLayout';
import {estimateAlcoholByVolume, finishedBrewAlcohol} from '../../../../utils/fermentationPlato';
import {localDateAndTimeToOffsetIso} from '../../../../utils/fermentationGuidance';
import {Beer} from '../../../../model/Beer';

interface FinishedBrewsTableProps {
    brews: FinishedBrew[];
    onSave: (brew: FinishedBrew) => void;
    onCreate: (brew: FinishedBrewCreatePayload) => void;
    exportPdf: (params: FinishedBrewsReport) => void;
    finishedBrewsPdf?: PdfExportState;
    getFinishedBrews: (isFetching: boolean) => void;
    beers: Beer[];
    onDelete: (id: string) => void;
    savingFinishedBrewIds: string[];
    finishedBrewUpdateErrors: Record<string, string>;
    isAddingFinishedBrew: boolean;
    addFinishedBrewError?: string;
    deletingFinishedBrewIds: string[];
    filters: FinishedBrewsReport;
    setFilters: (filters: FinishedBrewsReport) => void;
    openMeasurements: (id: string) => void;
}

type ManualBrewDraft = Omit<Partial<FinishedBrew>, 'startDate' | 'endDate'> & {
    startDate?: string;
    endDate?: string;
    primaryDuration?: string;
};

interface FinishedBrewsTableState {
    newRowActive?: boolean;
    newRowData?: ManualBrewDraft;
    newRowSubmitting: boolean;
    newRowValidation?: string;
    brewPendingDelete?: FinishedBrew;
    measurementBeerId?: string;
}

const renderAlcohol = (brew: FinishedBrew) => {
    const alcohol = brew.state === eBrewState.FINISHED
        ? finishedBrewAlcohol(brew)?.alcoholByVolume
        : estimateAlcoholByVolume(brew.originalwort, brew.residual_extract === 0 ? null : brew.residual_extract);
    return alcohol === undefined ? '–' : `≈ ${alcohol.toLocaleString('de-DE', {maximumFractionDigits: 2})} % vol`;
};

const formatDate = (value?: Date | string) => {
    if (!value) return '–';
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? '–' : value.toLocaleDateString('de-DE');
    const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (dateOnly && localDateAndTimeToOffsetIso(dateOnly[0], '00:00') && Number.isFinite(Date.parse(value))) {
        return `${dateOnly[3]}.${dateOnly[2]}.${dateOnly[1]}`;
    }
    if (dateOnly) return '–';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '–' : parsed.toLocaleDateString('de-DE');
};

const formatValue = (value: number | null | undefined, unit: string) =>
    isNil(value) || !Number.isFinite(value) ? '–' : `${value} ${unit}`;

export class FinishedBrewsTable extends React.Component<FinishedBrewsTableProps, FinishedBrewsTableState> {
    constructor(props: FinishedBrewsTableProps) {
        super(props);
        this.state = {newRowSubmitting: false};
    }

    componentDidMount() {
        const { getFinishedBrews } = this.props;
        getFinishedBrews(true);
    }

    componentDidUpdate(prevProps: FinishedBrewsTableProps) {
        if (this.state.brewPendingDelete && prevProps.brews.some(brew => brew.id === this.state.brewPendingDelete?.id) && !this.props.brews.some(brew => brew.id === this.state.brewPendingDelete?.id)) {
            this.setState({brewPendingDelete: undefined});
        }
        if (prevProps.isAddingFinishedBrew && !this.props.isAddingFinishedBrew) {
            this.setState(this.props.addFinishedBrewError
                ? {newRowSubmitting: false}
                : {newRowActive: false, newRowData: {}, newRowSubmitting: false});
        }
    }

    getYearsFromBrews = () => {
        const years = new Set<string>();
        (this.props.brews || []).forEach(brew => {
            let dateStr = '';
            if (brew.startDate instanceof Date) {
                dateStr = brew.startDate.getFullYear().toString();
            } else if (typeof brew.startDate === 'string' && brew.startDate.length >= 4) {
                dateStr = brew.startDate.slice(0, 4);
            }
            if (dateStr) years.add(dateStr);
        });
        return Array.from(years).sort((a, b) => b.localeCompare(a));
    };

    handleExportPdf = () => {
        const {exportPdf, finishedBrewsPdf} = this.props;
        if (finishedBrewsPdf?.pending) return;
        exportPdf(this.props.filters);
    };

    handleDelete = (id: string) => {
        if (this.props.deletingFinishedBrewIds.includes(id)) return;
        this.setState({brewPendingDelete: this.props.brews.find(brew => brew.id === id)});
    };

    confirmDelete = () => {
        const brew = this.state.brewPendingDelete;
        if (!brew || this.props.deletingFinishedBrewIds.includes(brew.id)) return;
        this.props.onDelete(brew.id);
    };

    private filterBrewsByYearAndActive(aBrews: FinishedBrew[] = [], filters: FinishedBrewsReport) {
        return (aBrews || []).filter(brew => {
            let year = '';
            if (brew.startDate instanceof Date) {
                year = brew.startDate.getFullYear().toString();
            } else if (typeof brew.startDate === 'string' && brew.startDate.length >= 4) {
                year = brew.startDate.slice(0, 4);
            }
            const yearMatch = !filters.year || year === filters.year;
            const activeMatch = filters.active === 'all' || (filters.active === 'active' ? brew.active : !brew.active);
            return yearMatch && activeMatch;
        });
    }

    renderFilterControls(years: string[]) {
        const {filters, setFilters} = this.props;
        return (
            <div className="finished-brews-filter">
                <label htmlFor="year-filter" className="filter-label">
                    Jahr filtern:
                </label>
                <select
                    id="year-filter"
                    value={filters.year ?? ''}
                    onChange={event => setFilters({...filters, year: event.target.value || undefined})}
                    className="FinishedBrewsTable-year-filter"
                >
                    <option value="">Alle</option>
                    {years.map(year => (
                        <option key={year} value={year}>{year}</option>
                    ))}
                </select>
                <label className="active-filter-label">
                    <input
                        type="checkbox"
                        checked={filters.active === 'active'}
                        onChange={event => setFilters({...filters, active: event.target.checked ? 'active' : 'all'})}
                        className="active-filter-checkbox"
                        disabled={filters.active === 'inactive'}
                    />
                    <span>Nur aktive anzeigen</span>
                </label>
                <label className="active-filter-label">
                    <input
                        type="checkbox"
                        checked={filters.active === 'inactive'}
                        onChange={event => setFilters({...filters, active: event.target.checked ? 'inactive' : 'all'})}
                        className="active-filter-checkbox"
                    />
                    <span>Aktive ausfiltern</span>
                </label>
            </div>
        );
    }

    renderNewBrewForm(beers: Beer[]) {
        const {newRowActive, newRowData, newRowSubmitting, newRowValidation} = this.state;
        if (!newRowActive) return null;
        const state = newRowData?.state ?? eBrewState.FERMENTATION;
        const updateNewRow = (changes: ManualBrewDraft) => this.setState(prev => ({
            newRowData: {...prev.newRowData, ...changes},
            newRowValidation: undefined,
        }));
        return (
            <form className="finished-brews-create-form" aria-label="Neuen Eintrag anlegen" noValidate onSubmit={this.submitNewBrew}>
                <label>Name
                    <select required value={newRowData?.beer_id ?? ''} onChange={event => {
                        const selectedBeer = beers.find(beer => beer.id === event.target.value);
                        updateNewRow({
                            name: selectedBeer?.name || '',
                            beer_id: selectedBeer?.id,
                            originalwort: selectedBeer?.originalwort,
                            liters: selectedBeer?.plannedVolume ?? selectedBeer?.referenceVolume,
                            primaryDuration: selectedBeer?.fermentationMaturation?.fermentationDurationDays == null
                                ? ''
                                : String(selectedBeer.fermentationMaturation.fermentationDurationDays),
                        });
                    }} className="table-edit-field">
                        <option value="">Bier wählen</option>
                        {beers.map(beer => <option key={beer.id} value={beer.id}>{beer.name}</option>)}
                    </select>
                </label>
                <label>Startdatum
                    <input type="date" required value={newRowData?.startDate ?? ''} onChange={event => updateNewRow({startDate: event.target.value})} className="table-edit-field" />
                </label>
                {state === eBrewState.FINISHED && <label>Enddatum
                    <input type="date" required min={newRowData?.startDate} value={newRowData?.endDate ?? ''} onChange={event => updateNewRow({endDate: event.target.value})} className="table-edit-field" />
                </label>}
                {state === eBrewState.FERMENTATION && <label>Geplante Hauptgärdauer (Tage)
                    <input type="number" name="primaryDuration" min={1} step={1} value={newRowData?.primaryDuration ?? ''} onChange={event => updateNewRow({primaryDuration: event.target.value})} className="table-edit-field" />
                </label>}
                <label>Volumen (l)
                    <input type="number" value={newRowData?.liters ?? ''} onChange={event => updateNewRow({liters: Number(event.target.value)})} className="table-edit-field" />
                </label>
                <label>Stammwürze (°P)
                    <input type="number" value={newRowData?.originalwort ?? ''} onChange={event => updateNewRow({originalwort: Number(event.target.value)})} className="table-edit-field" />
                </label>
                <label>Restextrakt (°P)
                    <input type="number" value={newRowData?.residual_extract ?? ''} onChange={event => updateNewRow({residual_extract: Number(event.target.value)})} className="table-edit-field" />
                </label>
                <label>Administrativer Status
                    <select value={state} onChange={event => updateNewRow({state: event.target.value as eBrewState})} className="table-edit-field">
                        {Object.values(eBrewState).map(state => <option key={state} value={state}>{BrewStateGerman[state]}</option>)}
                    </select>
                </label>
                <label className="finished-brews-create-description">Beschreibung
                    <input type="text" value={newRowData?.note || ''} onChange={event => updateNewRow({note: event.target.value})} className="table-edit-field" />
                </label>
                <div className="finished-brews-create-actions">
                    <button type="submit" className="finished-brews-create-button app-table-action" disabled={newRowSubmitting || this.props.isAddingFinishedBrew} title="Speichern" aria-label="Speichern">
                        <SaveIcon sx={{fontSize: 22}} />
                    </button>
                    <button type="button" className="app-table-action app-table-action--danger" onClick={() => this.setState({newRowActive: false, newRowData: {}})} disabled={newRowSubmitting || this.props.isAddingFinishedBrew} title="Abbrechen" aria-label="Abbrechen">
                        <CloseIcon sx={{fontSize: 22}} />
                    </button>
                    {newRowValidation && <p role="alert">{newRowValidation}</p>}
                    {this.props.addFinishedBrewError && <p role="alert">Speichern fehlgeschlagen: {this.props.addFinishedBrewError}</p>}
                </div>
            </form>
        );
    }

    submitNewBrew = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (this.state.newRowSubmitting || this.props.isAddingFinishedBrew) return;
        const {startDate, endDate, primaryDuration, state = eBrewState.FERMENTATION, ...fields} = this.state.newRowData ?? {};
        const start = localDateAndTimeToOffsetIso(startDate ?? '', '00:00');
        if (!start) {
            this.setState({newRowValidation: 'Bitte ein gültiges Startdatum eingeben.'});
            return;
        }
        const brew = {...fields, startDate, state, note: fields.note ?? '', active: state !== eBrewState.FINISHED} as FinishedBrewCreatePayload;
        if (state === eBrewState.FINISHED) {
            const end = localDateAndTimeToOffsetIso(endDate ?? '', '00:00');
            if (!end || Date.parse(end) < Date.parse(start)) {
                this.setState({newRowValidation: 'Bitte ein gültiges Enddatum ab dem Startdatum eingeben.'});
                return;
            }
            brew.endDate = end;
        }
        if (state === eBrewState.FERMENTATION) {
            const plannedDurationDays = Number(primaryDuration);
            const durationInput = event.currentTarget.elements.namedItem('primaryDuration') as HTMLInputElement | null;
            if (durationInput?.validity.badInput || (primaryDuration && (!Number.isSafeInteger(plannedDurationDays) || plannedDurationDays < 1))) {
                this.setState({newRowValidation: 'Bitte die geplante Hauptgärdauer in positiven ganzen Tagen eingeben.'});
                return;
            }
            if (Date.parse(start) > Date.now()) {
                this.setState({newRowValidation: 'Das Startdatum der Gärung darf nicht in der Zukunft liegen.'});
                return;
            }
            brew.fermentationStartedAt = start;
            if (primaryDuration) brew.phaseParameters = {plannedDurationDays};
        }
        this.setState({newRowSubmitting: true, newRowValidation: undefined}, () => this.props.onCreate(brew));
    };

    renderBrewRow(brew: FinishedBrew, _beers: Beer[]) {
        const brewId = brew.id;
        const isActive = brew.active;
        return (
            <TableRow key={brewId} className={`table-row app-table-row${isActive ? ' active-row' : ''}`}
                tabIndex={0} aria-label={`Sud-Dashboard für ${brew.name || 'diesen Sud'} öffnen`}
                onClick={event => {
                    if (event.target instanceof Element && event.target.closest('button')) return;
                    this.props.openMeasurements(brewId);
                }}
                onKeyDown={event => {
                    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
                    event.preventDefault();
                    if (!event.repeat) this.props.openMeasurements(brewId);
                }}>
                <TableCell className="table-cell brew-name-cell">
                    {isActive && <span className="active-brew-dot" title="Aktives Bier" aria-label="Aktives Bier" />}
                    <span>{brew.name || '–'}</span>
                </TableCell>
                <TableCell className="table-cell brew-period">{formatDate(brew.startDate)} <span aria-hidden="true">–</span> {formatDate(brew.endDate)}</TableCell>
                <TableCell className="table-cell">{formatValue(brew.liters, 'l')}</TableCell>
                <TableCell className="table-cell">{formatValue(brew.originalwort, '°P')}</TableCell>
                <TableCell className="table-cell alcohol">{renderAlcohol(brew)}</TableCell>
                <TableCell className="table-cell">
                    <span className={`brew-status-badge${isActive ? ' is-active' : ''}`}>{brewStateLabel(brew.state)}</span>
                </TableCell>
                <TableCell className="table-cell beschreibung">{brew.note || '–'}</TableCell>
                <TableCell className="table-cell actions-cell">
                    <div className="finished-brews-row-actions app-table-actions">
                        <button className="app-table-action app-table-action--danger" onClick={() => this.handleDelete(brewId)} title="Löschen" aria-label="Löschen"><DeleteOutlineIcon sx={{fontSize: 22}} /></button>
                        {isActiveFermentation(brew.state) && <button className="app-table-action" onClick={() => this.setState({measurementBeerId: brewId})} title="Messung erfassen" aria-label={`Messung für ${brew.name} erfassen`}><ScienceOutlinedIcon sx={{fontSize: 22}} /></button>}
                    </div>
                </TableCell>
            </TableRow>
        );
    }

    renderTable(filteredBrews: FinishedBrew[], beers: Beer[]) {
        return (
            <SimpleBar className="finished-brews-table-scroll">
                <TableContainer component={Paper} className="finished-brews-table-container app-table-container">
                    <Table className="FinishedBrewsTable app-table">
                        <TableHead className="table-header app-table-head">
                            <TableRow>
                                <TableCell className="table-header-cell app-table-header-cell">Name</TableCell>
                                <TableCell className="table-header-cell app-table-header-cell">Zeitraum</TableCell>
                                <TableCell className="table-header-cell app-table-header-cell">Volumen</TableCell>
                                <TableCell className="table-header-cell app-table-header-cell">Stammwürze</TableCell>
                                <TableCell className="table-header-cell app-table-header-cell">Alkohol</TableCell>
                                <TableCell className="table-header-cell app-table-header-cell">Status</TableCell>
                                <TableCell className="table-header-cell app-table-header-cell">Beschreibung</TableCell>
                                <TableCell className="table-header-cell app-table-header-cell">Aktionen</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>{filteredBrews.map(brew => this.renderBrewRow(brew, beers))}</TableBody>
                    </Table>
                </TableContainer>
            </SimpleBar>
        );
    }

    render() {
        const { brews, beers } = this.props;
        const years = this.getYearsFromBrews();
        const filteredBrews = this.filterBrewsByYearAndActive(brews, this.props.filters);
        return (
            <>
            <ModalDialog type={DialogType.CONFIRM} open={Boolean(this.state.brewPendingDelete)} header="Sud löschen" content={`Soll ${this.state.brewPendingDelete?.name ?? 'dieser Sud'} endgültig gelöscht werden?`} onConfirm={this.confirmDelete} onCancel={() => this.setState({brewPendingDelete: undefined})} showCancelButton={true} actionsDisabled={Boolean(this.state.brewPendingDelete && this.props.deletingFinishedBrewIds.includes(this.state.brewPendingDelete.id))} />
            {this.state.measurementBeerId && <ManualMeasurementDialog open beerId={this.state.measurementBeerId} onClose={() => this.setState({measurementBeerId: undefined})} />}
            <PageLayout icon={<HistoryIcon />} title="Biere / Sudhistorie" subtitle="Abgeschlossene und laufende Sude im Überblick." scroll={false} contentClassName="finished-brews-page" actions={<>
                <button type="button" className="brauhaus-button brauhaus-button-secondary"
                        disabled={this.props.finishedBrewsPdf?.pending} onClick={this.handleExportPdf}>
                    <PictureAsPdfIcon fontSize="small" />
                    {this.props.finishedBrewsPdf?.pending ? <span role="status">PDF wird erstellt …</span> : 'PDF exportieren'}
                </button>
                <button className="brauhaus-button brauhaus-button-primary" disabled={this.state.newRowActive} onClick={() => {
                    const now = new Date();
                    const startDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
                    this.setState({newRowActive: true, newRowData: {id: createFinishedBrewId(), startDate}, newRowValidation: undefined});
                }}><AddIcon fontSize="small" /> Neuer Eintrag</button>
            </>}>
                {this.props.finishedBrewsPdf?.error && <p role="alert">{this.props.finishedBrewsPdf.error}</p>}
                {this.renderFilterControls(years)}
                {this.renderNewBrewForm(beers)}
                <div className="finished-brews-table-area">{this.renderTable(filteredBrews, beers)}</div>
            </PageLayout>
            </>
        );
    }
}
