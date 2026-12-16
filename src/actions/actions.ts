import type {FinishedBrewsReport, ShoppingListReport} from '../model/PdfReport';
import {MashQuantities} from '../model/MashQuantities';
import {Beer} from "../model/Beer";
import {Views} from "../enums/eViews";
import {BeerDTO} from "../model/BeerDTO";
import {ToggleState} from "../enums/eToggleState";
import {MashAgitatorStates} from "../model/MashAgitator";
import {BrewingData} from "../model/BrewingData";
import {BrewingStatus} from "../model/BrewingStatus";
import {ConfirmStates} from "../enums/eConfirmStates";
import {WaterStatus} from "../components/Controlls/WaterControll/WaterControl";
import {FinishedBrew, FinishedBrewCreatePayload, FinishedBrewUpdate} from "../model/FinishedBrew";
import {BackendAvailable} from "../reducers/productionReducer";
import {scalingValues} from "../utils/BeerScaler/ScalingBeerRecipe";
import {RecipeImportRequest, RecipeImportResult} from '../model/RecipeImport';
import { isSettingsPath } from "../utils/settingsRoutes";
import { confirmLeavingSettings } from "../utils/settingsLeaveGuard";
import { getMeasurementDataPath, pushAppPath, pushViewPath } from "../utils/viewRoutes";
import { setStoredDebugMode } from "../utils/debugMode";
import {AgitatorRealtimeState, AlarmRealtimeState, HeatingRunningState, TemperatureSensorRealtimeState} from '../model/RealtimeControllerState';
import {CalibrationSession} from '../model/ThermalCalibration';
import {TemperatureSensorsSnapshot} from '../model/TemperatureSensors';
import {AgitatorSettings} from '../model/AgitatorSettings';
import {BrewRecoverySnapshot} from '../model/BrewRecovery';
import {WaterFillMode} from '../model/WaterStatus';
import {PhaseParameters} from '../model/Fermentation';

export namespace BeerActions {

    export enum ActionTypes {
        SUBMIT_BEER = 'BeerActions.SUBMIT_BEER',
        SUBMIT_BEER_SUCCESS = 'BeerActions.SUBMIT_BEER_SUCCESS',
        GET_BEERS = 'BeerActions.GET_BEERS',
        GET_BEERS_SUCCESS = 'BeerActions.GET_BEERS_SUCCESS',
        GET_BEERS_FAILURE = 'BeerActions.GET_BEERS_FAILURE',
        SET_SELECTED_BEER = 'BeerActions.SET_SELECTED_BEER',
        SET_IS_SUBMIT_SUCCESSFUL = 'BeerActions.SET_IS_SUBMIT_SUCCESSFUL',
        SET_BEER_TO_BREW = 'BeerActions.SET_BEER_TO_BREW',
        UPDATE_ACTIVE_BEER = 'BeerActions.UPDATE_ACTIVE_BEER',
        GET_FINISHED_BEERS = 'BeerActions.GET_FINISHED_BEERS',
        GET_FINISHED_BEERS_SUCCESS = 'BeerActions.GET_FINISHED_BEERS_SUCCESS',
        GET_FINISHED_BEERS_FAILURE = 'BeerActions.GET_FINISHED_BEERS_FAILURE',
        DELETE_FINISHED_BEER = 'BeerActions.DELETE_FINISHED_BEER',
        DELETE_FINISHED_BEER_SUCCESS = 'BeerActions.DELETE_FINISHED_BEER_SUCCESS',
        DELETE_FINISHED_BEER_FAILURE = 'BeerActions.DELETE_FINISHED_BEER_FAILURE',
        ADD_FINISHED_BREW = 'BeerActions.ADD_FINISHED_BREW',
        ADD_FINISHED_BREW_SUCCESS = 'BeerActions.ADD_FINISHED_BREW_SUCCESS',
        ADD_FINISHED_BREW_FAILURE = 'BeerActions.ADD_FINISHED_BREW_FAILURE',
        UPDATE_FINISHED_BREW_SUCCESS = 'BeerActions.UPDATE_FINISHED_BREW_SUCCESS',
        UPDATE_FINISHED_BREW_FAILURE = 'BeerActions.UPDATE_FINISHED_BREW_FAILURE',
        START_FERMENTATION = 'BeerActions.START_FERMENTATION',
        START_FERMENTATION_SUCCESS = 'BeerActions.START_FERMENTATION_SUCCESS',
        START_FERMENTATION_FAILURE = 'BeerActions.START_FERMENTATION_FAILURE',
        SAVE_BEER_FORM_STATE = 'BeerActions.SAVE_BEER_FORM_STATE',
        LOAD_BEER_FORM_STATE = 'BeerActions.LOAD_BEER_FORM_STATE',
        GENERATE_FINISHED_BREWS_PDF = 'BeerActions.GENERATE_FINISHED_BREWS_PDF',
        GENERATE_FINISHED_BREWS_PDF_SUCCESS = 'BeerActions.GENERATE_FINISHED_BREWS_PDF_SUCCESS',
        GENERATE_FINISHED_BREWS_PDF_FAILURE = 'BeerActions.GENERATE_FINISHED_BREWS_PDF_FAILURE',
        GENERATE_SHOPPING_LIST_PDF = 'BeerActions.GENERATE_SHOPPING_LIST_PDF',
        GENERATE_SHOPPING_LIST_PDF_SUCCESS = 'BeerActions.GENERATE_SHOPPING_LIST_PDF_SUCCESS',
        GENERATE_SHOPPING_LIST_PDF_FAILURE = 'BeerActions.GENERATE_SHOPPING_LIST_PDF_FAILURE',
        IMPORT_BEER = 'BeerActions.IMPORT_BEER',
        ADD_IMPORTED_BEER = 'BeerActions.ADD_IMPORTED_BEER',
        IMPORT_BEER_FAILED = 'BeerActions.IMPORT_BEER_FAILED',
        UPDATE_RECIPE_SCALING = 'BeerActions.UPDATE_RECIPE_SCALING',
        DELETE_BEER = 'BeerActions.DELETE_BEER',
        DELETE_BEER_SUCCESS = 'BeerActions.DELETE_BEER_SUCCESS'

    }

    export interface GetBeers {
        readonly type: ActionTypes.GET_BEERS
        payload: {
            isFetching: boolean
        }
    }

