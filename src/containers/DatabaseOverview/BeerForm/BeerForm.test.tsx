import React from 'react';
import {fireEvent, render, screen, waitForElementToBeRemoved, within} from '@testing-library/react';
import {BeerForm} from './BeerForm';
import {HopUsage} from '../../../enums/eHopUsage';
import {HopTimeUnit} from '../../../enums/eHopTimeUnit';
import {ProcedureType} from '../../../enums/eProcedureType';
import {RestExecutionMode} from '../../../enums/eRestExecutionMode';
import {AdditionalIngredientPhase, AdditionalIngredientTimeUnit, Beer} from '../../../model/Beer';
import {TimeUnit, TriggerType, TriggerUnit} from '../../../model/FermentationRecipeAction';

const baseProps: React.ComponentProps<typeof BeerForm> = {
    onSubmitBeer: jest.fn(),
    getMalt: jest.fn(),
    getHop: jest.fn(),
    getYeast: jest.fn(),
    getAdditionalIngredients: jest.fn(),
    saveBeerFormState: jest.fn(),
    malts: [{id: 'm1', name: 'Pilsner Malz', description: '', ebc: 4}],
    hops: [{id: 1, name: 'Hallertauer Mittelfrüh', description: '', type: 'Aromahopfen', alpha: 4}],
    yeasts: [{id: 1, name: 'SafAle US-05', description: '', evg: 75, temperature: 18, type: 'Obergärig'}],
    additionalIngredients: [{id: 'a1', name: 'Koriandersamen', description: ''}],
    isSubmitSuccessful: undefined,
    messageType: '',
    message: '',
    beers: [],
    importBeer: jest.fn(),
    isSavingBeer: false,
};

const renderBeerForm = (overrides: Partial<React.ComponentProps<typeof BeerForm>> = {}) => {
    const props: React.ComponentProps<typeof BeerForm> = {
        ...baseProps,
        onSubmitBeer: jest.fn(),
        getMalt: jest.fn(),
        getHop: jest.fn(),
        getYeast: jest.fn(),
        getAdditionalIngredients: jest.fn(),
        saveBeerFormState: jest.fn(),
        importBeer: jest.fn(),
        ...overrides,
    };

    return {props, ...render(<BeerForm {...props} />)};
};

const fillValidRecipe = () => {
    fireEvent.change(screen.getByLabelText(/Name:/), {target: {value: 'Helles'}});
    fireEvent.change(screen.getByLabelText(/Typ:/), {target: {value: 'Lager'}});
    fireEvent.change(screen.getByLabelText(/Bitterkeit:/), {target: {value: '25'}});
    fireEvent.change(screen.getByLabelText(/Alkoholgehalt:/), {target: {value: '5.2'}});
    fireEvent.change(screen.getByLabelText(/Stammwürze:/), {target: {value: '12.5'}});
    fireEvent.click(screen.getByRole('button', {name: /^Brauwasser$/}));
    fireEvent.change(screen.getByLabelText(/Hauptguss/), {target: {value: '20'}});
    fireEvent.change(screen.getByLabelText(/Nachguss/), {target: {value: '10'}});
    fireEvent.click(screen.getByRole('button', {name: /Brauprozess/}));
    fireEvent.change(screen.getByLabelText('Kochzeit im Brauprozess'), {target: {value: '60'}});
    fireEvent.change(within(screen.getByText('Einmaischen').closest('article')!).getByRole('spinbutton'), {target: {value: '57'}});
    fireEvent.change(within(screen.getByText('Abmaischen').closest('article')!).getByRole('spinbutton'), {target: {value: '78'}});

    fireEvent.click(screen.getByRole('button', {name: /Malze/}));
    fireEvent.change(screen.getByDisplayValue('Malz auswählen'), {target: {value: 'm1'}});
    fireEvent.change(screen.getByLabelText('Malzmenge 1'), {target: {value: '4000'}});

    fireEvent.click(screen.getByRole('button', {name: /Hopfen/}));
    fireEvent.change(screen.getByDisplayValue('Hopfen auswählen'), {target: {value: '1'}});
    const hopCard = screen.getByLabelText('Menge (g)').closest('article')!;
    fireEvent.change(within(hopCard).getByLabelText('Menge (g)'), {target: {value: '50'}});
    fireEvent.change(within(hopCard).getByLabelText('Zeitangabe'), {target: {value: '60'}});

    fireEvent.click(screen.getByRole('button', {name: /Hefe/}));
    fireEvent.change(screen.getByDisplayValue('Hefe auswählen'), {target: {value: '1'}});
    fireEvent.change(screen.getByLabelText('Hefemenge 1'), {target: {value: '1'}});
};

