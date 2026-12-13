export interface Hops
{
    id: number;
    name: string;
    type: string | null;
    alpha: number | string | null;
    description: string | null;
}

export type HopMasterData = Omit<Hops, "id">;
