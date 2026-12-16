import {PdfReportRepository} from '../repositorys/PdfReportRepository';
import {downloadPdf} from '../utils/downloadPdf';
import { ofType } from 'redux-observable';
import {of, from} from 'rxjs';
import { catchError, concatMap, exhaustMap, groupBy, map, mergeMap, switchMap } from 'rxjs/operators';
import {ApplicationActions, BeerActions, ProductionActions} from '../actions/actions';
import { BeerRepository } from '../repositorys/BeerRepository';
import {Beer} from "../model/Beer";
import { extractBeerErrorMessage, resolveSubmittedBeer } from "../utils/beerSubmission";
import {FinishedBrew, FinishedBrewUpdate} from "../model/FinishedBrew";
import {FinishedBeerRepository} from "../repositorys/FinishedBeerRepository";
import {getRecipeImportErrorMessage} from '../utils/recipeImport';
import {lifecycleErrorMessage} from '../utils/brewLifecycle';
import {eBrewState, FermentationPhases, isActiveFermentation} from '../enums/eBrewState';
import {FermentationActions} from '../actions/fermentation.actions';
import {RootState} from '../reducers/rootReducer';
import {FermentationRepository} from '../repositorys/FermentationRepository';
import {fermentationStartTime} from '../utils/fermentationCharts';
import {withMeasuredResidualExtract} from '../utils/fermentationPlato';

/**
 * Epic to handle the GET_BEERS action.
 * @param action$ - The stream of actions.
 */
export const getBeersEpic = (action$: any) =>
    action$.pipe(
        ofType(BeerActions.ActionTypes.GET_BEERS),
        switchMap(() =>
            from(BeerRepository.getBeers()).pipe(map((beers: Beer[]) =>BeerActions.getBeersSuccess(beers)),
                catchError((aError: Error) =>
                    from([
                        BeerActions.getBeersFailure(),
                        ApplicationActions.openErrorDialog(
                            true,
                            "Bier fehler",
                            "Get Bier: " + aError.message
                        )
                    ])
                )
            )
        )
    );

export const getFinishedBeersEpic = (action$: any) =>
    action$.pipe(
        ofType(BeerActions.ActionTypes.GET_FINISHED_BEERS),
        switchMap(() =>
        from(FinishedBeerRepository.getFinishedBeers()).pipe(
            map((finishedBeers: FinishedBrew[]) => BeerActions.getFinishedBeersSuccess(finishedBeers)),
            catchError((aError) => from([
                BeerActions.getFinishedBeersFailure(),
                ApplicationActions.openErrorDialog(
                    true,
                    "Bier fehler",
                    "Get Fertiges Bier: " + aError.message
                )
            ]))
        )
        )
    );

export const submitBeerEpic = (aAction$: any) =>
    aAction$.pipe(
        ofType(BeerActions.ActionTypes.SUBMIT_BEER),
        exhaustMap((aAction: any) =>
            from(BeerRepository.submitBeer(aAction.payload.beer)).pipe(
                map((aResponse) => BeerActions.submitBeerSuccess(resolveSubmittedBeer(aAction.payload.beer, aResponse))),
                catchError((aError: Error) =>
                    from([
                        BeerActions.isSubmitSuccessful(false, extractBeerErrorMessage(aError, "Bier konnte nicht gespeichert werden"), "error"),
                        ApplicationActions.openErrorDialog(
                            true,
                            "Bier fehler",
                            extractBeerErrorMessage(aError, "Bier konnte nicht gespeichert werden")
                        )
                    ])
                )
            )
        )
    );

export const deleteFinishedBeerEpic = (action$: any) =>
  action$.pipe(
    ofType(BeerActions.ActionTypes.DELETE_FINISHED_BEER),
    groupBy((action: any) => action.payload.finishedBrewId),
    mergeMap((actionsForBrew$: any) => actionsForBrew$.pipe(exhaustMap((action: any) =>
      from(FinishedBeerRepository.deleteFinishedBeer(action.payload.finishedBrewId)).pipe(
        map(() => BeerActions.deleteFinishedBeerSuccess(true, action.payload.finishedBrewId)),
          catchError((aError: Error) =>
              from([
                  BeerActions.deleteFinishedBeerFailure(action.payload.finishedBrewId, aError.message),
                  ApplicationActions.openErrorDialog(
                      true,
                      "Fertige Bier fehler",
                      "Fertiges Bier konnte nicht gelöscht werden: " + aError.message
                  )
              ])
          )
      ))
    ))
  );