    export interface GetBeersSuccess {
        readonly type: ActionTypes.GET_BEERS_SUCCESS
        payload: {
            beers: Beer[]
        }
    }
    export interface GetBeersFailure { readonly type: ActionTypes.GET_BEERS_FAILURE }

    export interface SetIsSubmitSuccessful {
        readonly type: ActionTypes.SET_IS_SUBMIT_SUCCESSFUL
        payload: {
            isSubmitSuccessful: boolean
            message: string
            type: string
        }
    }




    export interface SubmitBeer {
        readonly type: ActionTypes.SUBMIT_BEER
        payload: {
            beer: BeerDTO
        }
    }

    export interface SubmitBeerSuccess {
        readonly type: ActionTypes.SUBMIT_BEER_SUCCESS
        payload: { beer: BeerDTO }
    }

    export interface SetSelectedBeer {
        readonly type: ActionTypes.SET_SELECTED_BEER
        payload: { beer: Beer }
    }

    export interface SetBeerToBrew {
        readonly type: ActionTypes.SET_BEER_TO_BREW
        payload: { beer: Beer | undefined }
    }


    export interface UpdateActiveBeer {
        readonly type: ActionTypes.UPDATE_ACTIVE_BEER
        payload: {
            beer: FinishedBrewUpdate;
            phaseParameters?: PhaseParameters;
        }
    }

    export interface GetFinishedBeers {
        readonly type: ActionTypes.GET_FINISHED_BEERS
        payload: {
            isFetching: boolean
        }
    }

    export interface GetFinishedBeersSuccess {
        readonly type: ActionTypes.GET_FINISHED_BEERS_SUCCESS
        payload: {
            finishedBeers: FinishedBrew[] | null
        }
    }
    export interface GetFinishedBeersFailure { readonly type: ActionTypes.GET_FINISHED_BEERS_FAILURE }

    export interface DeleteFinishedBeer {
        readonly type: ActionTypes.DELETE_FINISHED_BEER
        payload: {
            finishedBrewId: string
        }
    }

    export interface DeleteFinishedBeerSuccess {
        readonly type: ActionTypes.DELETE_FINISHED_BEER_SUCCESS
        payload: {
            isDeleteFinishedBeerSuccessful: boolean,
            deletedFinishedBrewId: string
        }
    }
    export interface DeleteFinishedBeerFailure { readonly type: ActionTypes.DELETE_FINISHED_BEER_FAILURE; payload: {deletedFinishedBrewId: string; message: string} }

    export interface AddFinishedBrew {
        readonly type: ActionTypes.ADD_FINISHED_BREW;
        payload: {
            finishedBrew: FinishedBrewCreatePayload;
        };
    }

    export interface UpdateFinishedBrewSuccess {
        readonly type: ActionTypes.UPDATE_FINISHED_BREW_SUCCESS;
        payload: { beer: FinishedBrew; requestedId: string };
    }

    export interface UpdateFinishedBrewFailure {
        readonly type: ActionTypes.UPDATE_FINISHED_BREW_FAILURE;
        payload: { requestedId: string; message: string };
    }

    export interface StartFermentation {
        readonly type: ActionTypes.START_FERMENTATION;
        payload: { finishedBrewId: string; phaseParameters?: PhaseParameters };
    }

    export interface StartFermentationSuccess {
        readonly type: ActionTypes.START_FERMENTATION_SUCCESS;
        payload: { beer: FinishedBrew; requestedId: string };
    }

    export interface StartFermentationFailure {
        readonly type: ActionTypes.START_FERMENTATION_FAILURE;
        payload: { requestedId: string; message: string };
    }

    export interface AddFinishedBrewSuccess {
        readonly type: ActionTypes.ADD_FINISHED_BREW_SUCCESS;
        payload: { beer: FinishedBrew };
    }

    export interface AddFinishedBrewFailure {
        readonly type: ActionTypes.ADD_FINISHED_BREW_FAILURE;
        payload: { message: string };
    }

    export interface SaveBeerFormState {
        readonly type: ActionTypes.SAVE_BEER_FORM_STATE
        payload: {
            formState: any
        }
    }

    export interface LoadBeerFormState {
        readonly type: ActionTypes.LOAD_BEER_FORM_STATE
        payload: {
            formState: any
        }
    }

    export interface GenerateFinishedBrewsPdf {
        readonly type: ActionTypes.GENERATE_FINISHED_BREWS_PDF;
        payload: FinishedBrewsReport;
    }

    export interface GenerateFinishedBrewsPdfSuccess {
        readonly type: ActionTypes.GENERATE_FINISHED_BREWS_PDF_SUCCESS;
    }

    export interface GenerateFinishedBrewsPdfFailure {
        readonly type: ActionTypes.GENERATE_FINISHED_BREWS_PDF_FAILURE;
        payload: { error: string };
    }

    export interface GenerateShoppingListPdf {
        readonly type: ActionTypes.GENERATE_SHOPPING_LIST_PDF;
        payload: ShoppingListReport;
    }

    export interface GenerateShoppingListPdfSuccess {
        readonly type: ActionTypes.GENERATE_SHOPPING_LIST_PDF_SUCCESS;
    }

    export interface GenerateShoppingListPdfFailure {
        readonly type: ActionTypes.GENERATE_SHOPPING_LIST_PDF_FAILURE;
        payload: { error: string };
    }

    export interface ImportBeer {
        readonly type: ActionTypes.IMPORT_BEER;
        payload: {
            request: RecipeImportRequest;
        }
    }

    export interface AddImportedBeer {
        readonly type: ActionTypes.ADD_IMPORTED_BEER;
        payload: { result: RecipeImportResult; }
    }

    export interface ImportBeerFailed {
        readonly type: ActionTypes.IMPORT_BEER_FAILED;
        payload: { message: string; }
    }

    export interface UpdateRecipeScaling {
        readonly type: ActionTypes.UPDATE_RECIPE_SCALING;
        payload: {
            scalingValues: scalingValues
        }
    }

    export interface DeleteBeer {
        readonly type: ActionTypes.DELETE_BEER
        payload: {
            beerId: string
        }
    }

    export interface DeleteBeerSuccess {
        readonly type: ActionTypes.DELETE_BEER_SUCCESS
        payload: {
            deletedBeerId: string
        }
    }

