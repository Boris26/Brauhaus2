import {Subject} from 'rxjs';
import {take, toArray} from 'rxjs/operators';
import {ApplicationActions, ProductionActions} from '../actions/actions';
import {FermentationActionTypes} from '../actions/fermentation.actions';
import {applicationStartupEpic$, controllerSocketLifecycleEpic$} from './applicationEpics';

const availability = (isAvailable: boolean) => ProductionActions.isBackenAvailable({
  isBackenAvailable: isAvailable,
  statusText: '',
});

describe('application startup', () => {
  it('starts availability discovery and the independent fermentation gateway, but not the controller socket', done => {
    const action$ = new Subject<any>();
    applicationStartupEpic$(action$).pipe(take(2), toArray()).subscribe((actions: any[]) => {
      expect(actions.map((action: any) => action.type)).toEqual([
        ProductionActions.ActionTypes.CHECK_IS_BACKEND_AVAILABLE,
        FermentationActionTypes.GATEWAY_CONNECT,
      ]);
      expect(actions).not.toContainEqual(ProductionActions.webSocketConnect());
      done();
    });

    action$.next(ApplicationActions.applicationStart());
  });
});

it('does not open remote infrastructure in database-only development mode', () => {
  const priorController = process.env.REACT_APP_CONTROLLER_AVAILABLE;
  const priorGateway = process.env.REACT_APP_FERMENTATION_GATEWAY_AVAILABLE;
  process.env.REACT_APP_CONTROLLER_AVAILABLE = 'false';
  process.env.REACT_APP_FERMENTATION_GATEWAY_AVAILABLE = 'false';
  try {
    const action$ = new Subject<any>();
    const emitted = jest.fn();
    const subscription = applicationStartupEpic$(action$).subscribe(emitted);
    action$.next(ApplicationActions.applicationStart());
    expect(emitted).not.toHaveBeenCalled();
    subscription.unsubscribe();
  } finally {
    if (priorController === undefined) delete process.env.REACT_APP_CONTROLLER_AVAILABLE;
    else process.env.REACT_APP_CONTROLLER_AVAILABLE = priorController;
    if (priorGateway === undefined) delete process.env.REACT_APP_FERMENTATION_GATEWAY_AVAILABLE;
    else process.env.REACT_APP_FERMENTATION_GATEWAY_AVAILABLE = priorGateway;
  }
});

describe('controller socket availability lifecycle', () => {
  it('creates one manager after positive discovery and lets it own later reconnects', () => {
    const action$ = new Subject<any>();
    const actions: any[] = [];
    controllerSocketLifecycleEpic$(action$).subscribe((action: any) => actions.push(action));
    action$.next(availability(false));
    expect(actions).toEqual([]);
    [true, true, false, true].forEach(value => action$.next(availability(value)));
    expect(actions).toEqual([ProductionActions.webSocketConnect()]);
  });
});
