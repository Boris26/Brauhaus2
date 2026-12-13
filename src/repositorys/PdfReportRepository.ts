import axios from 'axios';
import type {FinishedBrewsReport, ShoppingListReport} from '../model/PdfReport';
import {api} from './BaseRepository';

interface PdfDownload {
    blob: Blob;
    filename: string;
}

const downloadError = 'Das PDF konnte nicht heruntergeladen werden. Bitte erneut versuchen.';

function filenameFromHeader(header: unknown, fallback: string): string {
    if (typeof header !== 'string') return fallback;
    const utf8 = /(?:^|;)\s*filename\*=UTF-8''([^;]+)/i.exec(header);
    const plain = /(?:^|;)\s*filename=(?:"([^"]+)"|([^;]+))/i.exec(header);
    let name = plain?.[1] ?? plain?.[2];
    if (utf8) {
        try {
            name = decodeURIComponent(utf8[1]);
        } catch {
            // The ASCII attachment name is still usable.
        }
    }
    const safe = name && Array.from(name, character => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127 || '/\\<>:"|?*'.includes(character) ? '-' : character;
    }).join('').trim();
    return safe && /\.pdf$/i.test(safe) ? safe : fallback;
}

async function getPdf(path: string, params: object, fallback: string): Promise<PdfDownload> {
    try {
        const response = await api.get<Blob>(path, {params, responseType: 'blob', timeout: 60_000});
        if (response.data.type.split(';')[0] !== 'application/pdf' || !response.data.size) {
            throw new Error(downloadError);
        }
        return {blob: response.data, filename: filenameFromHeader(response.headers['content-disposition'], fallback)};
    } catch (error) {
        let message = downloadError;
        if (axios.isAxiosError(error)) {
            const blob = error.response?.data;
            if (blob instanceof Blob && blob.type.includes('json')) {
                try {
                    const result: {message?: unknown} = JSON.parse(await blob.text());
                    if (typeof result.message === 'string' && result.message.trim()) message = result.message;
                } catch {
                    // A proxy can return an unreadable error response.
                }
            }
        }
        throw new Error(message);
    }
}

export class PdfReportRepository {
    static shoppingList({beerId, volume, efficiency}: ShoppingListReport): Promise<PdfDownload> {
        return getPdf(`reports/shopping-list/${encodeURIComponent(beerId)}/pdf`, {volume, efficiency}, 'Einkaufsliste.pdf');
    }

    static finishedBrews(params: FinishedBrewsReport): Promise<PdfDownload> {
        return getPdf('reports/finished-brews/pdf', params, 'Fertig Gebraute.pdf');
    }
}