export const updateFinishedBeerEpic = (action$: any, state$?: {value: RootState}) =>
  action$.pipe(
    ofType(BeerActions.ActionTypes.UPDATE_ACTIVE_BEER),
    groupBy((action: any) => action.payload.beer.id),
    mergeMap((actionsForBrew$: any) => actionsForBrew$.pipe(
      exhaustMap((action: any) => {
        const submitted: FinishedBrewUpdate = action.payload.beer;
        const previous = state$?.value.beerDataReducer.finishedBrews?.find(brew => brew.id === submitted.id);
        const save = async (): Promise<FinishedBrew> => {
          let beer = submitted;
          if (previous && FermentationPhases.includes(previous.state) && 'state' in submitted && submitted.state === eBrewState.FINISHED) {
            if (state$?.value.fermentationReducer?.savingMeasurementIds?.includes(beer.id)) {
              throw new Error('Eine Messung wird gerade gespeichert. Bitte versuche den Abschluss danach erneut.');
            }
            const measurements = await FermentationRepository.getMeasurementsAfter(beer.id).catch(() => {
              throw new Error('Die Gärungsmessungen konnten für den Abschluss nicht geladen werden. Bitte versuche es erneut.');
            });
            const endedAt = new Date(submitted.endDate ?? Date.now()).getTime();
            const guidance = state$?.value.fermentationReducer?.guidanceByBrewId?.[beer.id];
            beer = withMeasuredResidualExtract(submitted, measurements, Number.isFinite(endedAt) ? endedAt : Date.now(), fermentationStartTime(previous, guidance));
          }
          return action.payload.phaseParameters === undefined
            ? FinishedBeerRepository.updateFinishedBeer(beer)
            : FinishedBeerRepository.updateFinishedBeer(beer, action.payload.phaseParameters);
        };
        return from(save()).pipe(
          mergeMap((beer) => {
            if (!beer || beer.id !== action.payload.beer.id || !Object.values(eBrewState).includes(beer.state)) {
              throw new Error('Die Update-Antwort enthält keinen gültigen Sudstatus.');
            }
            const success = BeerActions.updateFinishedBrewSuccess(beer, action.payload.beer.id);
            const needsDeviceRefresh = previous && beer.id === previous.id
              && isActiveFermentation(previous.state) !== isActiveFermentation(beer.state)
              && Object.keys(state$?.value.fermentationReducer?.byBrewId ?? {}).length > 0;
            const refreshActions = needsDeviceRefresh && state$?.value.fermentationReducer?.byBrewId[previous.id];
            const refreshPhaseHistory = Boolean(state$?.value.fermentationReducer?.guidanceByBrewId?.[beer.id]);
            return of(success, ...(needsDeviceRefresh ? [FermentationActions.refreshDevices()] : []),
              ...(refreshActions ? [FermentationActions.refreshActions(previous.id)] : []),
              ...(refreshPhaseHistory ? [FermentationActions.refreshPhases(beer.id)] : []));
          }),
          catchError((aError: Error) => from([
              BeerActions.updateFinishedBrewFailure(action.payload.beer.id, lifecycleErrorMessage(aError)),
              ApplicationActions.openErrorDialog(true, "Statuswechsel nicht möglich", lifecycleErrorMessage(aError))
          ]))
        );
      })
    ))
  )
;

export const startFermentationEpic = (action$: any, state$?: {value: RootState}) =>
  action$.pipe(
    ofType(BeerActions.ActionTypes.START_FERMENTATION),
    groupBy((action: any) => action.payload.finishedBrewId),
    mergeMap((actionsForBrew$: any) => actionsForBrew$.pipe(
      exhaustMap((action: any) => {
        const requestedId = action.payload.finishedBrewId;
        const startRequest = action.payload.phaseParameters === undefined
          ? FinishedBeerRepository.startFermentation(requestedId)
          : FinishedBeerRepository.startFermentation(requestedId, action.payload.phaseParameters);
        return from(startRequest).pipe(
          mergeMap((beer) => of(BeerActions.startFermentationSuccess(beer, requestedId),
            ...(state$?.value.fermentationReducer?.guidanceByBrewId?.[requestedId] ? [FermentationActions.refreshPhases(requestedId)] : []))),
          catchError((aError: Error) => from([
            BeerActions.startFermentationFailure(requestedId, lifecycleErrorMessage(aError)),
            ApplicationActions.openErrorDialog(true, "Gärung konnte nicht gestartet werden", lifecycleErrorMessage(aError))
          ]))
        );
      })
    ))
  );

