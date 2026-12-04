import {lastValueFrom, merge, Subject, toArray} from 'rxjs';
import {BeerActions} from '../actions/actions';
import {PdfReportRepository} from '../repositorys/PdfReportRepository';
import {downloadPdf} from '../utils/downloadPdf';
import {generateFinishedBrewsPdfEpic, generateShoppingListPdfEpic} from './beerEpics';

jest.mock('../repositorys/PdfReportRepository', () => ({
    PdfReportRepository: {shoppingList: jest.fn(), finishedBrews: jest.fn()},
}));
jest.mock('../utils/downloadPdf', () => ({downloadPdf: jest.fn()}));

it('ignores a duplicate export while allowing the other report and reports failures independently', async () => {
    const failed = BeerActions.generateFinishedBrewsPdfFailure('Bitte die Auswahl einschränken.');
    const download = {blob: new Blob(['%PDF-1.4']), filename: 'Bier.pdf'};
    let finish!: (value: typeof download) => void;
    const shopping = jest.mocked(PdfReportRepository.shoppingList).mockReturnValue(new Promise(resolve => {
        finish = resolve;
    }));
    const history = jest.mocked(PdfReportRepository.finishedBrews)
        .mockRejectedValue(new Error(failed.payload.error));

    const actions = new Subject<BeerActions.AllBeerActions>();
    const results = lastValueFrom(merge(
        generateShoppingListPdfEpic(actions), generateFinishedBrewsPdfEpic(actions)
    ).pipe(toArray()));
    const shoppingParams = {beerId: 'beer', volume: 20, efficiency: 75};
    const historyParams = {year: '2026', active: 'all'} as const;

    actions.next(BeerActions.generateShoppingListPdf(shoppingParams));
    actions.next(BeerActions.generateShoppingListPdf(shoppingParams));
    actions.next(BeerActions.generateFinishedBrewsPdf(historyParams));
    expect(shopping).toHaveBeenCalledTimes(1);
    expect(shopping).toHaveBeenCalledWith(shoppingParams);
    expect(history).toHaveBeenCalledWith(historyParams);
    finish(download);
    actions.complete();

    expect(await results).toEqual([failed, BeerActions.generateShoppingListPdfSuccess()]);
    expect(downloadPdf).toHaveBeenCalledTimes(1);
    expect(downloadPdf).toHaveBeenCalledWith(download.blob, download.filename);
});
