import {firstValueFrom, lastValueFrom, Subject, toArray} from "rxjs";
import {AdditionalIngredientsActions} from "../actions/additionalIngredients.actions";
import {HopsActions} from "../actions/hops.actions";
import {MaltsActions} from "../actions/malt.actions";
import {YeastActions} from "../actions/yeast.actions";
import {api} from "../repositorys/BaseRepository";
import {getAdditionalIngredientsEpic} from "./additionalIngredientsEpic";
import {getHopsEpic} from "./hopsEpic";
import {getMaltsEpic} from "./maltsEpic";
import {getYeastsEpic} from "./yeastEpic";

jest.mock("axios", () => ({create: () => ({get: jest.fn()})}));
const get = jest.mocked(api.get);

const malt = {id: 26, name: "Pilsner", description: "", ebc: 3};
const hop = {id: 26, name: "Cascade", description: "", type: "Aroma", alpha: 5};
const yeast = {id: 26, name: "US-05", description: "", type: "Ale", evg: 75, temperature: 18};
const additional = {id: "26", name: "Koriander", description: ""};

afterEach(() => get.mockReset());

it.each([
    ["malts", getMaltsEpic, MaltsActions.getMalts(true), [malt], MaltsActions.getMaltsSuccess([malt])],
    ["hops", getHopsEpic, HopsActions.getHops(true), [hop], HopsActions.getHopsSuccess([hop])],
    ["yeasts", getYeastsEpic, YeastActions.getYeasts(true), [yeast], YeastActions.getYeastsSuccess([yeast])],
    ["additionalingredients", getAdditionalIngredientsEpic, AdditionalIngredientsActions.getAdditionalIngredients(true),
        [additional], AdditionalIngredientsActions.getAdditionalIngredientsSuccess([additional])]
])("ignores an older %s response after a list refresh", async (path, epic, load, records, success) => {
    const olderResponse = new Subject<{data: []}>();
    get.mockReturnValueOnce(firstValueFrom(olderResponse))
        .mockResolvedValueOnce({data: records});
    const actions = new Subject<typeof load>();
    const results = lastValueFrom(epic(actions).pipe(toArray()));

    actions.next(load);
    actions.next(load);
    olderResponse.next({data: []});
    actions.complete();

    expect(get.mock.calls).toEqual([[path], [path]]);
    expect(await results).toEqual([success]);
});
