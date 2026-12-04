import {AxiosError} from 'axios';
import {api} from './BaseRepository';
import {PdfReportRepository} from './PdfReportRepository';

afterEach(() => jest.restoreAllMocks());

it('requests the selected recipe and scale parameters and uses the UTF-8 attachment filename', async () => {
    const blob = new Blob(['%PDF-1.4'], {type: 'application/pdf'});
    const get = jest.spyOn(api, 'get').mockResolvedValue({
        data: blob,
        headers: {'content-disposition': 'attachment; filename=Marzen.pdf; filename*=UTF-8\'\'M%C3%A4rzen.pdf'},
    });

    await expect(PdfReportRepository.shoppingList({beerId: 'recipe & 1', volume: 20, efficiency: 65}))
        .resolves.toEqual({blob, filename: 'Märzen.pdf'});
    expect(get).toHaveBeenCalledWith('reports/shopping-list/recipe%20%26%201/pdf', {
        params: {volume: 20, efficiency: 65}, responseType: 'blob', timeout: 60_000,
    });
});

it('passes only the finished-brew filters and rejects a successful HTML response from the proxy', async () => {
    const get = jest.spyOn(api, 'get').mockResolvedValue({data: new Blob(['<html>'], {type: 'text/html'}), headers: {}});
    await expect(PdfReportRepository.finishedBrews({year: '2026', active: 'inactive'}))
        .rejects.toThrow('Das PDF konnte nicht heruntergeladen werden');
    expect(get).toHaveBeenCalledWith('reports/finished-brews/pdf', {
        params: {year: '2026', active: 'inactive'}, responseType: 'blob', timeout: 60_000,
    });
});

it('makes a JSON error message readable when the request uses blob mode', async () => {
    const blob = Object.assign(new Blob([], {type: 'application/json'}), {
        text: async () => JSON.stringify({message: 'Das Rezept wurde nicht gefunden.'}),
    });
    const error = Object.assign(new AxiosError('Not found'), {response: {data: blob}});
    jest.spyOn(api, 'get').mockRejectedValue(error);
    await expect(PdfReportRepository.shoppingList({beerId: 'missing'}))
        .rejects.toThrow('Das Rezept wurde nicht gefunden.');
});
