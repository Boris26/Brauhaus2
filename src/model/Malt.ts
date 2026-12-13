export interface Malts {
    id: string | number;
    name: string;
    description: string | null;
    ebc: number | string | null;
}

export type MaltMasterData = Omit<Malts, "id">;
