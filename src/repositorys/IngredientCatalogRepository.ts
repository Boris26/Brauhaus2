import {api} from "./BaseRepository";

export const catalogStatuses = ["new", "identical", "conflict", "invalid"] as const;
export type CatalogStatus = typeof catalogStatuses[number];
export type CatalogCategory = "malts" | "hops" | "yeasts" | "additionalIngredients" | "ingredientAliases";

export interface CatalogRow {
    row: number;
    status: CatalogStatus;
    label?: string;
    id?: number;
    message?: string;
}

export interface CatalogGroup {
    counts: Record<CatalogStatus, number>;
    records: CatalogRow[];
}

export interface CatalogReport {
    categories: Partial<Record<CatalogCategory, CatalogGroup>>;
    canImport: boolean;
    applied: boolean;
}

interface CatalogFailure {
    message?: string;
    report?: CatalogReport;
}

const root = "ingredients/catalog";

async function upload(action: "validate" | "import", files: File[], signal: AbortSignal): Promise<CatalogReport> {
    const form = new FormData();
    files.forEach(file => form.append("files", file));
    const response = await api.post<CatalogReport>(root + "/" + action, form, {signal});
    return response.data;
}

export const IngredientCatalogRepository = {
    validate: (files: File[], signal: AbortSignal) => upload("validate", files, signal),
    import: (files: File[], signal: AbortSignal) => upload("import", files, signal),
    async download(signal: AbortSignal): Promise<Blob> {
        const response = await api.get<Blob>(root + "/export", {responseType: "blob", signal});
        return response.data;
    },
};

export async function catalogFailure(error: unknown): Promise<CatalogFailure> {
    const response = (error as {response?: {data?: unknown}} | null)?.response;
    let data = response?.data;
    if (data instanceof Blob) {
        try {
            data = JSON.parse(await data.text());
        } catch {
            return {};
        }
    }
    return data && typeof data === "object" ? data as CatalogFailure : {};
}
