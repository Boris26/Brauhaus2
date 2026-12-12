import React, { ChangeEvent, FormEvent } from 'react';
import {AdditionalIngredientPhase, AdditionalIngredientTimeUnit, Beer, FermentationSteps} from "../../../model/Beer";
import {AdditionalIngredientDTO, BeerDTO, FermentationMaturationDTO, HopDTO, MaltDTO, YeastDTO} from "../../../model/BeerDTO";
import { HopUsage } from "../../../enums/eHopUsage";
import { HopTimeUnit } from "../../../enums/eHopTimeUnit";
import { hopTimeUnitsByUsage, normalizeHopDto, updateHopUsage, validateHopDto } from "./hopDefaults";
import { createDefaultFermentationSteps, createMashStepId, decoctionRequiresRastError, fixedProcedureTypes, getFermentationStepValidationErrors, isValidExecutionMode, normalizeFermentationStep, normalizeMashPlan, numberMashSteps, positionDecoctionAfterRast } from "./fermentationDefaults";
import { ProcedureType } from "../../../enums/eProcedureType";
import isEqual from "lodash/isEqual";

import {RestExecutionMode} from "../../../enums/eRestExecutionMode";
import './BeerForm.css'
import {AdditionalIngredient} from "../../../model/AdditionalIngredient";
import {Malts} from '../../../model/Malt';
import {Hops} from '../../../model/Hops';
import {Yeasts} from '../../../model/Yeasts';
import ModalDialog, {DialogType} from "../../../components/ModalDialog/ModalDialog";
import { isRequiredPositiveQuantity } from "../../../utils/beerSubmission";
import {IngredientType, RecipeImportRequest, RecipeImportResult} from '../../../model/RecipeImport';
import {RecipeImportDialog} from './RecipeImportDialog/RecipeImportDialog';
import {MaltRepository} from '../../../repositorys/MaltRepository';
import {HopRepository} from '../../../repositorys/HopRepository';
import {YeastRepository} from '../../../repositorys/YeastRepository';
import {AdditionalIngredientRepository} from '../../../repositorys/AdditionalIngredientRepository';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SaveIcon from '@mui/icons-material/Save';
import HourglassTopIcon from '@mui/icons-material/HourglassTop';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import WaterDropOutlinedIcon from '@mui/icons-material/WaterDropOutlined';
import TimelineOutlinedIcon from '@mui/icons-material/TimelineOutlined';
import GrainIcon from '@mui/icons-material/Grain';
import LocalFloristOutlinedIcon from '@mui/icons-material/LocalFloristOutlined';
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined';
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined';
import AddIcon from '@mui/icons-material/Add';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import UndoIcon from '@mui/icons-material/Undo';
import DeviceThermostatIcon from '@mui/icons-material/DeviceThermostat';
import {PageHeader} from '../../../components/PageLayout/PageLayout';
import {CONTACT_TIME_UNITS, TIME_TRIGGER_UNITS, clearRecipeAction, unitLabel, RecipeActionFields, TriggerType, TriggerUnit, TimeUnit, hasRecipeAction, normalizeRecipeAction} from '../../../model/FermentationRecipeAction';

interface BeerFormProps {
    onSubmitBeer: (beer: BeerDTO) => void;
    getMalt: (isFetching: boolean) => void;
    getHop: (isFetching: boolean) => void;
    getYeast: (isFetching: boolean) => void;
    getAdditionalIngredients: (isFetching: boolean) => void;
    saveBeerFormState: (formState: any) => void;
    malts: Malts[];
    hops: Hops[];
    yeasts: Yeasts[];
    additionalIngredients: AdditionalIngredient[];
    isSubmitSuccessful?: boolean;
    messageType?: string;
    message?: string;
    beerFormState?: any;
    beers: Beer[];
    importBeer: (request: RecipeImportRequest) => void;
    importedBeer?: Beer;
    isSavingBeer?: boolean;
    isImportingBeer?: boolean;
    importResult?: RecipeImportResult;
    importError?: string;
}

type BeerFormSection = 'basic' | 'brewing' | 'mash' | 'fermentation' | 'malts' | 'hops' | 'yeast' | 'additional';

const RecipeEditorSectionHeader: React.FC<{icon: React.ReactNode; title: string; id: string; action?: React.ReactNode}> = ({icon, title, id, action}) => (
    <div className="recipe-editor-section-header">
        <div className="recipe-editor-section-title"><span className="recipe-section-icon" aria-hidden="true">{icon}</span><h2 id={id}>{title}</h2></div>
        {action}
    </div>
);

const RecipeEditorColumnHeader: React.FC<{className: string; labels: string[]}> = ({className, labels}) => (
    <div className={`compact-column-header ${className}`} aria-hidden="true">
        {labels.map((label, index) => <span key={`${label}-${index}`}>{label}</span>)}
    </div>
);

const DEFAULT_COOKING_TEMPERATURE = 100;
const DEFAULT_REFERENCE_VOLUME = 10;
const DEFAULT_REFERENCE_BREWHOUSE_EFFICIENCY = 52;

