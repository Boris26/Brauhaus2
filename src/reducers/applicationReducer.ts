import type {FinishedBrewsReport} from '../model/PdfReport';
import {ApplicationActions} from '../actions/actions';
import {Views} from '../enums/eViews';
import { resolveInitialView } from '../utils/viewRoutes';
import {resolveAllowedView} from '../utils/viewConfig';
import {getUiMode} from '../utils/uiMode';
import { getStoredDebugMode } from '../utils/debugMode';
import AllApplicationActions = ApplicationActions.AllApplicationActions;
import ActionTypes = ApplicationActions.ActionTypes;

export const MAX_APPLICATION_MESSAGES = 100;

export interface ApplicationReducerState {
    view: Views;
    finishedBrewsFilters: FinishedBrewsReport;
    errorDialogHeader: string;
    errorDialogMessage: string;
    errorDialogOpen: boolean;
    message?: string[];
    debug: boolean;
}

export const initialApplicationState: ApplicationReducerState = {
    view: resolveInitialView(),
    finishedBrewsFilters: {active: 'all'},
    errorDialogHeader: '',
    errorDialogMessage: '',
    errorDialogOpen: false,
    message: [],
    debug: getStoredDebugMode(),
};

const applicationReducer = (
    aState: ApplicationReducerState = initialApplicationState,
    aAction: AllApplicationActions
) => {
    switch (aAction.type) {
        case ApplicationActions.ActionTypes.SET_VIEW: {
            return { ...aState, view: resolveAllowedView(aAction.payload.view, getUiMode()) };
        }
        case ActionTypes.SET_FINISHED_BREWS_FILTERS:
            return {...aState, finishedBrewsFilters: aAction.payload};
        case ApplicationActions.ActionTypes.OPEN_ERROR_DIALOG: {
            return {
                ...aState,
                errorDialogHeader: aAction.payload.header,
                errorDialogMessage: aAction.payload.content,
                errorDialogOpen: aAction.payload.open,
            };
        }
        case ActionTypes.SET_MESSAGE: {
            const aMessages = aState.message || [];
            const aLastMessage = aMessages.at(-1);
            const aNextMessages = aLastMessage === aAction.payload.message
                ? aMessages
                : [...aMessages, aAction.payload.message];
            return {
                ...aState,
                message: aNextMessages.slice(-MAX_APPLICATION_MESSAGES),
            };
        }

        case ApplicationActions.ActionTypes.REMOVE_MESSAGE: {
            return {
                ...aState,
                message: [],
            };
        }
        case ApplicationActions.ActionTypes.SET_DEBUG: {
            return {
                ...aState,
                debug: aAction.payload.debug,
            };
        }
        default:
            return aState;
    }
};

export default applicationReducer;
export { applicationReducer };