    export type AllBeerActions =
        SubmitBeer |
        SubmitBeerSuccess |
        GetBeers |
        GetBeersSuccess |
        GetBeersFailure |
        SetIsSubmitSuccessful |
        SetSelectedBeer |
        SetBeerToBrew |
        UpdateActiveBeer |
        GetFinishedBeers |
        GetFinishedBeersSuccess |
        GetFinishedBeersFailure |
        DeleteFinishedBeer |
        DeleteFinishedBeerSuccess |
        DeleteFinishedBeerFailure |
        AddFinishedBrew |
        AddFinishedBrewSuccess |
        AddFinishedBrewFailure |
        UpdateFinishedBrewSuccess |
        UpdateFinishedBrewFailure |
        StartFermentation |
        StartFermentationSuccess |
        StartFermentationFailure |
        SaveBeerFormState |
        LoadBeerFormState |
        GenerateFinishedBrewsPdf |
        GenerateFinishedBrewsPdfSuccess |
        GenerateFinishedBrewsPdfFailure |
        GenerateShoppingListPdf |
        GenerateShoppingListPdfSuccess |
        GenerateShoppingListPdfFailure |
        ImportBeer |
        AddImportedBeer |
        ImportBeerFailed |
        UpdateRecipeScaling |
        DeleteBeer |
        DeleteBeerSuccess


    export function isSubmitSuccessful(aIsSuccessful: boolean, aMessage: string, aType: string): SetIsSubmitSuccessful {
        return {
            type: ActionTypes.SET_IS_SUBMIT_SUCCESSFUL,
            payload: {isSubmitSuccessful: aIsSuccessful, message: aMessage, type: aType}
        }
    }

    export function getBeersSuccess(aBeers: Beer[]): GetBeersSuccess {
        return {
            type: ActionTypes.GET_BEERS_SUCCESS,
            payload: {beers: aBeers}
        }
    }
    export function getBeersFailure(): GetBeersFailure { return {type: ActionTypes.GET_BEERS_FAILURE} }

    export function submitBeer(aBeer: BeerDTO): SubmitBeer {
        return {
            type: ActionTypes.SUBMIT_BEER,
            payload: {beer: aBeer},
        }
    }

    export function submitBeerSuccess(aBeer: BeerDTO): SubmitBeerSuccess {
        return {
            type: ActionTypes.SUBMIT_BEER_SUCCESS,
            payload: {beer: aBeer}
        }
    }

    export function setSelectedBeer(aBeer: Beer): SetSelectedBeer {
        return {
            type: ActionTypes.SET_SELECTED_BEER,
            payload: {beer: aBeer}
        }
    }

    export function getBeers(aIsFetching: boolean): GetBeers {
        return {
            type: ActionTypes.GET_BEERS,
            payload: {isFetching: aIsFetching}
        }
    }

    export function setBeerToBrew(aBeer: Beer | undefined): SetBeerToBrew {
        return {
            type: ActionTypes.SET_BEER_TO_BREW,
            payload: {beer: aBeer}
        }
    }

    export function generateFinishedBrewsPdf(params: FinishedBrewsReport): GenerateFinishedBrewsPdf {
        return {
            type: ActionTypes.GENERATE_FINISHED_BREWS_PDF,
            payload: params
        };
    }

    export function generateFinishedBrewsPdfSuccess(): GenerateFinishedBrewsPdfSuccess {
        return {
            type: ActionTypes.GENERATE_FINISHED_BREWS_PDF_SUCCESS
        };
    }

    export function generateFinishedBrewsPdfFailure(error: string): GenerateFinishedBrewsPdfFailure {
        return {
            type: ActionTypes.GENERATE_FINISHED_BREWS_PDF_FAILURE,
            payload: {error}
        };
    }

    export function generateShoppingListPdf(params: ShoppingListReport): GenerateShoppingListPdf {
        return {
            type: ActionTypes.GENERATE_SHOPPING_LIST_PDF,
            payload: params
        };
    }

    export function generateShoppingListPdfSuccess(): GenerateShoppingListPdfSuccess {
        return {
            type: ActionTypes.GENERATE_SHOPPING_LIST_PDF_SUCCESS
        };
    }

    export function generateShoppingListPdfFailure(error: string): GenerateShoppingListPdfFailure {
        return {
            type: ActionTypes.GENERATE_SHOPPING_LIST_PDF_FAILURE,
            payload: {error}
        };
    }

    export function updateActiveBeer(aFinishedBrew: FinishedBrewUpdate, phaseParameters?: PhaseParameters): UpdateActiveBeer {
        return {
            type: BeerActions.ActionTypes.UPDATE_ACTIVE_BEER,
            payload: {beer: aFinishedBrew, phaseParameters}
        }
    }

    export function getFinishedBeers(aIsFetching: boolean): GetFinishedBeers {
        return {
            type: BeerActions.ActionTypes.GET_FINISHED_BEERS,
            payload: {isFetching: aIsFetching}
        }
    }

    export function getFinishedBeersSuccess(aFinishedBeers: FinishedBrew[] | null): GetFinishedBeersSuccess {
        return {
            type: BeerActions.ActionTypes.GET_FINISHED_BEERS_SUCCESS,
            payload: {finishedBeers: aFinishedBeers}
        }
    }
    export function getFinishedBeersFailure(): GetFinishedBeersFailure { return {type: ActionTypes.GET_FINISHED_BEERS_FAILURE} }

    export function deleteFinishedBeer(aFinishedBrewId: string): DeleteFinishedBeer {
        return {
            type: BeerActions.ActionTypes.DELETE_FINISHED_BEER,
            payload: {finishedBrewId: aFinishedBrewId}
        }
    }

    export function deleteFinishedBeerSuccess(aIsSuccessful: boolean, aDeletedFinishedBrewId: string): DeleteFinishedBeerSuccess {
        return {
            type: BeerActions.ActionTypes.DELETE_FINISHED_BEER_SUCCESS,
            payload: {isDeleteFinishedBeerSuccessful: aIsSuccessful, deletedFinishedBrewId: aDeletedFinishedBrewId}
        }
    }
    export function deleteFinishedBeerFailure(aDeletedFinishedBrewId: string, message: string): DeleteFinishedBeerFailure {
        return {type: ActionTypes.DELETE_FINISHED_BEER_FAILURE, payload: {deletedFinishedBrewId: aDeletedFinishedBrewId, message}}
    }