const FermentationActionFields: React.FC<{value: Partial<RecipeActionFields>; onChange: (value: string, field: string) => void}> = ({value, onChange}) => <div className="fermentation-action-fields">
    <label>Trigger<select value={value.triggerType ?? ''} onChange={event => onChange(event.target.value, 'triggerType')}><option value="">Kein Zugabe-Trigger definiert</option><option value={TriggerType.TIME_OFFSET}>Zeit nach Gärbeginn</option><option value={TriggerType.PLATO_THRESHOLD}>Plato-Schwelle</option><option value={TriggerType.MANUAL}>Manuell</option></select></label>
    {value.triggerType === TriggerType.TIME_OFFSET && <><label>Wert<input type="number" min="0" value={value.triggerValue ?? ''} onChange={event => onChange(event.target.value, 'triggerValue')} /></label><label>Einheit<select value={value.triggerUnit ?? TriggerUnit.DAYS} onChange={event => onChange(event.target.value, 'triggerUnit')}>{TIME_TRIGGER_UNITS.map(unit => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}</select></label></>}
    {value.triggerType === TriggerType.PLATO_THRESHOLD && <label>Wert<input type="number" min="0" step="0.1" value={value.triggerValue ?? ''} onChange={event => onChange(event.target.value, 'triggerValue')} /> °P</label>}
    {value.triggerType && <><label>Kontaktzeit (optional)<input type="number" min="0" value={value.contactTime ?? ''} onChange={event => onChange(event.target.value, 'contactTime')} /></label><label>Kontaktzeit-Einheit<select value={value.contactTimeUnit ?? TimeUnit.DAYS} onChange={event => onChange(event.target.value, 'contactTimeUnit')}>{CONTACT_TIME_UNITS.map(unit => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}</select></label></>}
</div>;

interface BeerFormState {
    id: string;
    name: string;
    type: string;
    color: string;
    alcohol: number;
    originalwort: number;
    bitterness: number;
    description: string;
    rating: number;
    mashVolume: number;
    spargeVolume: number;
    referenceVolume?: number;
    referenceBrewhouseEfficiency?: number;
    cookingTime: number;
    cookingTemperatur: number;
    fermentationTemperature?: number | string;
    fermentationDurationDays?: number | string;
    diacetylRestEnabled: boolean;
    diacetylRestTemperature?: number | string;
    diacetylRestDurationDays?: number | string;
    diacetylRestRemoved: boolean;
    coldCrashEnabled: boolean;
    coldCrashTemperature?: number | string;
    coldCrashDurationDays?: number | string;
    coldCrashRemoved: boolean;
    maturationTemperature?: number | string;
    maturationDurationDays?: number | string;
    carbonation?: number | string;
    fermentationSteps: FermentationSteps[];
    maltsDTO: MaltDTO[];
    hopsDTO: HopDTO[];
    yeastsDTO: YeastDTO[];
    additionalIngredientsDTO: AdditionalIngredientDTO[];
    isSubmitSuccessful?: boolean;
    missingMalts?: string[];
    missingHops?: string[];
    missingYeasts?: string[];
    showValidationDialog: boolean;
    validationDialogMessage: string;
    validationErrors: Record<string, string>;
    expandedSections: Record<BeerFormSection, boolean>;
    activeSection: BeerFormSection;
    showImportDialog: boolean;
}

export class BeerForm extends React.Component<BeerFormProps, BeerFormState> {
    private fixedTypes: readonly string[] = fixedProcedureTypes;
    constructor(props: BeerFormProps) {

        super(props);


        const defaultState = {
            id: '',
            name: '',
            type: '',
            color: '',
            alcohol: 0,
            originalwort: 0,
            bitterness: 0,
            description: '',
            rating: 0,
            mashVolume: 0,
            spargeVolume: 0,
            referenceVolume: DEFAULT_REFERENCE_VOLUME,
            referenceBrewhouseEfficiency: DEFAULT_REFERENCE_BREWHOUSE_EFFICIENCY,
            cookingTime: 0,
            cookingTemperatur: DEFAULT_COOKING_TEMPERATURE,
            fermentationTemperature: '',
            fermentationDurationDays: '',
            diacetylRestEnabled: false,
            diacetylRestTemperature: '',
            diacetylRestDurationDays: '',
            diacetylRestRemoved: false,
            coldCrashEnabled: false,
            coldCrashTemperature: '',
            coldCrashDurationDays: '',
            coldCrashRemoved: false,
            maturationTemperature: '',
            maturationDurationDays: '',
            carbonation: '',
            fermentationSteps: createDefaultFermentationSteps(),
            maltsDTO: [{ id: '', quantity: undefined as any }],
            hopsDTO: [{ id: '', quantity: undefined as any, usage: HopUsage.BOIL }],
            yeastsDTO: [{ id: '', quantity: undefined as any }],
            additionalIngredientsDTO: [],
            isSubmitSuccessful: undefined,
            showValidationDialog: false,
            validationDialogMessage: '',
            validationErrors: {},
            showImportDialog: false,
            activeSection: 'basic',
            expandedSections: {
                basic: true,
                brewing: true,
                mash: false,
                fermentation: false,
                malts: false,
                hops: false,
                yeast: false,
                additional: false,
            },
        };

        // Wenn ein gespeicherter Formularstatus existiert, verwenden wir diesen, ansonsten den Standardstatus.
        const fermentationSteps = props.beerFormState?.fermentationSteps
            ? normalizeMashPlan(props.beerFormState.fermentationSteps)
            : defaultState.fermentationSteps;
        const saved = props.beerFormState || {};
        this.state = {
            ...defaultState,
            ...saved,
            isSubmitSuccessful: props.isSubmitSuccessful,
            hopsDTO: (saved.hopsDTO ?? defaultState.hopsDTO).map((hop: HopDTO) => normalizeHopDto(hop)),
            additionalIngredientsDTO: (saved.additionalIngredientsDTO ?? defaultState.additionalIngredientsDTO).map((ingredient: AdditionalIngredientDTO) => this.normalizeAdditionalIngredient(ingredient)),
            fermentationSteps,
            validationErrors: {
                ...(props.beerFormState?.validationErrors || {}),
                ...getFermentationStepValidationErrors(fermentationSteps),
            },
            expandedSections: props.beerFormState?.expandedSections || defaultState.expandedSections,
        };
    }

    handleChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        this.setState({[name]: value} as unknown as Pick<BeerFormState, keyof BeerFormState>);
    };

    handleOptionalFermentationPhase = (phase: 'diacetylRest' | 'coldCrash', enabled: boolean) => {
        const enabledKey = `${phase}Enabled` as 'diacetylRestEnabled' | 'coldCrashEnabled';
        const removedKey = `${phase}Removed` as 'diacetylRestRemoved' | 'coldCrashRemoved';
        const temperatureKey = `${phase}Temperature` as 'diacetylRestTemperature' | 'coldCrashTemperature';
        const durationKey = `${phase}DurationDays` as 'diacetylRestDurationDays' | 'coldCrashDurationDays';
        this.setState((previous) => ({
            [enabledKey]: enabled,
            [removedKey]: enabled ? false : Boolean(previous.id) && (previous[enabledKey] || previous[temperatureKey] !== ''),
            ...(!enabled ? {[temperatureKey]: '', [durationKey]: ''} : {}),
        } as unknown as Pick<BeerFormState, keyof BeerFormState>));
    };

    componentDidMount() {
        const {getMalt, getHop, getYeast, getAdditionalIngredients} = this.props;
        getMalt(true);
        getHop(true);
        getYeast(true);
        getAdditionalIngredients(true);
    }

    createImportMasterData = async (type: IngredientType, values: Record<string, string | number>) => {
        if (type === 'MALT') {
            const created = await MaltRepository.submitMalt(values as any); this.props.getMalt(true); return created;
        }
        if (type === 'HOP') {
            const created = await HopRepository.submitHop(values as any); this.props.getHop(true); return created;
        }
        if (type === 'YEAST') {
            const created = await YeastRepository.submitYeast(values as any); this.props.getYeast(true); return created;
        }
        const created = await AdditionalIngredientRepository.submitAdditionalIngredient(values as any);
        this.props.getAdditionalIngredients(true);
        return created;
    };

    componentDidUpdate(prevProps: Readonly<BeerFormProps>, prevState: Readonly<BeerFormState>, snapshot?: any) {
        const {isSubmitSuccessful, importedBeer} = this.props;
        if (!isEqual(isSubmitSuccessful, prevProps.isSubmitSuccessful)) {
            this.setState({isSubmitSuccessful});
        }

        // Wenn importedBeer gesetzt ist und sich geändert hat, Formular mit importierten Daten füllen
        if (importedBeer && importedBeer !== prevProps.importedBeer) {
            this.setState({
                showImportDialog: false,
                id: importedBeer.id || '',
                name: importedBeer.name || '',
                type: importedBeer.type || '',
                color: importedBeer.color || '',
                alcohol: importedBeer.alcohol || 0,
                originalwort: importedBeer.originalwort || 0,
                bitterness: importedBeer.bitterness || 0,
                description: importedBeer.description || '',
                rating: importedBeer.rating || 0,
                mashVolume: importedBeer.mashVolume || 0,
                spargeVolume: importedBeer.spargeVolume || 0,
                // Never relabel an import as a 10-l recipe when its source basis is unknown.
                referenceVolume: importedBeer.referenceVolume,
                referenceBrewhouseEfficiency: importedBeer.referenceBrewhouseEfficiency,
                cookingTime: importedBeer.cookingTime || 0,
                cookingTemperatur: importedBeer.cookingTemperatur || 0,
                fermentationTemperature: importedBeer.fermentationMaturation?.fermentationTemperature ?? '',
                fermentationDurationDays: importedBeer.fermentationMaturation?.fermentationDurationDays ?? '',
                diacetylRestEnabled: importedBeer.fermentationMaturation?.diacetylRestTemperature != null,
                diacetylRestTemperature: importedBeer.fermentationMaturation?.diacetylRestTemperature ?? '',
                diacetylRestDurationDays: importedBeer.fermentationMaturation?.diacetylRestDurationDays ?? '',
                diacetylRestRemoved: false,
                coldCrashEnabled: importedBeer.fermentationMaturation?.coldCrashTemperature != null,
                coldCrashTemperature: importedBeer.fermentationMaturation?.coldCrashTemperature ?? '',
                coldCrashDurationDays: importedBeer.fermentationMaturation?.coldCrashDurationDays ?? '',
                coldCrashRemoved: false,
                maturationTemperature: importedBeer.fermentationMaturation?.maturationTemperature ?? '',
                maturationDurationDays: importedBeer.fermentationMaturation?.maturationDurationDays ?? '',
                carbonation: importedBeer.fermentationMaturation?.carbonation ?? '',
                // Mash-plan normalization is independent of the BRAUHAUS v2 Recipe Action contract.
                fermentationSteps: normalizeMashPlan(importedBeer.fermentation || []),
                maltsDTO: importedBeer.malts ? importedBeer.malts.map(m => ({ id: m.id, quantity: m.quantity })) : [],
                // BRAUHAUS v2 hop data is consumed without recipe-action fallback.
                hopsDTO: importedBeer.wortBoiling && importedBeer.wortBoiling.hops ? importedBeer.wortBoiling.hops.map(aHop => normalizeHopDto(aHop)) : [],
                yeastsDTO: importedBeer.fermentationMaturation && importedBeer.fermentationMaturation.yeast ? importedBeer.fermentationMaturation.yeast.map(y => ({ id: y.id, quantity: y.quantity })) : [],
                // Additional ingredients are optional in the BRAUHAUS v2 recipe response.
                additionalIngredientsDTO: importedBeer.additionalIngredients ? importedBeer.additionalIngredients.map(aIngredient => this.normalizeAdditionalIngredient(aIngredient)) : [],
                isSubmitSuccessful: undefined,
            }, () => {
                this.updateFermentationStepValidationErrors(this.state.fermentationSteps);
            });
        }

        if (!isEqual(this.state, prevState)) {
            this.props.saveBeerFormState(this.state);
        }

        if (this.props.beerFormState?.id && this.props.beerFormState.id !== prevProps.beerFormState?.id && this.props.beerFormState.id !== this.state.id) {
            this.setState({id: this.props.beerFormState.id});
        }
    }

    handleFermentationStepChange = (value: string, name: string, index: number) => {
       const currentStep = this.state.fermentationSteps[index];
       if (name === 'procedureType' && value === ProcedureType.DECOCTION && currentStep.stepId
           && this.state.fermentationSteps.some((step) => step.procedureType === ProcedureType.DECOCTION && step.relatedRastId === currentStep.stepId)) {
           this.openValidationDialog('Dieser Rast sind noch Dekoktionen zugeordnet. Bitte ändere zuerst deren Zuordnung.');
           return;
       }
       this.setState((prevState) => {
          const fermentationSteps = [...prevState.fermentationSteps];
          const step = fermentationSteps[index];
          if (name === "procedureType") {
              if (value === ProcedureType.DECOCTION) {
                  fermentationSteps[index] = {stepId: step.stepId || createMashStepId(), type: 'Dekoktion', procedureType: ProcedureType.DECOCTION, executionMode: RestExecutionMode.CONFIRMATION_HOLD};
              } else {
                  fermentationSteps[index] = {stepId: step.stepId || createMashStepId(), type: step.type, procedureType: ProcedureType.RAST, executionMode: RestExecutionMode.TIMED, temperature: 1, time: 1};
              }
              return {fermentationSteps: numberMashSteps(fermentationSteps)};
          }
          if (name === 'relatedRastId') {
              step.relatedRastId = value || undefined;
              return {fermentationSteps: positionDecoctionAfterRast(fermentationSteps, step.stepId!)};
          }
          if (name === "executionMode") {
              step.executionMode = value as RestExecutionMode;
              if (step.executionMode === RestExecutionMode.CONFIRMATION_HOLD) {
                  delete step.time;
              } else if (step.time === undefined) {
                  step.time = 1;
              }
          } else if (name === "temperature" || name === "time") {
              const parsed = Number(value);
              // @ts-ignore
              step[name] = isNaN(parsed) ? undefined : parsed;
          } else {
              // @ts-ignore
              step[name] = value;
          }
          return { fermentationSteps };
       }, () => {
            this.updateFermentationStepValidationErrors(this.state.fermentationSteps);
       });
    };

    getExecutionMode = (step: FermentationSteps) => normalizeFermentationStep(step).executionMode ?? RestExecutionMode.TIMED;

    validateFermentationSteps = (steps: FermentationSteps[]) => {
        for (const step of steps) {
            const isFixed = this.fixedTypes.includes(step.type);
            if (step.type === 'Einmaischen' || step.type === 'Abmaischen') {
                if (step.temperature === undefined || Number(step.temperature) <= 0) return false;
                continue;
            }
            if (isFixed) continue;
            const mode = this.getExecutionMode(step);
            const procedureType = normalizeFermentationStep(step).procedureType;
            // Unbekannte Modi aus Importen nicht stillschweigend akzeptieren.
            if (!isValidExecutionMode(mode)) return false;
            if (procedureType === ProcedureType.DECOCTION) continue;
            if (step.temperature === undefined || Number(step.temperature) <= 0) return false;
            if (mode === RestExecutionMode.TIMED && (step.time === undefined || Number(step.time) <= 0)) return false;
        }
        return Object.keys(getFermentationStepValidationErrors(steps)).length === 0;
    };

    updateFermentationStepValidationErrors = (steps: FermentationSteps[]) => {
        const stepErrors = getFermentationStepValidationErrors(steps);
        this.setState((prevState) => {
            const validationErrors = Object.fromEntries(
                Object.entries(prevState.validationErrors).filter(([key]) => !key.startsWith('fermentationSteps.'))
            );
            return {validationErrors: {...validationErrors, ...stepErrors}};
        });
    };

    handleMaltChange = (value: string, name: string, index: number) => {
        this.setState((prevState) => {
            const maltsDTO = [...prevState.maltsDTO];
            const step = maltsDTO[index];
            // @ts-ignore
            step[name] = value;
            return { maltsDTO };
        });
    }

    handleHopChange = (aValue: string, aName: string, aIndex: number) => {
        this.setState((prevState) => {
            const hopsDTO = [...prevState.hopsDTO];
            const step = hopsDTO[aIndex];

            if (aName === "usage") {
                hopsDTO[aIndex] = updateHopUsage(step, aValue as HopUsage);
            } else if (["quantity", "additionTime", "triggerValue", "contactTime"].includes(aName)) {
                // usage/timeUnit wird getrennt geführt; Zeit darf nicht als DRY_HOP-Marker missbraucht werden.
                const parsed = Number(aValue);
                // @ts-ignore
                step[aName] = aValue === '' ? undefined : (isNaN(parsed) ? aValue : parsed);
                if (aName === 'contactTime') step.contactTimeUnit = aValue === '' ? undefined : step.contactTimeUnit ?? TimeUnit.DAYS;
            } else if (aName === "timeUnit") {
                step.timeUnit = aValue === '' ? undefined : aValue as HopTimeUnit;
            } else if (aName === 'triggerType') {
                hopsDTO[aIndex] = aValue === '' ? clearRecipeAction(step) : normalizeRecipeAction({...step, triggerType: aValue as TriggerType});
            } else if (aName === 'triggerUnit' || aName === 'contactTimeUnit') {
                (step as any)[aName] = aValue as TriggerUnit | TimeUnit;
            } else {
                // @ts-ignore
                step[aName] = aValue;
            }

            return { hopsDTO };
        });
    }

    handleYeastChange = (value: string, name: string, index: number) => {
        this.setState((prevState) => {
            const yeastsDTO = [...prevState.yeastsDTO];
            const step = yeastsDTO[index];
            // @ts-ignore
            step[name] = value;
            return { yeastsDTO };
        });
    }

    normalizeAdditionalIngredient = (aIngredient: AdditionalIngredientDTO): AdditionalIngredientDTO => {
        const phase = Object.values(AdditionalIngredientPhase).includes(aIngredient.phase)
            ? aIngredient.phase
            : AdditionalIngredientPhase.MATURATION;
        const action = normalizeRecipeAction(aIngredient);
        const normalized: AdditionalIngredientDTO = {
            ...action,
            id: aIngredient.id,
            quantity: Number(aIngredient.quantity ?? 0),
            unit: aIngredient.unit ?? 'g',
            phase,
            additionTime: phase === AdditionalIngredientPhase.FERMENTATION ? undefined : (aIngredient.additionTime == null ? undefined : Number(aIngredient.additionTime)),
            timeUnit: phase === AdditionalIngredientPhase.FERMENTATION ? undefined : (Object.values(AdditionalIngredientTimeUnit).includes(aIngredient.timeUnit as AdditionalIngredientTimeUnit)
                ? aIngredient.timeUnit
                : AdditionalIngredientTimeUnit.DAYS),
            note: aIngredient.note ?? '',
        };
        if (phase === AdditionalIngredientPhase.FERMENTATION) {
            delete normalized.additionTime;
            delete normalized.timeUnit;
            return normalized;
        }
        return clearRecipeAction(normalized);
    };

    handleAdditionalIngredientChange = (aValue: string, aName: string, aIndex: number) => {
        this.setState((prevState) => {
            const additionalIngredientsDTO = [...prevState.additionalIngredientsDTO];
            const aStep = additionalIngredientsDTO[aIndex];

            if (["quantity", "additionTime", "triggerValue", "contactTime"].includes(aName)) {
                const aParsed = Number(aValue);
                // time ist optional; leeres Feld bleibt undefined statt 0 als Marker.
                // @ts-ignore
                aStep[aName] = aValue === '' ? undefined : (isNaN(aParsed) ? aValue : aParsed);
                if (aName === 'contactTime') aStep.contactTimeUnit = aValue === '' ? undefined : aStep.contactTimeUnit ?? TimeUnit.DAYS;
            } else if (aName === "phase") {
                aStep.phase = aValue as AdditionalIngredientPhase;
                if (aStep.phase === AdditionalIngredientPhase.FERMENTATION) {
                    delete aStep.additionTime;
                    delete aStep.timeUnit;
                } else additionalIngredientsDTO[aIndex] = clearRecipeAction(aStep);
            } else if (aName === "timeUnit") {
                aStep.timeUnit = aValue as AdditionalIngredientTimeUnit;
            } else if (aName === 'triggerType') {
                additionalIngredientsDTO[aIndex] = aValue === '' ? clearRecipeAction(aStep) : normalizeRecipeAction({...aStep, triggerType: aValue as TriggerType});
            } else if (aName === 'triggerUnit' || aName === 'contactTimeUnit') {
                (aStep as any)[aName] = aValue as TriggerUnit | TimeUnit;
            } else if (aName === "id") {
                aStep.id = aValue;
            } else {
                // @ts-ignore
                aStep[aName] = aValue;
            }

            return { additionalIngredientsDTO };
        });
    }

    validateAdditionalIngredients = (aIngredients: AdditionalIngredientDTO[]): boolean => {
        for (const aIngredient of aIngredients) {
            const aHasId = aIngredient.id !== undefined && aIngredient.id !== null && String(aIngredient.id) !== '';
            if (!aHasId) return false;
            if (!this.isValidQuantity(aIngredient.quantity)) return false;
            if (!aIngredient.unit || aIngredient.unit.trim().length === 0) return false;
            if (!Object.values(AdditionalIngredientPhase).includes(aIngredient.phase)) return false;
            if (aIngredient.additionTime !== undefined && !(Number(aIngredient.additionTime) > 0)) return false;
            if (aIngredient.timeUnit !== undefined && !Object.values(AdditionalIngredientTimeUnit).includes(aIngredient.timeUnit)) return false;
            if (aIngredient.phase === AdditionalIngredientPhase.FERMENTATION && !hasRecipeAction(aIngredient)) return false;
        }
        return true;
    }

    isValidQuantity = (aValue: unknown): boolean => {
        return isRequiredPositiveQuantity(aValue);
    };

    validateIngredientQuantities = () => {
        const validationErrors: Record<string, string> = {};
        const quantityError = 'Bitte eine gültige Menge größer als 0 eingeben.';

        this.state.maltsDTO.forEach((malt, index) => {
            if (!this.isValidQuantity(malt.quantity)) validationErrors[`maltsDTO.${index}.quantity`] = quantityError;
        });
        this.state.hopsDTO.forEach((hop, index) => {
            if (!this.isValidQuantity(hop.quantity)) validationErrors[`hopsDTO.${index}.quantity`] = quantityError;
        });
        this.state.yeastsDTO.forEach((yeast, index) => {
            if (!this.isValidQuantity(yeast.quantity)) validationErrors[`yeastsDTO.${index}.quantity`] = quantityError;
        });
        this.state.additionalIngredientsDTO.forEach((ingredient, index) => {
            if (!this.isValidQuantity(ingredient.quantity)) validationErrors[`additionalIngredientsDTO.${index}.quantity`] = quantityError;
        });

        const expandedSections = { ...this.state.expandedSections };
        if (Object.keys(validationErrors).some((key) => key.startsWith('maltsDTO.'))) expandedSections.malts = true;
        if (Object.keys(validationErrors).some((key) => key.startsWith('hopsDTO.'))) expandedSections.hops = true;
        if (Object.keys(validationErrors).some((key) => key.startsWith('yeastsDTO.'))) expandedSections.yeast = true;
        if (Object.keys(validationErrors).some((key) => key.startsWith('additionalIngredientsDTO.'))) expandedSections.additional = true;
        this.setState({validationErrors, expandedSections});
        return validationErrors;
    };

    renderFieldError = (aKey: string) => {
        const error = this.state.validationErrors[aKey];
        return error ? <div role="alert" className="field-error">{error}</div> : null;
    };



    validateRequiredRecipeFields = () => {
        const validationErrors: Record<string, string> = {};
        const requiredTextError = 'Bitte ausfüllen.';
        const requiredNumberError = 'Bitte einen gültigen Wert größer als 0 eingeben.';

        if (!this.state.name.trim()) validationErrors.name = requiredTextError;
        if (!this.state.type.trim()) validationErrors.type = requiredTextError;

        ['bitterness', 'alcohol', 'originalwort', 'mashVolume', 'spargeVolume', 'cookingTime', 'cookingTemperatur'].forEach((field) => {
            const value = this.state[field as keyof BeerFormState];
            const parsed = Number(value);
            if (!Number.isFinite(parsed) || parsed <= 0) {
                validationErrors[field] = requiredNumberError;
            }
        });

        const expandedSections = { ...this.state.expandedSections };
        if (validationErrors.name || validationErrors.type) expandedSections.basic = true;
        if (validationErrors.bitterness || validationErrors.alcohol || validationErrors.originalwort) expandedSections.basic = true;
        if (validationErrors.mashVolume || validationErrors.spargeVolume) expandedSections.brewing = true;
        if (validationErrors.cookingTime || validationErrors.cookingTemperatur) expandedSections.mash = true;

        this.setState((prevState) => ({validationErrors: {...prevState.validationErrors, ...validationErrors}, expandedSections}));
        return validationErrors;
    };

    renderInputError = (aKey: string) => this.renderFieldError(aKey);

    handleSubmit = (e: FormEvent) => {
        const {malts,hops,yeasts, isSavingBeer} = this.props;
        e.preventDefault();
        if (isSavingBeer) return;
        const {
            id,
            name,
            type,
            color,
            alcohol,
            originalwort,
            bitterness,
            description,
            rating,
            mashVolume,
            spargeVolume,
            referenceVolume,
            referenceBrewhouseEfficiency,
            cookingTime,
            cookingTemperatur,
            fermentationTemperature,
            fermentationDurationDays,
            diacetylRestEnabled,
            diacetylRestTemperature,
            diacetylRestDurationDays,
            diacetylRestRemoved,
            coldCrashEnabled,
            coldCrashTemperature,
            coldCrashDurationDays,
            coldCrashRemoved,
            maturationTemperature,
            maturationDurationDays,
            carbonation,
            fermentationSteps,
            maltsDTO,
            hopsDTO,
            yeastsDTO,
            additionalIngredientsDTO,
        } = this.state;
        const quantityValidationErrors = this.validateIngredientQuantities();
        const requiredValidationErrors = this.validateRequiredRecipeFields();
        if (Object.keys(requiredValidationErrors).length > 0) {
            this.openValidationDialog('Bitte korrigiere die markierten Pflichtfelder.');
            return;
        }
        if (Object.keys(quantityValidationErrors).length > 0) {
            this.openValidationDialog('Bitte korrigiere die markierten Mengenfelder. Mengen sind erforderlich und müssen größer als 0 sein.');
            return;
        }
        if (!this.validateFermentationSteps(fermentationSteps)) {
            const orderErrors = getFermentationStepValidationErrors(fermentationSteps);
            this.setState((prevState) => ({
                validationErrors: {...prevState.validationErrors, ...orderErrors},
                expandedSections: {...prevState.expandedSections, mash: true},
            }));
            this.openValidationDialog(Object.keys(orderErrors).length > 0
                ? `Bitte prüfe den Brauprozess: ${decoctionRequiresRastError}`
                : 'Bitte prüfe den Brauprozess: Zeitgesteuerte Rasten benötigen Zeit > 0, Halte-Rasten nur Temperatur.');
            return;
        }
        const normalizedFermentationSteps = numberMashSteps(fermentationSteps).map((step) => {
            if (step.type === 'Kochen') return {...step, temperature: Number(cookingTemperatur), time: Number(cookingTime)};
            return this.fixedTypes.includes(step.type) ? step : normalizeFermentationStep(step);
        });

        const missing = (items: Array<{id: string | number}>, masters: Array<{id: string | number}>) =>
            items.filter(item => !masters.some(master => String(master.id) === String(item.id)));
        const missingMalts = missing(maltsDTO, malts);
        const normalizedHops = hopsDTO.map(normalizeHopDto);
        const missingHops = missing(normalizedHops, hops);
        const missingYeasts = missing(yeastsDTO, yeasts);
        const missingAdditional = missing(additionalIngredientsDTO, this.props.additionalIngredients);
        if (missingMalts.length || missingHops.length || missingYeasts.length || missingAdditional.length) {
            this.openValidationDialog('Mindestens eine Rezeptzutat ist nicht mehr in den Stammdaten vorhanden. Bitte ordne alle als unbekannt markierten Zutaten neu zu.');
            return;
        }
        const malts_DTO: MaltDTO[] = maltsDTO.map(malt => ({id: malt.id, quantity: Number(malt.quantity)}));
        if (!normalizedHops.every(validateHopDto)) {
            this.openValidationDialog('Bitte prüfe die Hopfengaben. Die Menge muss größer als 0 sein. Eine Zeitangabe ist optional; wenn eine Zeit angegeben wird, muss auch eine Einheit gewählt sein.');
            return;
        }
        const hops_DTO: HopDTO[] = normalizedHops.map(hop => ({...hop, id: hop.id, quantity: Number(hop.quantity)}));
        const yeasts_DTO: YeastDTO[] = yeastsDTO.map(yeast => ({id: yeast.id, quantity: Number(yeast.quantity)}));

        const fermentationValidationErrors: Record<string, string> = {};
        const validateOptionalPhase = (enabled: boolean, temperature: number | string | undefined, duration: number | string | undefined, prefix: string) => {
            if (!enabled) return;
            if (temperature === '' || temperature === undefined || !Number.isFinite(Number(temperature)) || Number(temperature) < -273.15) fermentationValidationErrors[`${prefix}Temperature`] = 'Bitte eine gültige Solltemperatur eingeben.';
            if (duration !== '' && duration !== undefined && (!Number.isFinite(Number(duration)) || Number(duration) < 0)) fermentationValidationErrors[`${prefix}DurationDays`] = 'Bitte eine Dauer ab 0 Tagen eingeben.';
        };
        validateOptionalPhase(diacetylRestEnabled, diacetylRestTemperature, diacetylRestDurationDays, 'diacetylRest');
        validateOptionalPhase(coldCrashEnabled, coldCrashTemperature, coldCrashDurationDays, 'coldCrash');
        if (Object.keys(fermentationValidationErrors).length > 0) {
            this.setState(previous => ({validationErrors: {...previous.validationErrors, ...fermentationValidationErrors}, activeSection: 'fermentation'}));
            this.openValidationDialog('Bitte korrigiere die markierten Vorgaben für Gärung und Reifung.');
            return;
        }

        const fermentationMaturation: FermentationMaturationDTO = {yeast: yeasts_DTO};
        const assignOptionalNumber = (field: keyof FermentationMaturationDTO, value: number | string | undefined) => {
            if (value !== '' && value !== undefined && Number.isFinite(Number(value))) (fermentationMaturation as any)[field] = Number(value);
        };
        assignOptionalNumber('fermentationTemperature', fermentationTemperature);
        assignOptionalNumber('fermentationDurationDays', fermentationDurationDays);
        assignOptionalNumber('maturationTemperature', maturationTemperature);
        assignOptionalNumber('maturationDurationDays', maturationDurationDays);
        assignOptionalNumber('carbonation', carbonation);
        if (diacetylRestEnabled) {
            fermentationMaturation.diacetylRestTemperature = Number(diacetylRestTemperature);
            assignOptionalNumber('diacetylRestDurationDays', diacetylRestDurationDays);
        } else if (diacetylRestRemoved) fermentationMaturation.diacetylRestTemperature = null;
        if (coldCrashEnabled) {
            fermentationMaturation.coldCrashTemperature = Number(coldCrashTemperature);
            assignOptionalNumber('coldCrashDurationDays', coldCrashDurationDays);
        } else if (coldCrashRemoved) fermentationMaturation.coldCrashTemperature = null;

        if (!this.validateAdditionalIngredients(additionalIngredientsDTO)) {
            this.openValidationDialog('Bitte prüfe weitere Zutaten: Zutat (ID/Name), Menge > 0, Einheit und gültige Phase sind erforderlich. Zeit darf nur > 0 gesetzt werden.');
            return;
        }

        const beer: BeerDTO = {
            id,
            name,
            type,
            color,
            alcohol: Number(alcohol),
            originalwort: Number(originalwort),
            bitterness: Number(bitterness),
            description,
            rating,
            mashVolume: Number(mashVolume),
            spargeVolume: Number(spargeVolume),
            referenceVolume,
            referenceBrewhouseEfficiency,
            fermentationSteps: normalizedFermentationSteps,
            cookingTime: Number(cookingTime),
            cookingTemperatur,
            malts: malts_DTO,
            wortBoiling: { totalTime: 0, hops: hops_DTO },
            fermentationMaturation,
            // additionalIngredients wird 1:1 aus dem Rezepteditor übernommen, damit Import/Load/Save verlustfrei bleibt.
            additionalIngredients: additionalIngredientsDTO
                .map((aIngredient) => ({...this.normalizeAdditionalIngredient(aIngredient), quantity: Number(aIngredient.quantity)}))
        };

        this.props.onSubmitBeer(beer);
    };

    openValidationDialog = (message: string) => {
        this.setState({showValidationDialog: true, validationDialogMessage: message});
    };

    closeValidationDialog = () => {
        this.setState({showValidationDialog: false, validationDialogMessage: ''});
    };

    resetForm = () => {
        this.setState({
            name: '',
            id: '',
            type: '',
            color: '',
            alcohol: 0,
            originalwort: 0,
            bitterness: 0,
            description: '',
            rating: 0,
            mashVolume: 0,
            spargeVolume: 0,
            referenceVolume: DEFAULT_REFERENCE_VOLUME,
            referenceBrewhouseEfficiency: DEFAULT_REFERENCE_BREWHOUSE_EFFICIENCY,
            cookingTime: 0,
            cookingTemperatur: DEFAULT_COOKING_TEMPERATURE,
            fermentationTemperature: '',
            fermentationDurationDays: '',
            diacetylRestEnabled: false,
            diacetylRestTemperature: '',
            diacetylRestDurationDays: '',
            diacetylRestRemoved: false,
            coldCrashEnabled: false,
            coldCrashTemperature: '',
            coldCrashDurationDays: '',
            coldCrashRemoved: false,
            maturationTemperature: '',
            maturationDurationDays: '',
            carbonation: '',
            fermentationSteps: createDefaultFermentationSteps(),
            maltsDTO: [],
            hopsDTO: [],
            yeastsDTO: [],
            additionalIngredientsDTO: [],
            validationErrors: {},
            expandedSections: {
                basic: true,
                brewing: true,
                mash: false,
                fermentation: false,
                malts: false,
                hops: false,
                yeast: false,
                additional: false,
            },
        });
    };

    cancelOrResetForm = () => {
        const selectedBeer = this.props.beers.find((beer) => String(beer.id) === String(this.state.id));
        if (!selectedBeer) {
            this.resetForm();
            return;
        }

        this.setState({
            id: selectedBeer.id || '',
            name: selectedBeer.name || '',
            type: selectedBeer.type || '',
            color: selectedBeer.color || '',
            alcohol: selectedBeer.alcohol || 0,
            originalwort: selectedBeer.originalwort || 0,
            bitterness: selectedBeer.bitterness || 0,
            description: selectedBeer.description || '',
            rating: selectedBeer.rating || 0,
            mashVolume: selectedBeer.mashVolume || 0,
            spargeVolume: selectedBeer.spargeVolume || 0,
            referenceVolume: selectedBeer.referenceVolume,
            referenceBrewhouseEfficiency: selectedBeer.referenceBrewhouseEfficiency,
            cookingTime: selectedBeer.cookingTime || 0,
            cookingTemperatur: selectedBeer.cookingTemperatur || 0,
            fermentationTemperature: selectedBeer.fermentationMaturation?.fermentationTemperature ?? '',
            fermentationDurationDays: selectedBeer.fermentationMaturation?.fermentationDurationDays ?? '',
            diacetylRestEnabled: selectedBeer.fermentationMaturation?.diacetylRestTemperature != null,
            diacetylRestTemperature: selectedBeer.fermentationMaturation?.diacetylRestTemperature ?? '',
            diacetylRestDurationDays: selectedBeer.fermentationMaturation?.diacetylRestDurationDays ?? '',
            diacetylRestRemoved: false,
            coldCrashEnabled: selectedBeer.fermentationMaturation?.coldCrashTemperature != null,
            coldCrashTemperature: selectedBeer.fermentationMaturation?.coldCrashTemperature ?? '',
            coldCrashDurationDays: selectedBeer.fermentationMaturation?.coldCrashDurationDays ?? '',
            coldCrashRemoved: false,
            maturationTemperature: selectedBeer.fermentationMaturation?.maturationTemperature ?? '',
            maturationDurationDays: selectedBeer.fermentationMaturation?.maturationDurationDays ?? '',
            carbonation: selectedBeer.fermentationMaturation?.carbonation ?? '',
            fermentationSteps: normalizeMashPlan(selectedBeer.fermentation || []),
            maltsDTO: selectedBeer.malts.map((malt) => ({id: malt.id, quantity: malt.quantity})),
            hopsDTO: selectedBeer.wortBoiling?.hops.map((hop) => normalizeHopDto(hop)) || [],
            yeastsDTO: selectedBeer.fermentationMaturation?.yeast.map((yeast) => ({id: yeast.id, quantity: yeast.quantity})) || [],
            additionalIngredientsDTO: selectedBeer.additionalIngredients?.map((ingredient) => this.normalizeAdditionalIngredient(ingredient)) || [],
            validationErrors: {},
        }, () => {
            this.updateFermentationStepValidationErrors(this.state.fermentationSteps);
        });
    };

    addFermentationStep = () => {
        this.setState((prevState) => {
            const rastCount = prevState.fermentationSteps.filter((s) => !this.fixedTypes.includes(s.type) && normalizeFermentationStep(s).procedureType === ProcedureType.RAST).length + 1;
            return {
                fermentationSteps: [
                    ...prevState.fermentationSteps,
                    { stepId: createMashStepId(), type: `Rast ${rastCount}`, temperature: 0, time: 1, executionMode: RestExecutionMode.TIMED, procedureType: ProcedureType.RAST }
                ],
            };
        });
    };

    addMalts = () => {
        this.setState((prevState) => ({
            maltsDTO: [...prevState.maltsDTO, { id: '', quantity: undefined as any }],
        }));
    }

    addHops = () => {
        this.setState((prevState) => ({
            hopsDTO: [...prevState.hopsDTO, { id: '', quantity: undefined as any, usage: HopUsage.BOIL }],
        }));
    }

    addYeast = () => {
        this.setState((prevState) => ({
            yeastsDTO: [...prevState.yeastsDTO, {id: '', quantity: undefined as any}],
        }));
    }

    addAdditionalIngredient = () => {
        this.setState((prevState) => ({
            additionalIngredientsDTO: [...prevState.additionalIngredientsDTO, {
                id: '',
                quantity: undefined as any,
                unit: 'g',
                phase: AdditionalIngredientPhase.MATURATION,
                additionTime: undefined,
                timeUnit: AdditionalIngredientTimeUnit.DAYS,
                note: ''
            }],
        }));
    }

    removeFermentationStep = (index: number) => {
        const step = this.state.fermentationSteps[index];
        if (step.stepId && step.procedureType === ProcedureType.RAST
            && this.state.fermentationSteps.some((candidate) => candidate.procedureType === ProcedureType.DECOCTION && candidate.relatedRastId === step.stepId)) {
            this.openValidationDialog('Dieser Rast sind noch Dekoktionen zugeordnet. Bitte ordne diese zuerst einer anderen Rast zu oder lösche sie.');
            return;
        }
        this.setState((prevState) => {
            const fermentationSteps = [...prevState.fermentationSteps];
            fermentationSteps.splice(index, 1);
            return { fermentationSteps: numberMashSteps(fermentationSteps) };
        }, () => this.updateFermentationStepValidationErrors(this.state.fermentationSteps));
    };

    removeMalts = (index: number) => {
        this.setState((prevState) => {
            const maltsDTO = [...prevState.maltsDTO];
            maltsDTO.splice(index, 1);
            return { maltsDTO };
        });
    }

    removeHops = (index: number) => {
        this.setState((prevState) => {
            const hopsDTO = [...prevState.hopsDTO];
            hopsDTO.splice(index, 1);
            return { hopsDTO };
        });
    }

    removeYeast = (index: number) => {
        this.setState((prevState) => {
            const yeastsDTO = [...prevState.yeastsDTO];
            yeastsDTO.splice(index, 1);
            return { yeastsDTO };
        });
    }

    removeAdditionalIngredient = (aIndex: number) => {
        this.setState((prevState) => {
            const additionalIngredientsDTO = [...prevState.additionalIngredientsDTO];
            additionalIngredientsDTO.splice(aIndex, 1);
            return { additionalIngredientsDTO };
        });
    }

    handleBeerSelect = (e: ChangeEvent<HTMLSelectElement>) => {
        const { beers } = this.props;
        const selectedId = e.target.value;
        if (!selectedId) {
            // Formular leeren
            this.resetForm();
            return;
        }
        const selectedBeer = beers.find(b => String(b.id) === selectedId);
        if (selectedBeer) {
            this.setState({
                id: selectedBeer.id || '',
                name: selectedBeer.name || '',
                type: selectedBeer.type || '',
                color: selectedBeer.color || '',
                alcohol: selectedBeer.alcohol || 0,
                originalwort: selectedBeer.originalwort || 0,
                bitterness: selectedBeer.bitterness || 0,
                description: selectedBeer.description || '',
                rating: selectedBeer.rating || 0,
                mashVolume: selectedBeer.mashVolume || 0,
                spargeVolume: selectedBeer.spargeVolume || 0,
                referenceVolume: selectedBeer.referenceVolume,
                referenceBrewhouseEfficiency: selectedBeer.referenceBrewhouseEfficiency,
                cookingTime: selectedBeer.cookingTime || 0,
                cookingTemperatur: selectedBeer.cookingTemperatur || 0,
                fermentationTemperature: selectedBeer.fermentationMaturation?.fermentationTemperature ?? '',
                fermentationDurationDays: selectedBeer.fermentationMaturation?.fermentationDurationDays ?? '',
                diacetylRestEnabled: selectedBeer.fermentationMaturation?.diacetylRestTemperature != null,
                diacetylRestTemperature: selectedBeer.fermentationMaturation?.diacetylRestTemperature ?? '',
                diacetylRestDurationDays: selectedBeer.fermentationMaturation?.diacetylRestDurationDays ?? '',
                diacetylRestRemoved: false,
                coldCrashEnabled: selectedBeer.fermentationMaturation?.coldCrashTemperature != null,
                coldCrashTemperature: selectedBeer.fermentationMaturation?.coldCrashTemperature ?? '',
                coldCrashDurationDays: selectedBeer.fermentationMaturation?.coldCrashDurationDays ?? '',
                coldCrashRemoved: false,
                maturationTemperature: selectedBeer.fermentationMaturation?.maturationTemperature ?? '',
                maturationDurationDays: selectedBeer.fermentationMaturation?.maturationDurationDays ?? '',
                carbonation: selectedBeer.fermentationMaturation?.carbonation ?? '',
                fermentationSteps: normalizeMashPlan(selectedBeer.fermentation || []),
                maltsDTO: selectedBeer.malts ? selectedBeer.malts.map(m => ({ id: m.id, quantity: m.quantity })) : [],
                // Bestehende Rezepte ohne neue Felder werden im UI als Kochhopfen in Minuten dargestellt.
                hopsDTO: selectedBeer.wortBoiling && selectedBeer.wortBoiling.hops ? selectedBeer.wortBoiling.hops.map(aHop => normalizeHopDto(aHop)) : [],
                yeastsDTO: selectedBeer.fermentationMaturation && selectedBeer.fermentationMaturation.yeast ? selectedBeer.fermentationMaturation.yeast.map(y => ({ id: y.id, quantity: y.quantity })) : [],
                // Für alte DB-Einträge ohne Feld wird bewusst [] gesetzt.
                additionalIngredientsDTO: selectedBeer.additionalIngredients ? selectedBeer.additionalIngredients.map(aIngredient => this.normalizeAdditionalIngredient(aIngredient)) : [],
                isSubmitSuccessful: undefined,
            }, () => {
                this.updateFermentationStepValidationErrors(this.state.fermentationSteps);
            });
        }
    };

    sectionHasError = (section: BeerFormSection): boolean => {
        const errorKeys = Object.keys(this.state.validationErrors);
        if (section === 'malts') return errorKeys.some((key) => key.startsWith('maltsDTO.'));
        if (section === 'hops') return errorKeys.some((key) => key.startsWith('hopsDTO.'));
        if (section === 'yeast') return errorKeys.some((key) => key.startsWith('yeastsDTO.'));
        if (section === 'additional') return errorKeys.some((key) => key.startsWith('additionalIngredientsDTO.'));
        if (section === 'fermentation') return errorKeys.some((key) => key.startsWith('diacetylRest') || key.startsWith('coldCrash') || key.startsWith('fermentation') || key.startsWith('maturation'));
        if (section === 'mash') return errorKeys.some((key) => key.startsWith('fermentationSteps.'));
        return false;
    };

    getImportInfo = (): string => {
        const result = this.props.importResult;
        if (!result) return '';
        return 'Rezept erfolgreich importiert.';
    };

    renderCreateBeerForm() {
        const {maltsDTO, hopsDTO, yeastsDTO, additionalIngredientsDTO, isSubmitSuccessful, name, type, color, alcohol, originalwort, bitterness, description, rating, mashVolume, spargeVolume, fermentationSteps, cookingTime, cookingTemperatur, fermentationTemperature, fermentationDurationDays, diacetylRestEnabled, diacetylRestTemperature, diacetylRestDurationDays, coldCrashEnabled, coldCrashTemperature, coldCrashDurationDays, maturationTemperature, maturationDurationDays, carbonation} = this.state;
        const { malts = [], hops = [], yeasts = [], additionalIngredients = [], beers = [] } = this.props;
        const { missingMalts = [], missingHops = [], missingYeasts = [] } = this.state;

        let info: string = this.getImportInfo();
        if (!info && isEqual(isSubmitSuccessful, true)) {
            info = this.props.message || "Beer saved successfully";
        } else if (!info && isSubmitSuccessful === false) {
            info = this.props.message || "Beer creation failed";
        }

        const basicContent = (
            <div className="recipe-form-card"><div className="beer-form-grid">
                <label>Name:<input type="text" name="name" className="field-name" value={name} onChange={this.handleChange} required={true} maxLength={15} />{this.renderInputError('name')}</label>
                <label>Typ:<input type="text" name="type" className="field-type" value={type} onChange={this.handleChange} required={true} maxLength={10} />{this.renderInputError('type')}</label>
                <label>Farbe:<input type="text" name="color" className="field-color" value={color} onChange={this.handleChange} maxLength={4} /></label>
                <label>Bitterkeit:<input type="number" name="bitterness" className="field-number-small" value={bitterness} min={0} step={0.1} onChange={this.handleChange} required={true} max={99} />{this.renderInputError('bitterness')}</label>
                <label>Alkoholgehalt:<input type="number" name="alcohol" className="field-number-small" value={alcohol} min={0} step={0.1} onChange={this.handleChange} required={true} max={99} />{this.renderInputError('alcohol')}</label>
                <label>Stammwürze:<input type="number" name="originalwort" className="field-number-small" value={originalwort} min={0} step={0.1} onChange={this.handleChange} required={true} max={99} />{this.renderInputError('originalwort')}</label>
                <label>Bewertung:<input type="number" name="rating" className="field-number-small" value={rating} min={0} max={5} onChange={this.handleChange} /></label>
                <label className="full-width">Beschreibung:<textarea name="description" className="beer-description" value={description} onChange={this.handleChange} /></label>
            </div></div>
        );

        const brewingContent = (
            <div className="recipe-form-card recipe-water-card"><div className="beer-form-grid brewing-data-grid">
                <label>Hauptguss<span className="quantity-with-unit"><input type="number" name="mashVolume" className="field-number-small" min={0} value={mashVolume} step={0.1} onChange={this.handleChange} required={true} max={99} /><em>l</em></span>{this.renderInputError('mashVolume')}</label>
                <label>Nachguss<span className="quantity-with-unit"><input type="number" name="spargeVolume" className="field-number-small" min={0} step={0.1} value={spargeVolume} onChange={this.handleChange} required={true} max={99} /><em>l</em></span>{this.renderInputError('spargeVolume')}</label>
            </div></div>
        );

        const fixedSteps = fermentationSteps.map((step, index) => ({step, index})).filter(({step}) => this.fixedTypes.includes(step.type));
        const variableSteps = fermentationSteps.map((step, index) => ({step, index})).filter(({step}) => !this.fixedTypes.includes(step.type));
        const mashContent = (
            <div className="mash-process-content">
                <div className="fixed-step-grid">{fixedSteps.map(({step, index}) => <article key={step.stepId || step.type} className="fixed-step-card">
                    <header><h3>{step.type}</h3></header>
                    <div className={`fixed-step-fields fixed-step-fields--${step.type === 'Kochen' ? 'boil' : 'mash'}`}>
                        <label>Temperatur<span className="quantity-with-unit">{step.type === 'Kochen' ? <input type="number" value={cookingTemperatur} readOnly={true} className="readonly-cooking-temperature" title="Rezeptwert – die Kochphase wird nicht temperaturgeregelt." aria-label="Kochtemperatur im Brauprozess" /> : <input type="number" name="temperature" value={step.temperature ?? ''} onChange={(e) => this.handleFermentationStepChange(e.target.value, e.target.name, index)} required={true} aria-label={`${step.type} Temperatur`} />}<em>°C</em></span></label>
                        {step.type === 'Kochen' && <label>Dauer<span className="quantity-with-unit"><input type="number" name="cookingTime" min={0} max={999} value={cookingTime} onChange={this.handleChange} required={true} aria-label="Kochzeit im Brauprozess" /><em>min</em></span>{this.renderInputError('cookingTime')}</label>}
                    </div>
                </article>)}</div>
                <div className="variable-step-heading"><h3>Rasten &amp; Dekoktionen</h3></div>
                <div className="mash-step-list">{variableSteps.map(({step, index}, variableIndex) => {
                            const executionMode = this.getExecutionMode(step);
                            const procedureType = normalizeFermentationStep(step).procedureType;
                            const procedureTypeErrorKey = `fermentationSteps.${index}.procedureType`;
                            const relatedRastErrorKey = `fermentationSteps.${index}.relatedRastId`;
                            const rastOptions = fermentationSteps.filter((candidate) => !this.fixedTypes.includes(candidate.type) && normalizeFermentationStep(candidate).procedureType === ProcedureType.RAST);
                            return <article key={step.stepId || step.type} className={`mash-step-card compact-row-card ${this.state.validationErrors[procedureTypeErrorKey] || this.state.validationErrors[relatedRastErrorKey] ? 'validation-error-row' : ''}`}>
                                <span className="mash-step-number" aria-label={`Schritt ${variableIndex + 1}`}>{variableIndex + 1}</span>
                                <div className={`mash-step-fields mash-step-fields--${procedureType === ProcedureType.DECOCTION ? 'decoction' : 'rest'}`}>
                                    <label>Typ<select aria-label={`Typ ${index + 1}`} aria-invalid={Boolean(this.state.validationErrors[procedureTypeErrorKey])} name="procedureType" value={procedureType} onChange={(e) => this.handleFermentationStepChange(e.target.value, e.target.name, index)}><option value={ProcedureType.RAST}>{step.type}</option><option value={ProcedureType.DECOCTION}>Dekoktion</option></select>{this.renderFieldError(procedureTypeErrorKey)}</label>
                                    {procedureType === ProcedureType.DECOCTION && <label>Zugehörige Rast<select aria-label={`Zugehörige Rast ${index + 1}`} aria-invalid={Boolean(this.state.validationErrors[relatedRastErrorKey])} name="relatedRastId" value={step.relatedRastId || ''} onChange={(e) => this.handleFermentationStepChange(e.target.value, e.target.name, index)}><option value="">Bitte Rast auswählen</option>{rastOptions.map((rast) => <option key={rast.stepId} value={rast.stepId}>{rast.type} – {rast.temperature} °C</option>)}</select>{this.renderFieldError(relatedRastErrorKey)}</label>}
                                    <label>Modus<select aria-label={`Modus ${index + 1}`} name="executionMode" value={executionMode} disabled={procedureType === ProcedureType.DECOCTION} onChange={(e) => this.handleFermentationStepChange(e.target.value, e.target.name, index)}><option value={RestExecutionMode.TIMED}>Zeitgesteuert</option><option value={RestExecutionMode.CONFIRMATION_HOLD}>Bis Bestätigung</option></select></label>
                                    {procedureType !== ProcedureType.DECOCTION && <label>Temperatur (°C){step.type === 'Kochen' ? <input type="number" value={cookingTemperatur} readOnly={true} className="readonly-cooking-temperature" title="Rezeptwert – die Kochphase wird nicht temperaturgeregelt." aria-label="Kochtemperatur im Brauprozess" /> : <input type="number" name="temperature" value={step.temperature ?? ''} onChange={(e) => this.handleFermentationStepChange(e.target.value, e.target.name, index)} required={true} />}</label>}
                                    {step.type === 'Kochen' && <label>Zeit (min)<input type="number" name="cookingTime" min={0} max={999} value={cookingTime} onChange={this.handleChange} required={true} aria-label="Kochzeit im Brauprozess" />{this.renderInputError('cookingTime')}</label>}
                                    {procedureType !== ProcedureType.DECOCTION && executionMode === RestExecutionMode.TIMED && <label>Dauer (min)<input type="number" name="time" min={1} value={step.time ?? ''} onChange={(e) => this.handleFermentationStepChange(e.target.value, e.target.name, index)} required={true} /></label>}
                                </div><button type="button" className="cancel-btn brauhaus-button brauhaus-button-danger brauhaus-icon-button" onClick={() => this.removeFermentationStep(index)} title="Rast löschen" aria-label="Rast löschen"><DeleteOutlineIcon fontSize="small" /></button>
                            </article>;
                        })}</div>
            </div>
        );

        const maltsContent = (
            <>
                {maltsDTO.length > 0 && <RecipeEditorColumnHeader className="ingredient-quantity-grid" labels={['Name', 'Menge', 'Aktion']} />}
                <div className="recipe-item-list">{maltsDTO?.map((step, index) => <article className="recipe-item-card compact-row-card ingredient-quantity-grid" key={index}>
                    <label className="compact-field"><span className="compact-field-label">Name</span><select aria-label={`Malzname ${index + 1}`} name="id" value={String(step.id)} onChange={(e) => this.handleMaltChange(e.target.value, e.target.name, index)} required={true}><option value="">Malz auswählen</option>{!malts.some(malt => String(malt.id) === String(step.id)) && step.id !== '' && <option value={String(step.id)}>Unbekanntes Malz (ID {step.id})</option>}{malts.map((malt) => <option key={malt.id} value={String(malt.id)}>{malt.name}</option>)}</select></label><label className="compact-field compact-quantity"><span className="compact-field-label">Menge</span><span className="quantity-with-unit"><input aria-label={`Malzmenge ${index + 1}`} type="number" name="quantity" min={0} value={step.quantity} onChange={(e) => this.handleMaltChange(e.target.value, e.target.name, index)} required={true} /><em>g</em></span>{this.renderFieldError(`maltsDTO.${index}.quantity`)}</label><button type="button" className="cancel-btn brauhaus-button brauhaus-button-danger brauhaus-icon-button" onClick={() => this.removeMalts(index)} title="Malz löschen" aria-label="Malz löschen"><DeleteOutlineIcon fontSize="small" /></button>
                </article>)}</div>
                {maltsDTO.length === 0 && <p className="empty-section-note">Noch kein Malz hinzugefügt.</p>}
            </>
        );

        const fermentationContent = (
            <div className="recipe-form-card fermentation-guidance-form">
                <p className="fermentation-guidance-form__intro">Rezeptvorgaben sind Empfehlungen. Individuelle Änderungen am späteren Sud verändern dieses Rezept nicht.</p>
                <div className="fermentation-guidance-form__phase">
                    <h3>Hauptgärung</h3><div className="fermentation-guidance-form__fields">
                        <label>Solltemperatur (°C)<input aria-label="Hauptgärung Solltemperatur (°C)" type="number" step="0.1" name="fermentationTemperature" value={fermentationTemperature ?? ''} onChange={this.handleChange}/></label>
                        <label>Geplante Dauer (Tage, optional)<input aria-label="Hauptgärung geplante Dauer (Tage, optional)" type="number" min={0} step="0.1" name="fermentationDurationDays" value={fermentationDurationDays ?? ''} onChange={this.handleChange}/></label>
                    </div>
                </div>
                <div className={`fermentation-guidance-form__phase ${diacetylRestEnabled ? 'is-enabled' : ''}`}>
                    <label className="fermentation-guidance-form__toggle"><input type="checkbox" checked={diacetylRestEnabled} onChange={event => this.handleOptionalFermentationPhase('diacetylRest', event.target.checked)}/><span>Diacetylrast vorsehen</span></label>
                    {diacetylRestEnabled && <div className="fermentation-guidance-form__fields"><label>Solltemperatur (°C)<input aria-label="Diacetylrast Solltemperatur (°C)" type="number" step="0.1" name="diacetylRestTemperature" value={diacetylRestTemperature ?? ''} onChange={this.handleChange}/>{this.renderFieldError('diacetylRestTemperature')}</label><label>Geplante Dauer (Tage, optional)<input aria-label="Diacetylrast geplante Dauer (Tage, optional)" type="number" min={0} step="0.1" name="diacetylRestDurationDays" value={diacetylRestDurationDays ?? ''} onChange={this.handleChange}/>{this.renderFieldError('diacetylRestDurationDays')}</label></div>}
                </div>
                <div className={`fermentation-guidance-form__phase ${coldCrashEnabled ? 'is-enabled' : ''}`}>
                    <label className="fermentation-guidance-form__toggle"><input type="checkbox" checked={coldCrashEnabled} onChange={event => this.handleOptionalFermentationPhase('coldCrash', event.target.checked)}/><span>Cold Crash vorsehen</span></label>
                    {coldCrashEnabled && <div className="fermentation-guidance-form__fields"><label>Solltemperatur (°C)<input aria-label="Cold Crash Solltemperatur (°C)" type="number" step="0.1" name="coldCrashTemperature" value={coldCrashTemperature ?? ''} onChange={this.handleChange}/>{this.renderFieldError('coldCrashTemperature')}</label><label>Geplante Dauer (Tage, optional)<input aria-label="Cold Crash geplante Dauer (Tage, optional)" type="number" min={0} step="0.1" name="coldCrashDurationDays" value={coldCrashDurationDays ?? ''} onChange={this.handleChange}/>{this.renderFieldError('coldCrashDurationDays')}</label></div>}
                </div>
                <div className="fermentation-guidance-form__phase"><h3>Reifung</h3><div className="fermentation-guidance-form__fields"><label>Solltemperatur (°C)<input aria-label="Reifung Solltemperatur (°C)" type="number" step="0.1" name="maturationTemperature" value={maturationTemperature ?? ''} onChange={this.handleChange}/></label><label>Geplante Dauer (Tage, optional)<input aria-label="Reifung geplante Dauer (Tage, optional)" type="number" min={0} step="0.1" name="maturationDurationDays" value={maturationDurationDays ?? ''} onChange={this.handleChange}/></label></div></div>
                <div className="fermentation-guidance-form__phase"><h3>Karbonisierung</h3><div className="fermentation-guidance-form__fields"><label>Rezeptwert<input type="number" min={0} step="0.1" name="carbonation" value={carbonation ?? ''} onChange={this.handleChange}/></label></div></div>
            </div>
        );

        const hopsContent = (
            <>
                {hopsDTO.some(step => step.usage !== HopUsage.DRY_HOP) && <RecipeEditorColumnHeader className="hop-row-grid" labels={['Name', 'Menge', 'Verwendung', 'Zeitangabe', 'Einheit', 'Aktion']} />}
                <div className="hop-card-list">{hopsDTO?.map((step, index) => <article className={`hop-card compact-row-card ${step.usage === HopUsage.DRY_HOP ? 'is-expanded is-dry-hop' : ''}`} key={index}>
                    <div className="hop-card-fields">
                        <label>Name<select name="id" value={String(step.id)} onChange={(e) => this.handleHopChange(e.target.value, "id", index)} required={true}><option value="">Hopfen auswählen</option>{!hops.some(hop => String(hop.id) === String(step.id)) && step.id !== '' && <option value={String(step.id)}>Unbekannter Hopfen (ID {step.id})</option>}{hops.map((hop) => <option key={hop.id} value={String(hop.id)}>{hop.name}</option>)}</select></label>
                        <label>Menge (g)<input type="number" name="quantity" min={0} value={step.quantity} onChange={(e) => this.handleHopChange(e.target.value, "quantity", index)} required={true} />{this.renderFieldError(`hopsDTO.${index}.quantity`)}</label>
                        <label>Verwendung<select name="usage" value={step.usage ?? HopUsage.BOIL} onChange={(e) => this.handleHopChange(e.target.value, "usage", index)} required={true}><option value={HopUsage.FIRST_WORT}>Vorderwürze</option><option value={HopUsage.BOIL}>Kochhopfen</option><option value={HopUsage.WHIRLPOOL}>Whirlpool</option><option value={HopUsage.DRY_HOP}>Hopfen stopfen</option></select></label>
                        {step.usage !== HopUsage.DRY_HOP && <><label>Zeitangabe<input type="number" name="additionTime" min={0} value={step.additionTime ?? ''} onChange={(e) => this.handleHopChange(e.target.value, "additionTime", index)} /></label><label>Einheit<select name="timeUnit" value={step.timeUnit ?? ''} onChange={(e) => this.handleHopChange(e.target.value, "timeUnit", index)}><option value="">Keine Einheit</option>{hopTimeUnitsByUsage[step.usage ?? HopUsage.BOIL].map((timeUnit) => <option key={timeUnit} value={timeUnit}>{timeUnit === HopTimeUnit.MINUTES ? 'Minuten' : timeUnit === HopTimeUnit.HOURS ? 'Stunden' : 'Tage'}</option>)}</select></label></>}
                    </div><button type="button" className="cancel-btn brauhaus-button brauhaus-button-danger brauhaus-icon-button" onClick={() => this.removeHops(index)} title="Hopfen löschen" aria-label="Hopfen löschen"><DeleteOutlineIcon fontSize="small" /></button>
                    {step.usage === HopUsage.DRY_HOP && <div className="hop-action-group"><h4>Gärungsaktion</h4><FermentationActionFields value={step} onChange={(value, field) => this.handleHopChange(value, field, index)} /></div>}
                </article>)}</div>
                {hopsDTO.length === 0 && <p className="empty-section-note">Noch kein Hopfen hinzugefügt.</p>}
            </>
        );

        const yeastContent = (
            <>
                {yeastsDTO.length > 0 && <RecipeEditorColumnHeader className="ingredient-quantity-grid" labels={['Name', 'Menge', 'Aktion']} />}
                <div className="recipe-item-list">{yeastsDTO?.map((step, index) => <article className="recipe-item-card compact-row-card ingredient-quantity-grid" key={index}>
                    <label className="compact-field"><span className="compact-field-label">Name</span><select aria-label={`Hefename ${index + 1}`} name="id" value={String(step.id)} onChange={(e) => this.handleYeastChange(e.target.value, e.target.name, index)} required={true}><option value="">Hefe auswählen</option>{!yeasts.some(yeast => String(yeast.id) === String(step.id)) && step.id !== '' && <option value={String(step.id)}>Unbekannte Hefe (ID {step.id})</option>}{yeasts.map((yeast) => <option key={yeast.id} value={String(yeast.id)}>{yeast.name}</option>)}</select></label><label className="compact-field compact-quantity"><span className="compact-field-label">Menge</span><span className="quantity-with-unit"><input aria-label={`Hefemenge ${index + 1}`} type="number" name="quantity" min={0} step="0.1" value={step.quantity} onChange={(e) => this.handleYeastChange(e.target.value, e.target.name, index)} required={true} /><em>g</em></span>{this.renderFieldError(`yeastsDTO.${index}.quantity`)}</label><button type="button" className="cancel-btn brauhaus-button brauhaus-button-danger brauhaus-icon-button" onClick={() => this.removeYeast(index)} title="Hefe löschen" aria-label="Hefe löschen"><DeleteOutlineIcon fontSize="small" /></button>
                </article>)}</div>
                {yeastsDTO.length === 0 && <p className="empty-section-note">Noch keine Hefe hinzugefügt.</p>}
            </>
        );

        const additionalContent = (
            <>
                {additionalIngredientsDTO.some(step => step.phase !== AdditionalIngredientPhase.FERMENTATION) && <RecipeEditorColumnHeader className="additional-row-grid" labels={['Name', 'Menge', 'Einheit', 'Phase', 'Zeit', 'Zeiteinheit', 'Aktion']} />}
                <div className="recipe-item-list">{additionalIngredientsDTO?.map((aStep, aIndex) => <article className={`recipe-item-card compact-row-card additional-ingredient-card ${aStep.phase === AdditionalIngredientPhase.FERMENTATION ? 'is-expanded' : ''}`} key={aIndex}>
                    <div className="recipe-item-fields additional-ingredient-base">
                        <label>Name<select name="id" value={String(aStep.id ?? '')} onChange={(e) => this.handleAdditionalIngredientChange(e.target.value, "id", aIndex)}><option value="">Zutat auswählen</option>{!additionalIngredients.some(item => String(item.id) === String(aStep.id)) && aStep.id != null && String(aStep.id) !== '' && <option value={String(aStep.id)}>Unbekannte Zutat (ID {aStep.id})</option>}{additionalIngredients.map((aIngredient) => <option key={aIngredient.id} value={String(aIngredient.id)}>{aIngredient.name}</option>)}</select></label>
                        <label>Menge<input type="number" min={0} name="quantity" value={aStep.quantity} onChange={(e) => this.handleAdditionalIngredientChange(e.target.value, "quantity", aIndex)} />{this.renderFieldError(`additionalIngredientsDTO.${aIndex}.quantity`)}</label>
                        <label>Einheit<input type="text" name="unit" value={aStep.unit} onChange={(e) => this.handleAdditionalIngredientChange(e.target.value, "unit", aIndex)} /></label>
                        <label>Phase<select name="phase" value={aStep.phase} onChange={(e) => this.handleAdditionalIngredientChange(e.target.value, "phase", aIndex)}><option value={AdditionalIngredientPhase.MASH}>Maische</option><option value={AdditionalIngredientPhase.BOIL}>Kochen</option><option value={AdditionalIngredientPhase.WHIRLPOOL}>Whirlpool</option><option value={AdditionalIngredientPhase.FERMENTATION}>Gärung</option><option value={AdditionalIngredientPhase.MATURATION}>Reifung</option><option value={AdditionalIngredientPhase.PACKAGING}>Abfüllung</option></select></label>
                        {aStep.phase !== AdditionalIngredientPhase.FERMENTATION && <><label>Zeit<input aria-label="Zeitangabe" type="number" min={1} name="additionTime" value={aStep.additionTime ?? ''} onChange={(e) => this.handleAdditionalIngredientChange(e.target.value, "additionTime", aIndex)} /></label><label>Zeiteinheit<select aria-label="Zeiteinheit" name="timeUnit" value={aStep.timeUnit ?? AdditionalIngredientTimeUnit.DAYS} onChange={(e) => this.handleAdditionalIngredientChange(e.target.value, "timeUnit", aIndex)}><option value={AdditionalIngredientTimeUnit.MINUTES}>Minuten</option><option value={AdditionalIngredientTimeUnit.HOURS}>Stunden</option><option value={AdditionalIngredientTimeUnit.DAYS}>Tage</option></select></label></>}
                    </div><button type="button" className="cancel-btn brauhaus-button brauhaus-button-danger brauhaus-icon-button" onClick={() => this.removeAdditionalIngredient(aIndex)} title="Zutat löschen" aria-label="Zutat löschen"><DeleteOutlineIcon fontSize="small" /></button>
                    {aStep.phase === AdditionalIngredientPhase.FERMENTATION && <div className="recipe-field-group"><h4>Gärungsaktion</h4><FermentationActionFields value={aStep} onChange={(value, field) => this.handleAdditionalIngredientChange(value, field, aIndex)} /></div>}
                    {(aStep.phase === AdditionalIngredientPhase.FERMENTATION || aStep.note) && <div className="recipe-field-group"><label>Hinweis<input type="text" name="note" value={aStep.note ?? ''} onChange={(e) => this.handleAdditionalIngredientChange(e.target.value, "note", aIndex)} /></label></div>}
                </article>)}</div>
                {additionalIngredientsDTO.length === 0 && <p className="empty-section-note">Noch keine weitere Zutat hinzugefügt.</p>}
            </>
        );

        const sections: Array<{id: BeerFormSection; label: string; icon: React.ReactNode; count?: number; content: React.ReactNode}> = [
            {id: 'basic', label: 'Grunddaten', icon: <DescriptionOutlinedIcon />, content: basicContent},
            {id: 'brewing', label: 'Brauwasser', icon: <WaterDropOutlinedIcon />, content: brewingContent},
            {id: 'mash', label: 'Brauprozess', icon: <TimelineOutlinedIcon />, count: fermentationSteps.length, content: mashContent},
            {id: 'fermentation', label: 'Gärung & Reifung', icon: <DeviceThermostatIcon />, count: Number(diacetylRestEnabled) + Number(coldCrashEnabled) + 2, content: fermentationContent},
            {id: 'malts', label: 'Malze', icon: <GrainIcon />, count: maltsDTO.length, content: maltsContent},
            {id: 'hops', label: 'Hopfen', icon: <LocalFloristOutlinedIcon />, count: hopsDTO.length, content: hopsContent},
            {id: 'yeast', label: 'Hefe', icon: <ScienceOutlinedIcon />, count: yeastsDTO.length, content: yeastContent},
            {id: 'additional', label: 'Weitere Zutaten', icon: <CategoryOutlinedIcon />, count: additionalIngredientsDTO.length, content: additionalContent},
        ];
        const active = sections.find((section) => section.id === this.state.activeSection) ?? sections[0];

        return (
            <form id="beer-recipe-form" className="beer-form" onSubmit={this.handleSubmit} noValidate>
                <div className="recipe-action-bar brauhaus-card">
                    <label className="beer-select-label">Rezept auswählen<select onChange={this.handleBeerSelect} value={beers.find(b => b.name === name)?.id || ''}><option value="">Neues Rezept anlegen</option>{beers.map(beer => <option key={beer.id} value={beer.id}>{beer.name}</option>)}</select></label>
                    <div className="recipe-action-group recipe-action-group--create">
                        <button type="button" className="brauhaus-button brauhaus-button-secondary" onClick={this.resetForm}><AddIcon fontSize="small" />Neu</button>
                        <button type="button" className="brauhaus-button brauhaus-button-secondary" onClick={() => this.setState({showImportDialog: true})}><UploadFileOutlinedIcon fontSize="small" />Importieren</button>
                    </div>
                    <div className="recipe-action-group recipe-action-group--save">
                        <button type="button" className="brauhaus-button brauhaus-button-secondary" onClick={this.cancelOrResetForm}><UndoIcon fontSize="small" />Zurücksetzen</button>
                        <button className="brauhaus-button brauhaus-button-primary" type="submit" disabled={this.props.isSavingBeer}>{this.props.isSavingBeer ? <><HourglassTopIcon fontSize="small" /> Speichern...</> : <><SaveIcon fontSize="small" /> Speichern</>}</button>
                    </div>
                </div>
                {(missingMalts.length > 0 || missingHops.length > 0 || missingYeasts.length > 0) && <div className="missing-ingredients-warning">{missingMalts.length > 0 && <div>Fehlende Malze: {missingMalts.join(', ')}</div>}{missingHops.length > 0 && <div>Fehlende Hopfen: {missingHops.join(', ')}</div>}{missingYeasts.length > 0 && <div>Fehlende Hefen: {missingYeasts.join(', ')}</div>}</div>}
                {info && <div className="beer-form-info">{info}</div>}
                <div className="recipe-editor-layout">
                    <nav className="recipe-editor-navigation brauhaus-card" aria-label="Rezeptabschnitte">
                        <h2>Rezept</h2>
                        {sections.map((section) => <button key={section.id} type="button" className={section.id === active.id ? 'is-active' : ''} aria-current={section.id === active.id ? 'page' : undefined} onClick={() => this.setState({activeSection: section.id})}>
                            <span className="recipe-section-icon" aria-hidden="true">{section.icon}</span><span>{section.label}</span>{section.count !== undefined && <span className="recipe-section-count">{section.count}</span>}
                            {this.sectionHasError(section.id) && <span className="recipe-section-error" aria-label="Fehler">!</span>}
                        </button>)}
                    </nav>
                    <section className="recipe-editor-content brauhaus-card" aria-labelledby={`recipe-section-${active.id}`}>
                        <RecipeEditorSectionHeader icon={active.icon} title={active.label} id={`recipe-section-${active.id}`} action={
                            active.id === 'mash' ? <button type="button" className="section-add-button brauhaus-button brauhaus-button-secondary" onClick={this.addFermentationStep}><AddIcon fontSize="small" />Schritt hinzufügen</button> :
                            active.id === 'malts' ? <button type="button" className="section-add-button brauhaus-button brauhaus-button-secondary" onClick={this.addMalts}><AddIcon fontSize="small" />Malz hinzufügen</button> :
                            active.id === 'hops' ? <button type="button" className="section-add-button brauhaus-button brauhaus-button-secondary" onClick={this.addHops}><AddIcon fontSize="small" />Hopfen hinzufügen</button> :
                            active.id === 'yeast' ? <button type="button" className="section-add-button brauhaus-button brauhaus-button-secondary" onClick={this.addYeast}><AddIcon fontSize="small" />Hefe hinzufügen</button> :
                            active.id === 'additional' ? <button type="button" className="section-add-button brauhaus-button brauhaus-button-secondary" onClick={this.addAdditionalIngredient}><AddIcon fontSize="small" />Zutat hinzufügen</button> : undefined
                        } />
                        <div className="recipe-editor-section-body">{active.content}</div>
                    </section>
                </div>
            </form>
        );
    }

    render() {
        const {showValidationDialog, validationDialogMessage, showImportDialog} = this.state;
        return (
            <div className='containerBeerForm'>
                <ModalDialog
                    type={DialogType.ERROR}
                    open={showValidationDialog}
                    content={validationDialogMessage}
                    header={"Validierungsfehler"}
                    onConfirm={this.closeValidationDialog}
                />
                <RecipeImportDialog
                    open={showImportDialog}
                    loading={this.props.isImportingBeer}
                    backendError={this.props.importError}
                    onCancel={() => this.setState({showImportDialog: false})}
                    onImport={this.props.importBeer}
                    result={this.props.importResult}
                    masterData={{MALT: this.props.malts ?? [], HOP: this.props.hops ?? [], YEAST: this.props.yeasts ?? [], ADDITIONAL_INGREDIENT: this.props.additionalIngredients ?? []}}
                    onCreateMasterData={this.createImportMasterData}
                />
                <PageHeader title="Rezepteditor" subtitle="Rezeptdaten und Brauprozess bearbeiten." />
                <div className="beer-form-panel">
                    <div className="beer-form-scroll">{this.renderCreateBeerForm()}</div>
                </div>
            </div>
        );
    }
}
