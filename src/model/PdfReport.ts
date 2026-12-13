export interface ShoppingListReport {
    beerId: string;
    volume?: number;
    efficiency?: number;
}

export interface FinishedBrewsReport {
    year?: string;
    active: 'all' | 'active' | 'inactive';
}

export interface PdfExportState {
    pending: boolean;
    error?: string;
}