export const sendNewFinishedBeerEpic = (action$: any) =>
    action$.pipe(
        ofType(BeerActions.ActionTypes.ADD_FINISHED_BREW),
        exhaustMap(({payload}: BeerActions.AddFinishedBrew) => {
            const {phaseParameters, fermentationActions, ...brewFields} = payload.finishedBrew;
            return from(FinishedBeerRepository.sendNewFinishedBeer(payload.finishedBrew)).pipe(
                concatMap((beer) =>
                    from([
                        BeerActions.addFinishedBrewSuccess({
                            ...brewFields,
                            ...beer
                        }),
                        ProductionActions.setBrewingStatus(undefined),
                        BeerActions.setBeerToBrew(undefined),

                    ])
                ),
                catchError((aError: Error) =>
                    from([
                        BeerActions.addFinishedBrewFailure(aError.message),
                        ApplicationActions.openErrorDialog(
                            true,
                            "Bier fehler",
                            "Fertiges Bier: " + aError.message
                        )
                    ])
                )
            );
        })
    );

const pdfErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : 'Das PDF konnte nicht heruntergeladen werden.';

export const generateFinishedBrewsPdfEpic = (action$: any) =>
    action$.pipe(
        ofType(BeerActions.ActionTypes.GENERATE_FINISHED_BREWS_PDF),
        exhaustMap((action: BeerActions.GenerateFinishedBrewsPdf) =>
            from(PdfReportRepository.finishedBrews(action.payload)).pipe(
                map(({blob, filename}) => {
                    downloadPdf(blob, filename);
                    return BeerActions.generateFinishedBrewsPdfSuccess();
                }),
                catchError(error => of(BeerActions.generateFinishedBrewsPdfFailure(pdfErrorMessage(error))))
            )
        )
    );

export const generateShoppingListPdfEpic = (action$: any) =>
    action$.pipe(
        ofType(BeerActions.ActionTypes.GENERATE_SHOPPING_LIST_PDF),
        exhaustMap((action: BeerActions.GenerateShoppingListPdf) =>
            from(PdfReportRepository.shoppingList(action.payload)).pipe(
                map(({blob, filename}) => {
                    downloadPdf(blob, filename);
                    return BeerActions.generateShoppingListPdfSuccess();
                }),
                catchError(error => of(BeerActions.generateShoppingListPdfFailure(pdfErrorMessage(error))))
            )
        )
    );

export const importBeerEpic = (aAction$: any) =>
    aAction$.pipe(
        ofType(BeerActions.ActionTypes.IMPORT_BEER),
        mergeMap((aAction: any) =>
            from(BeerRepository.importBeer(aAction.payload.request)).pipe(
                map((result) => BeerActions.addImportedBeer(result)),
                catchError((aError) => of(BeerActions.importBeerFailed(getRecipeImportErrorMessage(aError))))
            )
        )
    );

export const deleteBeerEpic = (action$: any) =>
    action$.pipe(
        ofType(BeerActions.ActionTypes.DELETE_BEER),
        mergeMap((action: any) =>
            from(BeerRepository.deleteBeer(action.payload.beerId)).pipe(
                map(() => BeerActions.deleteBeerSuccess(action.payload.beerId)),
                catchError((aError: Error) =>
                    from([
                        ApplicationActions.openErrorDialog(
                            true,
                            "Bier fehler",
                            "Bier konnte nicht gelöscht werden: " + aError.message
                        )
                    ])
                )
            )
        )
    );


export const beerEpics = [
  getBeersEpic,
  submitBeerEpic,
  getFinishedBeersEpic,
  deleteFinishedBeerEpic,
  updateFinishedBeerEpic,
  startFermentationEpic,
  sendNewFinishedBeerEpic,
  generateFinishedBrewsPdfEpic,
  generateShoppingListPdfEpic,
  importBeerEpic,
  deleteBeerEpic
];