    export function addFinishedBrew(finishedBrew: FinishedBrewCreatePayload): AddFinishedBrew {
        return {
            type: ActionTypes.ADD_FINISHED_BREW,
            payload: {finishedBrew}
        };
    }

    export function addFinishedBrewSuccess(beer: FinishedBrew): AddFinishedBrewSuccess {
        return {
            type: ActionTypes.ADD_FINISHED_BREW_SUCCESS,
            payload: {beer}
        };
    }

    export function addFinishedBrewFailure(message: string): AddFinishedBrewFailure {
        return {
            type: ActionTypes.ADD_FINISHED_BREW_FAILURE,
            payload: {message}
        };
    }

    export function updateFinishedBrewSuccess(beer: FinishedBrew, requestedId: string): UpdateFinishedBrewSuccess {
        return {
            type: ActionTypes.UPDATE_FINISHED_BREW_SUCCESS,
            payload: {beer, requestedId}
        };
    }

    export function updateFinishedBrewFailure(requestedId: string, message: string): UpdateFinishedBrewFailure {
        return {
            type: ActionTypes.UPDATE_FINISHED_BREW_FAILURE,
            payload: {requestedId, message}
        };
    }

    export function startFermentation(finishedBrewId: string, phaseParameters?: PhaseParameters): StartFermentation {
        return {type: ActionTypes.START_FERMENTATION, payload: {finishedBrewId, phaseParameters}};
    }

    export function startFermentationSuccess(beer: FinishedBrew, requestedId: string): StartFermentationSuccess {
        return {type: ActionTypes.START_FERMENTATION_SUCCESS, payload: {beer, requestedId}};
    }

    export function startFermentationFailure(requestedId: string, message: string): StartFermentationFailure {
        return {type: ActionTypes.START_FERMENTATION_FAILURE, payload: {requestedId, message}};
    }

    export function saveBeerFormState(formState: any): SaveBeerFormState {
        return {
            type: ActionTypes.SAVE_BEER_FORM_STATE,
            payload: {formState}
        }
    }

    export function importBeer(request: RecipeImportRequest): ImportBeer {
        return {
            type: ActionTypes.IMPORT_BEER,
            payload: {request}
        };
    }

    export function addImportedBeer(result: RecipeImportResult): AddImportedBeer {
        return {type: ActionTypes.ADD_IMPORTED_BEER, payload: {result}};
    }

    export function importBeerFailed(message: string): ImportBeerFailed {
        return {type: ActionTypes.IMPORT_BEER_FAILED, payload: {message}};
    }

    export function updateRecipeScaling(aScalingValues: scalingValues){
        return {
            type: ActionTypes.UPDATE_RECIPE_SCALING,
            payload: {
                scalingValues: aScalingValues
            }
        }
    }

    export function deleteBeer(aBeerId: string): DeleteBeer {
        return {
            type: ActionTypes.DELETE_BEER,
            payload: {beerId: aBeerId}
        }
    }

    export function deleteBeerSuccess(aDeletedBeerId: string): DeleteBeerSuccess {
        return {
            type: ActionTypes.DELETE_BEER_SUCCESS,
            payload: {deletedBeerId: aDeletedBeerId}
        }
    }






}



export namespace ApplicationActions {
    export enum ActionTypes {
        SET_VIEW = 'ApplicationActions.SET_VIEW',
        SET_FINISHED_BREWS_FILTERS = 'ApplicationActions.SET_FINISHED_BREWS_FILTERS',
        OPEN_ERROR_DIALOG = 'ApplicationActions.OPEN_ERROR_DIALOG',
        SET_MESSAGE = 'ApplicationActions.SET_MESSAGE',
        REMOVE_MESSAGE = 'ApplicationActions.REMOVE_MESSAGE',
        SET_DEBUG = 'ApplicationActions.SET_DEBUG',
        APPLICATION_START = 'ApplicationActions.APPLICATION_START',
    }

    export interface ApplicationStart {
        readonly type: ActionTypes.APPLICATION_START
    }

    export interface SetView {
        readonly type: ActionTypes.SET_VIEW
        payload: { view: Views }
    }

    export interface SetFinishedBrewsFilters {
        readonly type: ActionTypes.SET_FINISHED_BREWS_FILTERS
        payload: FinishedBrewsReport
    }

    export interface OpenDialog {
        readonly type: ActionTypes.OPEN_ERROR_DIALOG
        payload: {
            open: boolean,
            header: string,
            content: string
        }
    }

    export interface SetMessage {
        readonly type: ActionTypes.SET_MESSAGE
        payload: {
            message: string
        }
    }

    export interface RemoveMessage {
        readonly type: ActionTypes.REMOVE_MESSAGE
    }

    export interface SetDebug {
        readonly type: ActionTypes.SET_DEBUG
        payload: { debug: boolean }
    }

    export type AllApplicationActions =

        ApplicationStart |
        SetView |
        SetFinishedBrewsFilters |
        OpenDialog |
        SetMessage |
        RemoveMessage |
        SetDebug;

    export function applicationStart(): ApplicationStart {
        return {type: ActionTypes.APPLICATION_START};
    }

    export function viewFromLocation(view: Views): SetView {
        return {type: ActionTypes.SET_VIEW, payload: {view}};
    }

    export function setViewState(view: Views): SetView {
        return viewFromLocation(pushViewPath(view));
    }

    export function setFinishedBrewsFilters(filters: FinishedBrewsReport): SetFinishedBrewsFilters {
        return {type: ActionTypes.SET_FINISHED_BREWS_FILTERS, payload: filters};
    }

    export function openMeasurementData(finishedBeerId: string): SetView {
        if (typeof window !== 'undefined') {
            if (isSettingsPath(window.location.pathname) && !confirmLeavingSettings()) return viewFromLocation(Views.SETTINGS);
            pushAppPath(getMeasurementDataPath(finishedBeerId));
        }
        return viewFromLocation(Views.MEASUREMENT_DATA);
    }

    export function openErrorDialog(aOpen: boolean, aHeader: string, aContent: string): OpenDialog {
        return {
            type: ActionTypes.OPEN_ERROR_DIALOG,
            payload: {open: aOpen, header: aHeader, content: aContent}
        }
    }

    export function setMessage(aMessage: string): SetMessage {
        return {
            type: ActionTypes.SET_MESSAGE,
            payload: {message: aMessage}
        }
    }

