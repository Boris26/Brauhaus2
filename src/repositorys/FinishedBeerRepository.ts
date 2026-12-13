import {BaseRepository} from "./BaseRepository";
import {FinishedBrew, FinishedBrewCreatePayload} from "../model/FinishedBrew";
import {enforceFinishedBrewStateInvariant} from '../utils/finishedBrewChanges';
import {PhaseParameters} from '../model/Fermentation';

export class FinishedBeerRepository extends BaseRepository {

    static getFinishedBeers(): Promise<FinishedBrew[]> {
        return this.get<FinishedBrew[]>("finishedbeers");
    }

    static sendNewFinishedBeer(aBeer: FinishedBrewCreatePayload): Promise<FinishedBrew> {
        return this.post<FinishedBrew>("finishedbeer", enforceFinishedBrewStateInvariant(aBeer));
    }

    static updateFinishedBeer(aBeer: FinishedBrew, phaseParameters?: PhaseParameters): Promise<FinishedBrew> {
        const beer = enforceFinishedBrewStateInvariant(aBeer);
        return this.put<FinishedBrew>("finishedbeer", phaseParameters === undefined ? beer : {...beer, phaseParameters});
    }

    static startFermentation(aBeerId: string, phaseParameters?: PhaseParameters): Promise<FinishedBrew> {
        return this.post<FinishedBrew>(`finishedbeer/${encodeURIComponent(aBeerId)}/start-fermentation`,
            phaseParameters === undefined ? undefined : {phaseParameters});
    }

    static deleteFinishedBeer(aBeerId: string): Promise<void> {
        return this.delete(`finishedbeer/${aBeerId}`);
    }
}
