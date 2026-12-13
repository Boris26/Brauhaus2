export interface Yeasts
{
    id: number;
    name: string;
    description: string | null;
    temperature: number | string | null;
    type: string | null;
    evg: number | string | null;
}

export type YeastMasterData = Omit<Yeasts, "id">;