    export function removeMessage(): RemoveMessage {
        return {
            type: ActionTypes.REMOVE_MESSAGE
        }
    }

    export function setDebug(debug: boolean): SetDebug {
        setStoredDebugMode(debug);

        return {
            type: ActionTypes.SET_DEBUG,
            payload: { debug },
        };
    }
}
export namespace ProductionActions {
    export enum ActionTypes {
        GET_TEMPERATURES = 'ProductionActions.GET_TEMPERATURES',
        SET_TEMPERATURE = 'ProductionActions.SET_TEMPERATURES',
        SET_AGITATOR_SPEED = 'ProductionActions.SET_AGITATOR_SPEED',
        SET_AGITATOR_IS_RUNNING = 'ProductionActions.SET_AGITATOR_IS_RUNNING',
        TOGGLE_AGITATOR = 'ProductionActions.TOGGLE_AGITATOR',
        TOGGLE_AGITATOR_SUCCESS = 'ProductionActions.TOGGLE_AGITATOR_SUCCESS',
        START_WATER_FILLING = 'ProductionActions.START_WATER_FILLING',
        START_WATER_FILLING_SUCCESS = 'ProductionActions.START_WATER_FILLING_SUCCESS',
        STOP_WATER_FILLING = 'ProductionActions.STOP_WATER_FILLING',
        STOP_WATER_FILLING_FINISHED = 'ProductionActions.STOP_WATER_FILLING_FINISHED',
        SEND_BREWING_DATA = 'ProductionActions.SEND_BREWING_DATA',
        BREWING_START_FAILURE = 'ProductionActions.BREWING_START_FAILURE',
        SET_BREWING_STATUS = 'ProductionActions.SET_BREWING_STATUS',
        STATUS_RESYNC_REQUEST = 'ProductionActions.STATUS_RESYNC_REQUEST',
        STATUS_STREAM_STALE = 'ProductionActions.STATUS_STREAM_STALE',
        STATUS_READ_FAILED = 'ProductionActions.STATUS_READ_FAILED',
        STATUS_HEARTBEAT = 'ProductionActions.STATUS_HEARTBEAT',
        TELEMETRY_RECEIVED = 'ProductionActions.TELEMETRY_RECEIVED',
        WATER_SNAPSHOT = 'ProductionActions.WATER_SNAPSHOT',
        WATER_HEARTBEAT = 'ProductionActions.WATER_HEARTBEAT',
        WATER_STREAM_STALE = 'ProductionActions.WATER_STREAM_STALE',
        WATER_RESYNC_REQUEST = 'ProductionActions.WATER_RESYNC_REQUEST',
        WATER_READ_FAILED = 'ProductionActions.WATER_READ_FAILED',
        WATER_START_ACCEPTED = 'ProductionActions.WATER_START_ACCEPTED',
        HISTORY_UPDATED = 'ProductionActions.HISTORY_UPDATED',
        HISTORY_READ_FAILED = 'ProductionActions.HISTORY_READ_FAILED',
        COMMUNICATION_PHASE = 'ProductionActions.COMMUNICATION_PHASE',
        CONFIRM_ACCEPTED = 'ProductionActions.CONFIRM_ACCEPTED',
        CONFIRM_SYNC_WAIT = 'ProductionActions.CONFIRM_SYNC_WAIT',

        START_POLLING = 'ProductionActions.START_POLLING',
        STOP_POLLING = 'ProductionActions.STOP_POLLING',
        CONFIRM = 'ProductionActions.CONFIRM',
        CONFIRM_SUCCESS = 'ProductionActions.CONFIRM_SUCCESS',
        CONFIRM_FAILURE = 'ProductionActions.CONFIRM_FAILURE',
        CHECK_IS_BACKEND_AVAILABLE = 'ProductionActions.CHECK_IS_BACKEND_AVAILABLE',
        IS_BACKEND_AVAILABLE = 'ProductionActions.IS_BACKEND_AVAILABLE',
        SET_WATER_STATUS = 'ProductionActions.SET_WATER_STATUS',
        NEXT_PROCEDURE_STEP = 'ProductionActions.NEXT_PROCEDURE_STEP',
        NEXT_PROCEDURE_STEP_SUCCESS = 'ProductionActions.NEXT_PROCEDURE_STEP_SUCCESS',
        NEXT_PROCEDURE_STEP_FAILURE = 'ProductionActions.NEXT_PROCEDURE_STEP_FAILURE',
        WEBSOCKET_CONNECT = 'ProductionActions.WEBSOCKET_CONNECT',
        WEBSOCKET_DISCONNECT = 'ProductionActions.WEBSOCKET_DISCONNECT',
        OVERHEAT_RECEIVED = 'ProductionActions.OVERHEAT_RECEIVED',
        BREW_SESSION_RUNNING_RECEIVED = 'ProductionActions.BREW_SESSION_RUNNING_RECEIVED',
        SOCKET_CONNECTION_CHANGED = 'ProductionActions.SOCKET_CONNECTION_CHANGED',
        HEATING_RUNNING_CHANGED = 'ProductionActions.HEATING_RUNNING_CHANGED',
        AGITATOR_STATE_CHANGED = 'ProductionActions.AGITATOR_STATE_CHANGED',
        ALARM_STATE_CHANGED = 'ProductionActions.ALARM_STATE_CHANGED',
        TEMPERATURE_SENSOR_STATE_CHANGED = 'ProductionActions.TEMPERATURE_SENSOR_STATE_CHANGED',
        CALIBRATION_CHANGED = 'ProductionActions.CALIBRATION_CHANGED',
        TEMPERATURE_SENSORS_CHANGED = 'ProductionActions.TEMPERATURE_SENSORS_CHANGED',
        AGITATOR_DEFAULTS_CHANGED = 'ProductionActions.AGITATOR_DEFAULTS_CHANGED',
        BREW_RECOVERY_STATE_CHANGED = 'ProductionActions.BREW_RECOVERY_STATE_CHANGED',
        RESUME_BREW_RECOVERY = 'ProductionActions.RESUME_BREW_RECOVERY',
        RESUME_BREW_RECOVERY_SUCCESS = 'ProductionActions.RESUME_BREW_RECOVERY_SUCCESS',
        RESUME_BREW_RECOVERY_FAILURE = 'ProductionActions.RESUME_BREW_RECOVERY_FAILURE',
        DISCARD_BREW_RECOVERY = 'ProductionActions.DISCARD_BREW_RECOVERY',
        DISCARD_BREW_RECOVERY_SUCCESS = 'ProductionActions.DISCARD_BREW_RECOVERY_SUCCESS',
        DISCARD_BREW_RECOVERY_FAILURE = 'ProductionActions.DISCARD_BREW_RECOVERY_FAILURE',
    }

