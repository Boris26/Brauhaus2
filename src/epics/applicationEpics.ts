import {ofType} from 'redux-observable';
import {from} from 'rxjs';
import {filter, map, mergeMap, take} from 'rxjs/operators';
import {ApplicationActions, ProductionActions} from '../actions/actions';
import {FermentationActions} from '../actions/fermentation.actions';

/** Start infrastructure that belongs to the application rather than a rendered view. */
export const applicationStartupEpic$ = (action$: any) => action$.pipe(
  ofType(ApplicationActions.ActionTypes.APPLICATION_START),
  mergeMap(() => from([
    ...(process.env.REACT_APP_CONTROLLER_AVAILABLE === 'false' ? [] : [ProductionActions.checkIsBackenAvailable()]),
    ...(process.env.REACT_APP_FERMENTATION_GATEWAY_AVAILABLE === 'false' ? [] : [FermentationActions.gatewayConnect()]),
  ])),
);

/** Discover the controller once. The existing Socket.IO manager owns later reconnects. */
export const controllerSocketLifecycleEpic$ = (action$: any) => action$.pipe(
  ofType(ProductionActions.ActionTypes.IS_BACKEND_AVAILABLE),
  filter((action: ProductionActions.IsBackendAvailable) => action.payload.isBackenAvailable.isBackenAvailable),
  take(1),
  map(() => ProductionActions.webSocketConnect()),
);

export const applicationEpics = [applicationStartupEpic$, controllerSocketLifecycleEpic$];
