import {BaseRepository} from "./BaseRepository";
import {FinishedBrew, FinishedBrewCreatePayload, FinishedBrewUpdate} from "../model/FinishedBrew";
import {enforceFinishedBrewStateInvariant} from '../utils/finishedBrewChanges';
import {PhaseParameters} from '../model/Fermentation';

export class FinishedBeerRepository extends BaseRepository {

    static getFinishedBeers(): Promise<FinishedBrew[]> {
        return this.get<FinishedBrew[]>("finishedbeers");
    }

    static sendNewFinishedBeer(aBeer: FinishedBrewCreatePayload): Promise<FinishedBrew> {
        return this.post<FinishedBrew>("finishedbeer", enforceFinishedBrewStateInvariant(aBeer));
    }

    static updateFinishedBeer(aBeer: FinishedBrewUpdate, phaseParameters?: PhaseParameters): Promise<FinishedBrew> {
        const beer = 'state' in aBeer ? enforceFinishedBrewStateInvariant(aBeer) : aBeer;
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