    export interface SetWaterStatus {
        readonly type: ActionTypes.SET_WATER_STATUS
        payload: { waterStatus: WaterStatus }
    }

    export interface IsBackendAvailable {
        readonly type: ActionTypes.IS_BACKEND_AVAILABLE
        payload: { isBackenAvailable: BackendAvailable }
    }

    export interface CheckIsBackendAvailable {
        readonly type: ActionTypes.CHECK_IS_BACKEND_AVAILABLE

    }

    export interface Confirm {
        readonly type: ActionTypes.CONFIRM
        payload: { confirmState: ConfirmStates; quantities?: MashQuantities }
    }

    export interface ConfirmSuccess {
        readonly type: ActionTypes.CONFIRM_SUCCESS
    }

    export interface ConfirmFailure {
        readonly type: ActionTypes.CONFIRM_FAILURE
        payload: { error: string }
    }

    export interface StartPolling {
        readonly type: ActionTypes.START_POLLING
        payload?: {delayInitialRead: boolean}
    }

    export interface StopPolling {
        readonly type: ActionTypes.STOP_POLLING
    }

    export interface SetBrewingStatus {
        readonly type: ActionTypes.SET_BREWING_STATUS
        payload: { brewingStatus: BrewingStatus | undefined; source?: import("../utils/brewingStatus/snapshot").StatusSource; generation?: number }
    }

    export interface SendBrewingData {
        readonly type: ActionTypes.SEND_BREWING_DATA
        payload: { brewingData: BrewingData; ambientTemperatureC?: number }
    }
    export interface BrewingStartFailure { readonly type: ActionTypes.BREWING_START_FAILURE; payload: {error: string} }

    export interface ToggleAgitatorSuccess {
        readonly type: ActionTypes.TOGGLE_AGITATOR_SUCCESS
        payload: { isToggleAgitatorSuccess: boolean }
    }

    export interface StartWaterFillingSuccess {
        readonly type: ActionTypes.START_WATER_FILLING_SUCCESS
        payload: { isWaterFillingSuccessful: boolean; error?: string; waterStatus?: WaterStatus }
    }

    export interface StartWaterFilling {
        readonly type: ActionTypes.START_WATER_FILLING
        payload: { liters: number; mode?: WaterFillMode }
    }

    export interface StopWaterFilling {
        readonly type: ActionTypes.STOP_WATER_FILLING;
    }

    export interface StopWaterFillingFinished {
        readonly type: ActionTypes.STOP_WATER_FILLING_FINISHED;
        payload: {success: boolean; waterStatus?: WaterStatus; error?: string};
    }

    export interface SetAgitatorIsRunning {
        readonly type: ActionTypes.SET_AGITATOR_IS_RUNNING
        payload: { agitatorIsRunning: ToggleState }
    }

    export interface ToggleAgitator {
        readonly type: ActionTypes.TOGGLE_AGITATOR
        payload: {
            agitatorState: MashAgitatorStates
        }
    }

    export interface SetAgitatorSpeed {
        readonly type: ActionTypes.SET_AGITATOR_SPEED
        payload: { agitatorSpeed: number }
    }


    export interface SetTemperatures {
        readonly type: ActionTypes.SET_TEMPERATURE
        payload: { temperature: number }
    }

    export interface GetTemperatures {
        readonly type: ActionTypes.GET_TEMPERATURES
    }

    export interface NextProcedureStep {
        readonly type: ActionTypes.NEXT_PROCEDURE_STEP;
    }
    export interface NextProcedureStepSuccess {
        readonly type: ActionTypes.NEXT_PROCEDURE_STEP_SUCCESS;
    }
    export interface NextProcedureStepFailure {
        readonly type: ActionTypes.NEXT_PROCEDURE_STEP_FAILURE;
        payload: { error: any };
    }

    export interface WebSocketConnect {
        readonly type: ActionTypes.WEBSOCKET_CONNECT;
    }
    export interface WebSocketDisconnect {
        readonly type: ActionTypes.WEBSOCKET_DISCONNECT;
    }
    export interface OverheatReceived {
        readonly type: ActionTypes.OVERHEAT_RECEIVED;
        payload: {
            data: any;
        };
    }
    export interface BrewSessionRunningReceived {
        readonly type: ActionTypes.BREW_SESSION_RUNNING_RECEIVED;
    }
    export interface SocketConnectionChanged {
        readonly type: ActionTypes.SOCKET_CONNECTION_CHANGED;
        payload: { connected: boolean; socketId?: string };
    }
    export interface HeatingRunningChanged { readonly type: ActionTypes.HEATING_RUNNING_CHANGED; payload: HeatingRunningState; }
    export interface AgitatorStateChanged { readonly type: ActionTypes.AGITATOR_STATE_CHANGED; payload: AgitatorRealtimeState; }
    export interface AlarmStateChanged { readonly type: ActionTypes.ALARM_STATE_CHANGED; payload: AlarmRealtimeState; }
    export interface TemperatureSensorStateChanged { readonly type: ActionTypes.TEMPERATURE_SENSOR_STATE_CHANGED; payload: TemperatureSensorRealtimeState; }
    export interface CalibrationChanged { readonly type: ActionTypes.CALIBRATION_CHANGED; payload: CalibrationSession | null; }
    export interface TemperatureSensorsChanged { readonly type: ActionTypes.TEMPERATURE_SENSORS_CHANGED; payload: TemperatureSensorsSnapshot; }
    export interface AgitatorDefaultsChanged { readonly type: ActionTypes.AGITATOR_DEFAULTS_CHANGED; payload: AgitatorSettings; }
    export interface BrewRecoveryStateChanged { readonly type: ActionTypes.BREW_RECOVERY_STATE_CHANGED; payload: BrewRecoverySnapshot; }
    export interface ResumeBrewRecovery { readonly type: ActionTypes.RESUME_BREW_RECOVERY; }
    export interface ResumeBrewRecoverySuccess { readonly type: ActionTypes.RESUME_BREW_RECOVERY_SUCCESS; payload: {requestGeneration: number}; }
    export interface ResumeBrewRecoveryFailure { readonly type: ActionTypes.RESUME_BREW_RECOVERY_FAILURE; payload: {error: string; requestGeneration: number}; }
    export interface DiscardBrewRecovery { readonly type: ActionTypes.DISCARD_BREW_RECOVERY; }
    export interface DiscardBrewRecoverySuccess { readonly type: ActionTypes.DISCARD_BREW_RECOVERY_SUCCESS; payload: {requestGeneration: number}; }
    export interface DiscardBrewRecoveryFailure { readonly type: ActionTypes.DISCARD_BREW_RECOVERY_FAILURE; payload: {error: string; requestGeneration: number}; }

