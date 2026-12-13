import {ofType} from "redux-observable";
import {ApplicationActions} from "../actions/actions";
import {catchError, mergeMap, switchMap} from "rxjs/operators";
import {from} from "rxjs";
import {getIngredientUpdateError} from "./ingredientUpdateError";
import {AdditionalIngredientsActions} from "../actions/additionalIngredients.actions";
import {AdditionalIngredientRepository} from "../repositorys/AdditionalIngredientRepository";
import {AdditionalIngredient} from "../model/AdditionalIngredient";
import {validIngredientMasterData} from "../utils/ingredientId";

export const getAdditionalIngredientsEpic = (action$: any) =>
    action$.pipe(
        ofType(AdditionalIngredientsActions.ActionTypes.GET_ADDITIONAL_INGREDIENTS),
        switchMap(() =>
            from(AdditionalIngredientRepository.getAdditionalIngredients()).pipe(
                mergeMap((aIngredients: AdditionalIngredient[]) => from([
                    AdditionalIngredientsActions.getAdditionalIngredientsSuccess(validIngredientMasterData(aIngredients))
                ])),
                catchError((aError: Error) =>
                    from([
                        ApplicationActions.openErrorDialog(
                            true,
                            "Weitere Zutaten Fehler",
                            "Get AdditionalIngredients: " + aError.message
                        )
                    ])
                )
            )
        )
    );

export const submitNewAdditionalIngredientEpic = (action$: any) =>
    action$.pipe(
        ofType(AdditionalIngredientsActions.ActionTypes.SUBMIT_NEW_ADDITIONAL_INGREDIENT),
        mergeMap((aAction: any) =>
            from(AdditionalIngredientRepository.submitAdditionalIngredient(aAction.payload.ingredient)).pipe(
                // Nach erfolgreichem Anlegen laden wir die Liste neu, damit der State sicher aktuell ist.
                mergeMap(() => from([
                    AdditionalIngredientsActions.submitNewAdditionalIngredientSuccess(),
                    AdditionalIngredientsActions.getAdditionalIngredients(true)
                ])),
                catchError((aError: Error) =>
                    from([
                        ApplicationActions.openErrorDialog(
                            true,
                            "Weitere Zutaten Fehler",
                            "Submit AdditionalIngredient: " + aError.message
                        )
                    ])
                )
            )
        )
    );

export const deleteAdditionalIngredientByIdEpic = (action$: any) =>
    action$.pipe(
        ofType(AdditionalIngredientsActions.ActionTypes.DELETE_ADDITIONAL_INGREDIENT_BY_ID),
        mergeMap((aAction: any) =>
            from(AdditionalIngredientRepository.deleteAdditionalIngredientById(aAction.payload.ingredientId)).pipe(
                mergeMap(() => from([
                    AdditionalIngredientsActions.getAdditionalIngredients(true)
                ])),
                catchError((aError: Error) =>
                    from([
                        ApplicationActions.openErrorDialog(
                            true,
                            "Weitere Zutaten Fehler",
                            "Delete AdditionalIngredient: " + aError.message
                        )
                    ])
                )
            )
        )
    );


export const updateIngredientEpic = (action$: any) =>
    action$.pipe(
        ofType(AdditionalIngredientsActions.ActionTypes.UPDATE_ADDITIONAL_INGREDIENT),
        mergeMap((action: any) => from(AdditionalIngredientRepository.updateAdditionalIngredient(action.payload.id, action.payload.data)).pipe(
            mergeMap((updated: any) => from([
                AdditionalIngredientsActions.updateAdditionalIngredientSuccess(updated),
                ApplicationActions.setMessage("Zutat erfolgreich aktualisiert.")
            ])),
            catchError((error: unknown) => from([AdditionalIngredientsActions.updateAdditionalIngredientError(getIngredientUpdateError(error))]))
        ))
    );

export const additionalIngredientsEpic = [
    getAdditionalIngredientsEpic,
    submitNewAdditionalIngredientEpic,
    deleteAdditionalIngredientByIdEpic,
    updateIngredientEpic
]