it('synchronizes one form-state action per local field change', () => {
    const saveBeerFormState = jest.fn();
    renderBeerForm({saveBeerFormState});
    fireEvent.change(screen.getByLabelText(/Name:/), {target: {value: 'Helles'}});
    expect(saveBeerFormState).toHaveBeenCalledTimes(1);
    expect(saveBeerFormState).toHaveBeenLastCalledWith(expect.objectContaining({name: 'Helles'}));
});

const expectProcedureTypeOptions = (select: HTMLElement) => {
    const options = within(select).getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options.map((option) => ({
        value: (option as HTMLOptionElement).value,
        label: (option as HTMLOptionElement).label,
        text: option.textContent,
    }))).toEqual([
        {value: ProcedureType.RAST, label: 'Rast', text: 'Rast'},
        {value: ProcedureType.DECOCTION, label: 'Dekoktion', text: 'Dekoktion'},
    ]);
};

describe('BeerForm section navigation', () => {
    it('uses semantic headers and compact rows for malts and yeasts', () => {
        renderBeerForm({beerFormState: {
            maltsDTO: [{id: 'm1', quantity: 4000}, {id: '', quantity: 500}],
            yeastsDTO: [{id: 1, quantity: 1.1}, {id: '', quantity: 2}],
        }});

        fireEvent.click(screen.getByRole('button', {name: /Malze/}));
        expect(screen.getByText('Name', {selector: '.compact-column-header span'})).toBeInTheDocument();
        expect(screen.getByText('Aktion', {selector: '.compact-column-header span'})).toBeInTheDocument();
        expect(screen.getAllByLabelText(/Malzname/)).toHaveLength(2);
        expect(screen.getAllByLabelText(/Malzmenge/)).toHaveLength(2);
        expect(screen.getAllByRole('button', {name: 'Malz löschen'})).toHaveLength(2);

        fireEvent.click(screen.getByRole('button', {name: /Hefe/}));
        expect(screen.getByText('Name', {selector: '.compact-column-header span'})).toBeInTheDocument();
        expect(screen.getAllByLabelText(/Hefename/)).toHaveLength(2);
        expect(screen.getAllByLabelText(/Hefemenge/)).toHaveLength(2);
        expect(screen.getAllByText('g')).toHaveLength(2);
        expect(screen.getAllByRole('button', {name: 'Hefe löschen'})).toHaveLength(2);
    });

    it('separates brew-day timing from DRY_HOP Recipe Actions on usage changes', () => {
        renderBeerForm({beerFormState: {hopsDTO: [{
            id: 1, quantity: 10, additionTime: 3,
            usage: HopUsage.BOIL, timeUnit: HopTimeUnit.MINUTES,
        }]}});
        fireEvent.click(screen.getByRole('button', {name: /Hopfen/}));

        const hopRow = screen.getByDisplayValue('Hallertauer Mittelfrüh').closest('article')!;
        const usageSelect = within(hopRow).getByDisplayValue('Kochhopfen');
        expect(within(hopRow).getByDisplayValue('Minuten')).toBeInTheDocument();

        fireEvent.change(usageSelect, {target: {value: HopUsage.DRY_HOP}});
        expect(within(hopRow).queryByRole('spinbutton', {name: 'additionTime'})).not.toBeInTheDocument();
        expect(within(hopRow).getByText('Kein Zugabe-Trigger definiert')).toBeInTheDocument();

        fireEvent.change(usageSelect, {target: {value: HopUsage.WHIRLPOOL}});
        const unitSelect = within(hopRow).getAllByRole('combobox').find(select =>
            within(select).queryByRole('option', {name: 'Keine Einheit'}))!;
        expect(within(unitSelect).getAllByRole('option').map(option => option.textContent)).toEqual([
            'Keine Einheit', 'Minuten', 'Stunden',
        ]);
    });

    it('shows only phase-relevant fields for additional ingredients', () => {
        renderBeerForm({beerFormState: {additionalIngredientsDTO: [{
            id: 'a1', quantity: 8, unit: 'g', phase: AdditionalIngredientPhase.BOIL, additionTime: 10,
            timeUnit: AdditionalIngredientTimeUnit.MINUTES, note: 'Brautag-Zutat',
        }]}});
        fireEvent.click(screen.getByRole('button', {name: /Weitere Zutaten/}));

        const ingredientCard = screen.getByDisplayValue('Koriandersamen').closest('article')!;
        expect(within(ingredientCard).getByLabelText('Zeitangabe')).toBeInTheDocument();
        expect(within(ingredientCard).getByLabelText('Zeiteinheit')).toHaveDisplayValue('Minuten');
        expect(within(ingredientCard).queryByLabelText('Trigger')).not.toBeInTheDocument();

        fireEvent.change(within(ingredientCard).getByLabelText('Phase'), {target: {value: AdditionalIngredientPhase.FERMENTATION}});
        expect(within(ingredientCard).queryByLabelText('Zeitangabe')).not.toBeInTheDocument();
        expect(within(ingredientCard).getByLabelText('Trigger')).toBeInTheDocument();
    });

    it('always renders fixed steps and no time inputs for mash-in and mash-out', () => {
        renderBeerForm({beerFormState: {fermentationSteps: []}});
        fireEvent.click(screen.getByRole('button', {name: /Brauprozess/}));

        for (const type of ['Einmaischen', 'Abmaischen', 'Kochen']) {
            expect(screen.getByText(type)).toBeInTheDocument();
        }
        const mashInRow = screen.getByText('Einmaischen').closest('article')!;
        const mashOutRow = screen.getByText('Abmaischen').closest('article')!;
        expect(within(mashInRow).queryByText('Modus')).not.toBeInTheDocument();
        expect(within(mashInRow).queryByText('Bis Bestätigung')).not.toBeInTheDocument();
        expect(within(mashOutRow).queryByText('Modus')).not.toBeInTheDocument();
        expect(within(mashOutRow).queryByText('Bis Bestätigung')).not.toBeInTheDocument();
        expect(within(mashInRow).getByText('°C')).toBeInTheDocument();
        expect(within(mashOutRow).getByText('°C')).toBeInTheDocument();
        expect(within(mashInRow).getAllByRole('spinbutton')).toHaveLength(1);
        expect(within(mashOutRow).getAllByRole('spinbutton')).toHaveLength(1);
    });

    it('labels rest and decoction fields by their process meaning', () => {
        renderBeerForm({beerFormState: {fermentationSteps: [
            {type: 'Rast 1', temperature: 65, time: 10, procedureType: ProcedureType.RAST, executionMode: RestExecutionMode.TIMED},
            {type: 'Dekoktion', procedureType: ProcedureType.DECOCTION, executionMode: RestExecutionMode.CONFIRMATION_HOLD},
        ]}});
        fireEvent.click(screen.getByRole('button', {name: /Brauprozess/}));

        const typeFields = screen.getAllByLabelText(/^Typ /);
        const modeFields = screen.getAllByLabelText(/^Modus /);
        expect(typeFields).toHaveLength(2);
        expect(modeFields[0]).toBeEnabled();
        expect(screen.getByLabelText('Dauer (min)')).toBeInTheDocument();
        expect(screen.getByLabelText(/^Zugehörige Rast /)).toBeInTheDocument();
        expect(modeFields[1]).toBeDisabled();
        expect(modeFields[1]).toHaveDisplayValue('Bis Bestätigung');
    });

    it('shows cooking values only in the brew process and keeps temperature read-only', () => {
        renderBeerForm();
        expect(screen.queryByLabelText(/Kochtemperatur:/)).not.toBeInTheDocument();
        expect(screen.queryByLabelText(/Kochzeit \(min\):/)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', {name: /Brauprozess/}));
        const cookingRow = screen.getByText('Kochen').closest('article')!;
        expect(within(cookingRow).getByLabelText('Kochtemperatur im Brauprozess')).toHaveValue(100);
        expect(within(cookingRow).getByLabelText('Kochtemperatur im Brauprozess')).toHaveAttribute('readonly');
        expect(within(cookingRow).getByLabelText('Kochzeit im Brauprozess')).not.toHaveAttribute('readonly');
        expect(within(cookingRow).getByText('°C')).toBeInTheDocument();
        expect(within(cookingRow).getByText('min')).toBeInTheDocument();
    });

    it('preserves an existing cooking temperature while showing it read-only in the mash plan', () => {
        const existingBeer: React.ComponentProps<typeof BeerForm>['beers'][number] = {
            id: 'beer-99', name: 'Alt', type: 'Ale', color: 'amber', alcohol: 5, originalwort: 12, bitterness: 30, description: '', rating: 3,
            mashVolume: 18, spargeVolume: 8, cookingTime: 60, cookingTemperatur: 99,
            fermentation: [{type: 'Einmaischen', temperature: 65}, {type: 'Abmaischen', temperature: 78}, {type: 'Kochen', temperature: 100, time: 60}],
            malts: [], wortBoiling: {totalTime: 60, hops: []},
            fermentationMaturation: {fermentationTemperature: 18, carbonation: 5, yeast: []},
        };
        renderBeerForm({beers: [existingBeer]});

        fireEvent.change(screen.getByLabelText(/Rezept auswählen/), {target: {value: 'beer-99'}});
        fireEvent.click(screen.getByRole('button', {name: /Brauprozess/}));

        expect(screen.queryByLabelText(/Kochtemperatur:/)).not.toBeInTheDocument();
        expect(screen.getByLabelText('Kochtemperatur im Brauprozess')).toHaveValue(99);
    });

    it('reset keeps one copy of every fixed step after configurable mash steps were added', () => {
        renderBeerForm();
        fireEvent.click(screen.getByRole('button', {name: /Brauprozess/}));
        fireEvent.click(screen.getByRole('button', {name: /Schritt hinzufügen/}));
        fireEvent.click(screen.getByRole('button', {name: /Zurücksetzen/}));
        fireEvent.click(screen.getByRole('button', {name: /Zurücksetzen/}));

        expect(screen.getAllByText('Einmaischen')).toHaveLength(1);
        expect(screen.getAllByText('Abmaischen')).toHaveLength(1);
        expect(screen.getAllByText('Kochen')).toHaveLength(1);
        expect(screen.queryByLabelText(/Typ/)).not.toBeInTheDocument();
    });

    it('shows one active editor section and keeps values while navigating', () => {
        renderBeerForm();
        expect(screen.getByRole('button', {name: /^Grunddaten$/})).toHaveAttribute('aria-current', 'page');
        expect(screen.getByLabelText(/Name:/)).toBeInTheDocument();
        expect(screen.queryByLabelText(/Hauptguss/)).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/Name:/), {target: {value: 'Helles'}});
        fireEvent.click(screen.getByRole('button', {name: /^Brauwasser$/}));
        expect(screen.getByLabelText(/Hauptguss/)).toBeInTheDocument();
        expect(screen.queryByLabelText(/Name:/)).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: /^Grunddaten$/}));
        expect(screen.getByLabelText(/Name:/)).toHaveValue('Helles');
    });

    it('marks ingredient sections in the navigation when validation errors are found', async () => {
        const {props} = renderBeerForm();
        fireEvent.click(screen.getByRole('button', {name: /^Speichern$/}));
        const dialog = screen.getByRole('dialog');
        expect(dialog).toHaveTextContent(/Bitte korrigiere die markierten Pflichtfelder/);
        fireEvent.click(within(dialog).getByRole('button', {name: 'Ok'}));
        await waitForElementToBeRemoved(dialog);
        for (const section of ['Malze', 'Hopfen', 'Hefe']) {
            expect(within(screen.getByRole('button', {name: new RegExp(section)})).getByLabelText('Fehler')).toBeInTheDocument();
        }
        expect(props.onSubmitBeer).not.toHaveBeenCalled();
    });

    it('submits a new beer exactly once with the complete create/update payload', () => {
        const {props} = renderBeerForm();
        fillValidRecipe();

        fireEvent.click(screen.getByRole('button', {name: /^Speichern$/}));

        expect(props.onSubmitBeer).toHaveBeenCalledTimes(1);
        expect(props.onSubmitBeer).toHaveBeenCalledWith(expect.objectContaining({
            id: '',
            name: 'Helles',
            type: 'Lager',
            alcohol: 5.2,
            originalwort: 12.5,
            bitterness: 25,
            mashVolume: 20,
            spargeVolume: 10,
            cookingTime: 60,
            cookingTemperatur: 100,
            fermentationSteps: expect.arrayContaining([expect.objectContaining({type: 'Kochen', temperature: 100, time: 60})]),
            malts: [{id: 'm1', quantity: 4000}],
            wortBoiling: {totalTime: 0, hops: [{id: '1', quantity: 50, additionTime: 60, usage: HopUsage.BOIL, timeUnit: HopTimeUnit.MINUTES}]},
            fermentationMaturation: {yeast: [{id: '1', quantity: 1}]},
        }));
    });

    it('submits an existing beer with its id after selecting it for editing', () => {
        const existingBeer: React.ComponentProps<typeof BeerForm>['beers'][number] = {
            id: 'beer-1', name: 'Alt', type: 'Ale', color: 'amber', alcohol: 5, originalwort: 12, bitterness: 30, description: '', rating: 3,
            mashVolume: 18, spargeVolume: 8, cookingTime: 60, cookingTemperatur: 99,
            fermentation: [{type: 'Einmaischen', temperature: 65, time: 0}, {type: 'Abmaischen', temperature: 78, time: 0}, {type: 'Kochen', temperature: 99, time: 0}],
            malts: [{id: 'm1', quantity: 4000}],
            wortBoiling: {totalTime: 60, hops: [{id: 1, quantity: 50, additionTime: 60, usage: HopUsage.BOIL, timeUnit: HopTimeUnit.MINUTES}]},
            fermentationMaturation: {fermentationTemperature: 18, carbonation: 5, yeast: [{id: 1, quantity: 1}]},
            additionalIngredients: [],
        };
        const {props} = renderBeerForm({beers: [existingBeer]});

        fireEvent.change(screen.getByLabelText(/Rezept auswählen/), {target: {value: 'beer-1'}});
        fireEvent.change(screen.getByLabelText(/Name:/), {target: {value: 'Altbier'}});
        fireEvent.click(screen.getByRole('button', {name: /^Speichern$/}));

        expect(props.onSubmitBeer).toHaveBeenCalledTimes(1);
        expect(props.onSubmitBeer).toHaveBeenCalledWith(expect.objectContaining({id: 'beer-1', name: 'Altbier'}));
    });

    it('keeps optional fermentation phases absent for compatible existing recipes', () => {
        const existingBeer: Beer = {
            id: 'beer-legacy', name: 'Alt', type: 'Ale', color: 'amber', alcohol: 5, originalwort: 12, bitterness: 30, description: '', rating: 3,
            mashVolume: 18, spargeVolume: 8, cookingTime: 60, cookingTemperatur: 99,
            fermentation: [{type: 'Einmaischen', temperature: 57}, {type: 'Abmaischen', temperature: 78}, {type: 'Kochen', temperature: 99, time: 60}],
            malts: [{id: 'm1', quantity: 4000}], wortBoiling: {totalTime: 60, hops: [{id: 1, quantity: 50, additionTime: 60, usage: HopUsage.BOIL, timeUnit: HopTimeUnit.MINUTES}]},
            fermentationMaturation: {fermentationTemperature: 18, carbonation: 5, yeast: [{id: 1, quantity: 1}]},
        };
        const {props} = renderBeerForm({beers: [existingBeer]});
        fireEvent.change(screen.getByLabelText(/Rezept auswählen/), {target: {value: existingBeer.id}});
        fireEvent.click(screen.getByRole('button', {name: /Gärung & Reifung/}));

        expect(screen.getByLabelText('Diacetylrast vorsehen')).not.toBeChecked();
        expect(screen.getByLabelText('Cold Crash vorsehen')).not.toBeChecked();

        fireEvent.click(screen.getByRole('button', {name: /^Speichern$/}));
        const submitted = (props.onSubmitBeer as jest.Mock).mock.calls[0][0];
        expect(submitted.fermentationMaturation).not.toHaveProperty('diacetylRestTemperature');
        expect(submitted.fermentationMaturation).not.toHaveProperty('coldCrashTemperature');
    });

    it('adds optional phases with an optional duration and round-trips their recipe fields', () => {
        const {props} = renderBeerForm();
        fillValidRecipe();
        fireEvent.click(screen.getByRole('button', {name: /Gärung & Reifung/}));

        fireEvent.click(screen.getByLabelText('Diacetylrast vorsehen'));
        fireEvent.change(screen.getByLabelText('Diacetylrast Solltemperatur (°C)'), {target: {value: '18'}});
        fireEvent.click(screen.getByLabelText('Cold Crash vorsehen'));
        fireEvent.change(screen.getByLabelText('Cold Crash Solltemperatur (°C)'), {target: {value: '2'}});
        fireEvent.change(screen.getByLabelText('Cold Crash geplante Dauer (Tage, optional)'), {target: {value: '2.5'}});
        fireEvent.click(screen.getByRole('button', {name: /^Speichern$/}));

        expect(props.onSubmitBeer).toHaveBeenCalledWith(expect.objectContaining({fermentationMaturation: expect.objectContaining({
            diacetylRestTemperature: 18,
            coldCrashTemperature: 2,
            coldCrashDurationDays: 2.5,
        })}));
        expect((props.onSubmitBeer as jest.Mock).mock.calls[0][0].fermentationMaturation).not.toHaveProperty('diacetylRestDurationDays');
    });

    it('loads existing optional values and explicitly removes a phase according to the backend contract', () => {
        const existingBeer: Beer = {
            id: 'beer-guidance', name: 'Lager', type: 'Lager', color: 'gold', alcohol: 5, originalwort: 12, bitterness: 25, description: '', rating: 3,
            mashVolume: 18, spargeVolume: 8, cookingTime: 60, cookingTemperatur: 100,
            fermentation: [{type: 'Einmaischen', temperature: 57}, {type: 'Abmaischen', temperature: 78}, {type: 'Kochen', temperature: 100, time: 60}],
            malts: [{id: 'm1', quantity: 4000}], wortBoiling: {totalTime: 60, hops: [{id: 1, quantity: 50, additionTime: 60, usage: HopUsage.BOIL, timeUnit: HopTimeUnit.MINUTES}]},
            fermentationMaturation: {fermentationTemperature: 12, fermentationDurationDays: 10, diacetylRestTemperature: 18, diacetylRestDurationDays: 3, coldCrashTemperature: 2, coldCrashDurationDays: null, maturationTemperature: 4, maturationDurationDays: 28, carbonation: 5, yeast: [{id: 1, quantity: 1}]},
        };
        const {props} = renderBeerForm({beers: [existingBeer]});
        fireEvent.change(screen.getByLabelText(/Rezept auswählen/), {target: {value: existingBeer.id}});
        fireEvent.click(screen.getByRole('button', {name: /Gärung & Reifung/}));
        expect(screen.getByLabelText('Diacetylrast Solltemperatur (°C)')).toHaveValue(18);
        expect(screen.getByLabelText('Diacetylrast geplante Dauer (Tage, optional)')).toHaveValue(3);

        fireEvent.click(screen.getByLabelText('Diacetylrast vorsehen'));
        fireEvent.click(screen.getByRole('button', {name: /^Speichern$/}));

        const submitted = (props.onSubmitBeer as jest.Mock).mock.calls[0][0];
        expect(submitted.fermentationMaturation.diacetylRestTemperature).toBeNull();
        expect(submitted.fermentationMaturation).not.toHaveProperty('diacetylRestDurationDays');
        expect(submitted.fermentationMaturation).toMatchObject({coldCrashTemperature: 2, maturationTemperature: 4, maturationDurationDays: 28});
    });

    it('round-trips a complete dry-hop instruction without creating a recipe action id', () => {
        const existingBeer: Beer = {
            id: 'beer-1', name: 'IPA', type: 'Ale', color: 'amber', alcohol: 6, originalwort: 14, bitterness: 50, description: '', rating: 4,
            mashVolume: 20, spargeVolume: 10, cookingTime: 60, cookingTemperatur: 100,
            fermentation: [{type: 'Einmaischen', temperature: 57}, {type: 'Abmaischen', temperature: 78}, {type: 'Kochen', temperature: 100, time: 60}],
            malts: [{id: 'm1', quantity: 4000}],
            wortBoiling: {totalTime: 60, hops: [{id: 1, quantity: 80, usage: HopUsage.DRY_HOP, triggerType: TriggerType.PLATO_THRESHOLD, triggerValue: 5, triggerUnit: TriggerUnit.PLATO, contactTime: 3, contactTimeUnit: TimeUnit.DAYS}]},
            fermentationMaturation: {fermentationTemperature: 18, carbonation: 5, yeast: [{id: 1, quantity: 1}]},
            additionalIngredients: [],
        };
        const {props} = renderBeerForm({beers: [existingBeer]});
        fireEvent.change(screen.getByLabelText(/Rezept auswählen/), {target: {value: existingBeer.id}});
        fireEvent.click(screen.getByRole('button', {name: /^Speichern$/}));
        const submittedHop = (props.onSubmitBeer as jest.Mock).mock.calls[0][0].wortBoiling.hops[0];
        expect(submittedHop).toMatchObject({id: 1, triggerType: TriggerType.PLATO_THRESHOLD, triggerValue: 5, triggerUnit: TriggerUnit.PLATO, contactTime: 3, contactTimeUnit: TimeUnit.DAYS});
        expect(submittedHop).not.toHaveProperty('actionId');
    });

    it('shows imported hop additionTime and resolves its name by master-data id', () => {
        renderBeerForm({beerFormState: {hopsDTO: [{id: 1, quantity: 20, usage: HopUsage.BOIL, additionTime: 45, timeUnit: HopTimeUnit.MINUTES}]}});
        fireEvent.click(screen.getByRole('button', {name: /Hopfen/}));
        const row = screen.getByDisplayValue('Hallertauer Mittelfrüh').closest('article')!;
        expect(within(row).getByDisplayValue('45')).toBeInTheDocument();
        expect(within(row).getByDisplayValue('Minuten')).toBeInTheDocument();
    });

    it('keeps a missing master id visible instead of removing the recipe item', () => {
        renderBeerForm({beerFormState: {maltsDTO: [{id: 17, quantity: 3800}]}});
        fireEvent.click(screen.getByRole('button', {name: /Malze/}));
        expect(screen.getByRole('option', {name: 'Unbekanntes Malz (ID 17)'})).toBeInTheDocument();
    });

    it('restores saved fixed steps when cancelling edits to an existing recipe', () => {
        const existingBeer: React.ComponentProps<typeof BeerForm>['beers'][number] = {
            id: 'beer-1', name: 'Alt', type: 'Ale', color: 'amber', alcohol: 5, originalwort: 12, bitterness: 30, description: '', rating: 3,
            mashVolume: 18, spargeVolume: 8, cookingTime: 60, cookingTemperatur: 99,
            fermentation: [{type: 'Einmaischen', temperature: 57}, {type: 'Abmaischen', temperature: 78}, {type: 'Kochen', temperature: 99, time: 60}],
            malts: [], wortBoiling: {totalTime: 60, hops: []},
            fermentationMaturation: {fermentationTemperature: 18, carbonation: 5, yeast: []},
        };
        renderBeerForm({beers: [existingBeer]});
        fireEvent.change(screen.getByLabelText(/Rezept auswählen/), {target: {value: 'beer-1'}});
        fireEvent.click(screen.getByRole('button', {name: /Brauprozess/}));
        fireEvent.change(within(screen.getByText('Einmaischen').closest('article')!).getByRole('spinbutton'), {target: {value: '65'}});

        fireEvent.click(screen.getByRole('button', {name: /Zurücksetzen/}));

        expect(within(screen.getByText('Einmaischen').closest('article')!).getByRole('spinbutton')).toHaveValue(57);
        expect(screen.getAllByText('Einmaischen')).toHaveLength(1);
        expect(screen.getAllByText('Abmaischen')).toHaveLength(1);
        expect(screen.getAllByText('Kochen')).toHaveLength(1);
    });

    it('keeps the submit button disabled while saving to prevent duplicate submits', () => {
        renderBeerForm({isSavingBeer: true});

        expect(screen.getByRole('button', {name: /Speichern/})).toBeDisabled();
    });

    it('shows success and error messages supplied by the save flow', () => {
        const {rerender, props} = renderBeerForm({isSubmitSuccessful: true, message: 'Gespeichert'});
        expect(screen.getByText('Gespeichert')).toBeInTheDocument();

        rerender(<BeerForm {...props} isSubmitSuccessful={false} message="Fehler beim Speichern" />);
        expect(screen.getByText('Fehler beim Speichern')).toBeInTheDocument();
    });

    it('keeps add and delete actions available in table sections', () => {
        renderBeerForm();
        fireEvent.click(screen.getByRole('button', {name: /Malze/}));
        fireEvent.click(screen.getByRole('button', {name: /Malz hinzufügen/}));
        expect(screen.getAllByRole('button', {name: /Malz löschen/})).toHaveLength(2);
        fireEvent.click(screen.getAllByRole('button', {name: /Malz löschen/})[0]);
        expect(screen.getAllByRole('button', {name: /Malz löschen/})).toHaveLength(1);
    });

    it('shows and clears the decoction assignment error immediately after procedure type changes', () => {
        renderBeerForm({beerFormState: {fermentationSteps: [
            {type: 'Rast 1', temperature: 65, time: 10, procedureType: ProcedureType.RAST, executionMode: RestExecutionMode.TIMED},
            {type: 'Rast 2', temperature: 68, time: 10, procedureType: ProcedureType.RAST, executionMode: RestExecutionMode.TIMED},
        ]}});
        fireEvent.click(screen.getByRole('button', {name: /Brauprozess/}));

        fireEvent.change(screen.getByLabelText('Typ 2'), {target: {value: ProcedureType.DECOCTION}});
        expect(screen.getByText('Bitte ordne der Dekoktion eine Rast zu.')).toBeInTheDocument();
        expect(screen.getByLabelText('Zugehörige Rast 2')).toHaveAttribute('aria-invalid', 'true');

        fireEvent.change(screen.getByLabelText('Typ 2'), {target: {value: ProcedureType.RAST}});
        expect(screen.queryByText('Bitte ordne der Dekoktion eine Rast zu.')).not.toBeInTheDocument();
        expect(screen.getByLabelText('Typ 2')).toHaveAttribute('aria-invalid', 'false');
    });

    it('blocks saving when a decoction has no assigned rast', () => {
        const {props} = renderBeerForm({beerFormState: {fermentationSteps: [
            {type: 'Dekoktion', procedureType: ProcedureType.DECOCTION, executionMode: RestExecutionMode.CONFIRMATION_HOLD},
            {type: 'Rast 1', temperature: 65, time: 10, procedureType: ProcedureType.RAST, executionMode: RestExecutionMode.TIMED},
        ]}});
        fillValidRecipe();

        fireEvent.click(screen.getByRole('button', {name: /^Speichern$/}));

        expect(screen.getByText(/Bitte prüfe den Brauprozess: Bitte ordne der Dekoktion eine Rast zu/)).toBeInTheDocument();
        expect(props.onSubmitBeer).not.toHaveBeenCalled();
    });
    it('shows the concise success message for an import without metadata', () => {
        renderBeerForm({importResult: {
            resolutionRequired: false,
            recipe: {id: 'beer-1', name: 'Import'} as Beer,
            warnings: [],
            ingredientMappings: [],
            createdMasterData: [],
            replayed: false,
        }});

        expect(screen.getByText('Rezept erfolgreich importiert.')).toBeInTheDocument();
    });

    it('does not include warnings, mappings or created master data in the success message', () => {
        renderBeerForm({importResult: {
            resolutionRequired: false,
            recipe: {id: 'beer-1', name: 'Import'} as Beer,
            warnings: [{code: 'SOURCE_INFORMATION_IGNORED', message: 'Eine Quellenangabe wurde ignoriert.'}],
            ingredientMappings: [{sourceName: 'Pilsner Malt', resolvedName: 'Pilsener Malz', ingredientId: 'm1', ingredientType: 'MALT', matchType: 'ALIAS'}],
            createdMasterData: [{ingredientId: 'h1', ingredientType: 'HOP', name: 'Hopfen XYZ'}],
            replayed: true,
        }});

        expect(screen.getByText('Rezept erfolgreich importiert.')).toBeInTheDocument();
        expect(screen.queryByText(/Pilsner Malt/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Hopfen XYZ/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Eine Quellenangabe wurde ignoriert/)).not.toBeInTheDocument();
    });

});