    export interface CommunicationAction {
        readonly type: ActionTypes.STATUS_RESYNC_REQUEST | ActionTypes.STATUS_STREAM_STALE | ActionTypes.STATUS_READ_FAILED |
            ActionTypes.STATUS_HEARTBEAT | ActionTypes.TELEMETRY_RECEIVED | ActionTypes.COMMUNICATION_PHASE |
            ActionTypes.WATER_SNAPSHOT | ActionTypes.WATER_HEARTBEAT | ActionTypes.WATER_STREAM_STALE |
            ActionTypes.WATER_RESYNC_REQUEST | ActionTypes.WATER_READ_FAILED | ActionTypes.WATER_START_ACCEPTED | ActionTypes.HISTORY_UPDATED | ActionTypes.HISTORY_READ_FAILED |
            ActionTypes.CONFIRM_ACCEPTED | ActionTypes.CONFIRM_SYNC_WAIT;
        payload?: any;
    }

    export function requestStatusSync(trigger?: string): CommunicationAction {
        return {type: ActionTypes.STATUS_RESYNC_REQUEST, ...(trigger ? {payload: {trigger}} : {})};
    }
    export function communicationPhase(phase: import('../utils/brewingStatus/snapshot').CommunicationPhase): CommunicationAction {
        return {type: ActionTypes.COMMUNICATION_PHASE, payload: {phase}};
    }

    export type AllProductionActions =
        CommunicationAction |
        GetTemperatures |
        SetTemperatures |
        SetAgitatorSpeed |
        SetAgitatorIsRunning |
        StartWaterFillingSuccess |
        StartWaterFilling |
        StopWaterFilling |
        StopWaterFillingFinished |
        ToggleAgitatorSuccess |
        ToggleAgitator |
        SetBrewingStatus |
        StartPolling |
        StopPolling |
        Confirm |
        ConfirmSuccess |
        ConfirmFailure |
        SendBrewingData |
        BrewingStartFailure |
        CheckIsBackendAvailable |
        IsBackendAvailable |
        SetWaterStatus |
        NextProcedureStep |
        NextProcedureStepSuccess |
        NextProcedureStepFailure |
        WebSocketConnect |
        WebSocketDisconnect |
        OverheatReceived |
        BrewSessionRunningReceived |
        SocketConnectionChanged | HeatingRunningChanged | AgitatorStateChanged | AlarmStateChanged | TemperatureSensorStateChanged | TemperatureSensorsChanged | CalibrationChanged | AgitatorDefaultsChanged |
        BrewRecoveryStateChanged | ResumeBrewRecovery | ResumeBrewRecoverySuccess | ResumeBrewRecoveryFailure |
        DiscardBrewRecovery | DiscardBrewRecoverySuccess | DiscardBrewRecoveryFailure;

    export function setWaterStatus(aWaterStatus: WaterStatus): ProductionActions.SetWaterStatus {
        return {
            type: ActionTypes.SET_WATER_STATUS,
            payload: {waterStatus: aWaterStatus}
        }
    }

    export function isBackenAvailable(aBackenAvailable: BackendAvailable): ProductionActions.IsBackendAvailable {
        return {
            type: ActionTypes.IS_BACKEND_AVAILABLE,
            payload: {isBackenAvailable: aBackenAvailable}
        }
    }

    export function checkIsBackenAvailable(): ProductionActions.CheckIsBackendAvailable {
        return {
            type: ActionTypes.CHECK_IS_BACKEND_AVAILABLE,


        }
    }

    export function confirm(aConfirmState: ConfirmStates, quantities?: MashQuantities): ProductionActions.Confirm {
        return {
            type: ActionTypes.CONFIRM,
            payload: {confirmState: aConfirmState, ...(quantities && {quantities})}
        }
    }

    export function confirmSuccess(): ProductionActions.ConfirmSuccess {
        return {type: ActionTypes.CONFIRM_SUCCESS}
    }

    export function confirmFailure(aError: string): ProductionActions.ConfirmFailure {
        return {type: ActionTypes.CONFIRM_FAILURE, payload: {error: aError}}
    }

    export function startPolling(delayInitialRead = false): StartPolling {
        return {type: ActionTypes.START_POLLING, ...(delayInitialRead ? {payload: {delayInitialRead}} : {})};
    }

    export function stopPolling(): StopPolling {
        return {
            type: ActionTypes.STOP_POLLING,
        }
    }

    export function setBrewingStatus(aBrewingStatus: BrewingStatus | undefined, source: import("../utils/brewingStatus/snapshot").StatusSource = "http", generation?: number): SetBrewingStatus {
        return {
            type: ActionTypes.SET_BREWING_STATUS,
            payload: {brewingStatus: aBrewingStatus, source, generation}
        }
    }

    export function sendBrewingData(aBrewingData: BrewingData, ambientTemperatureC?: number): SendBrewingData {
        return {
            type: ActionTypes.SEND_BREWING_DATA,
            payload: {brewingData: aBrewingData, ...(ambientTemperatureC === undefined ? {} : {ambientTemperatureC})}
        }
    }
    export function brewingStartFailure(error: string): BrewingStartFailure { return {type: ActionTypes.BREWING_START_FAILURE, payload: {error}} }

    export function toggleAgitatorSuccess(aIsSuccess: boolean): ToggleAgitatorSuccess {
        return {
            type: ActionTypes.TOGGLE_AGITATOR_SUCCESS,
            payload: {isToggleAgitatorSuccess: aIsSuccess}
        }
    }

    export function startWaterFilling(aLiters: number, mode?: WaterFillMode): StartWaterFilling {
        return {
            type: ActionTypes.START_WATER_FILLING,
            payload: {liters: aLiters, ...(mode ? {mode} : {})}
        }
    }

    export function stopWaterFilling(): StopWaterFilling {
        return {type: ActionTypes.STOP_WATER_FILLING};
    }

    export function stopWaterFillingFinished(success: boolean, waterStatus?: WaterStatus, error?: string): StopWaterFillingFinished {
        return {type: ActionTypes.STOP_WATER_FILLING_FINISHED, payload: {success, waterStatus, error}};
    }

    export function startWaterFillingSuccess(aIsSuccessful: boolean): StartWaterFillingSuccess {
        return {
            type: ActionTypes.START_WATER_FILLING_SUCCESS,
            payload: {isWaterFillingSuccessful: aIsSuccessful}
        }
    }

    export function setAgitatorIsRunning(aAgitatorIsRunning: ToggleState): SetAgitatorIsRunning {
        return {
            type: ActionTypes.SET_AGITATOR_IS_RUNNING,
            payload: {agitatorIsRunning: aAgitatorIsRunning}
        }
    }

    export function toggleAgitator(aAgitatorState: MashAgitatorStates): ToggleAgitator {
        return {
            type: ActionTypes.TOGGLE_AGITATOR,
            payload: {
                agitatorState: aAgitatorState
            }
        }
    }

    export function setAgitatorSpeed(aAgitatorSpeed: number): SetAgitatorSpeed {
        return {
            type: ActionTypes.SET_AGITATOR_SPEED,
            payload: {agitatorSpeed: aAgitatorSpeed}
        }
    }

    export function getTemperatures(): GetTemperatures {
        return {
            type: ActionTypes.GET_TEMPERATURES,
        }
    }

    export function setTemperature(aTemperature: number): SetTemperatures {
        return {
            type: ActionTypes.SET_TEMPERATURE,
            payload: {temperature: aTemperature}
        }
    }

    export function nextProcedureStep(): NextProcedureStep {
        return {
            type: ActionTypes.NEXT_PROCEDURE_STEP
        };
    }
    export function nextProcedureStepSuccess(): NextProcedureStepSuccess {
        return {
            type: ActionTypes.NEXT_PROCEDURE_STEP_SUCCESS
        };
    }
    export function nextProcedureStepFailure(error: any): NextProcedureStepFailure {
        return {
            type: ActionTypes.NEXT_PROCEDURE_STEP_FAILURE,
            payload: { error }
        };
    }

    export function waterFillingFailure(error: unknown, waterStatus?: WaterStatus): StartWaterFillingSuccess {
        return {type: ActionTypes.START_WATER_FILLING_SUCCESS, payload: {
            isWaterFillingSuccessful: false,
            error: error instanceof Error ? error.message : String(error),
            ...(waterStatus ? {waterStatus} : {})
        }};
    }

    export function webSocketConnect(): WebSocketConnect {
        return {
            type: ActionTypes.WEBSOCKET_CONNECT
        };
    }

    export function webSocketDisconnect(): WebSocketDisconnect {
        return {
            type: ActionTypes.WEBSOCKET_DISCONNECT
        };
    }

    export function overheatReceived(data: any): OverheatReceived {
        return {
            type: ActionTypes.OVERHEAT_RECEIVED,
            payload: { data }
        };
    }

    export function brewSessionRunningReceived(): BrewSessionRunningReceived {
        return {
            type: ActionTypes.BREW_SESSION_RUNNING_RECEIVED
        };
    }

    export function socketConnectionChanged(connected: boolean, socketId?: string): SocketConnectionChanged {
        return {
            type: ActionTypes.SOCKET_CONNECTION_CHANGED,
            payload: {connected, socketId}
        };
    }
    export const heatingRunningChanged = (payload: HeatingRunningState): HeatingRunningChanged => ({type: ActionTypes.HEATING_RUNNING_CHANGED, payload});
    export const agitatorStateChanged = (payload: AgitatorRealtimeState): AgitatorStateChanged => ({type: ActionTypes.AGITATOR_STATE_CHANGED, payload});
    export const alarmStateChanged = (payload: AlarmRealtimeState): AlarmStateChanged => ({type: ActionTypes.ALARM_STATE_CHANGED, payload});
    export const temperatureSensorStateChanged = (payload: TemperatureSensorRealtimeState): TemperatureSensorStateChanged => ({type: ActionTypes.TEMPERATURE_SENSOR_STATE_CHANGED, payload});
    export const calibrationChanged = (payload: CalibrationSession | null): CalibrationChanged => ({type: ActionTypes.CALIBRATION_CHANGED, payload});
    export const temperatureSensorsChanged = (payload: TemperatureSensorsSnapshot): TemperatureSensorsChanged => ({type: ActionTypes.TEMPERATURE_SENSORS_CHANGED, payload});
    export const agitatorDefaultsChanged = (payload: AgitatorSettings): AgitatorDefaultsChanged => ({type: ActionTypes.AGITATOR_DEFAULTS_CHANGED, payload});
    export const brewRecoveryStateChanged = (payload: BrewRecoverySnapshot): BrewRecoveryStateChanged => ({type: ActionTypes.BREW_RECOVERY_STATE_CHANGED, payload});
    export const resumeBrewRecovery = (): ResumeBrewRecovery => ({type: ActionTypes.RESUME_BREW_RECOVERY});
    export const resumeBrewRecoverySuccess = (requestGeneration: number): ResumeBrewRecoverySuccess => ({type: ActionTypes.RESUME_BREW_RECOVERY_SUCCESS, payload: {requestGeneration}});
    export const resumeBrewRecoveryFailure = (error: string, requestGeneration: number): ResumeBrewRecoveryFailure => ({type: ActionTypes.RESUME_BREW_RECOVERY_FAILURE, payload: {error, requestGeneration}});
    export const discardBrewRecovery = (): DiscardBrewRecovery => ({type: ActionTypes.DISCARD_BREW_RECOVERY});
    export const discardBrewRecoverySuccess = (requestGeneration: number): DiscardBrewRecoverySuccess => ({type: ActionTypes.DISCARD_BREW_RECOVERY_SUCCESS, payload: {requestGeneration}});
    export const discardBrewRecoveryFailure = (error: string, requestGeneration: number): DiscardBrewRecoveryFailure => ({type: ActionTypes.DISCARD_BREW_RECOVERY_FAILURE, payload: {error, requestGeneration}});
}
