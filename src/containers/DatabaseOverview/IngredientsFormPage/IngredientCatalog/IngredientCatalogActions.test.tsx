import React from "react";
import {act, fireEvent, render, screen, waitFor} from "@testing-library/react";
import {saveAs} from "file-saver";
import {CatalogReport, IngredientCatalogRepository} from "../../../../repositorys/IngredientCatalogRepository";
import {IngredientCatalogActions} from "./IngredientCatalogActions";

jest.mock("file-saver", () => ({saveAs: jest.fn()}));
jest.mock("../../../../repositorys/IngredientCatalogRepository", () => ({
    IngredientCatalogRepository: {validate: jest.fn(), import: jest.fn(), download: jest.fn()},
    catalogStatuses: ["new", "identical", "conflict", "invalid"],
    catalogFailure: async (cause: {response?: {data?: object}}) => cause.response?.data ?? {},
}));

const catalogFile = new File(["{}"], "malts.json", {type: "application/json"});
const preview: CatalogReport = {
    canImport: true, applied: false,
    categories: {malts: {
        counts: {new: 1, identical: 0, conflict: 0, invalid: 0},
        records: [{row: 1, label: "Pilsner", id: 8, status: "new"}],
    }},
};
const conflict: CatalogReport = {
    canImport: false, applied: false,
    categories: {malts: {
        counts: {new: 0, identical: 0, conflict: 1, invalid: 0},
        records: [{row: 1, label: "Pilsner", status: "conflict", message: "Die ID ist belegt."}],
    }},
};

function select(file = catalogFile) {
    fireEvent.change(screen.getByLabelText("Katalogdateien"), {target: {files: [file]}});
}

function openImport() {
    const refresh = jest.fn();
    render(<IngredientCatalogActions refresh={refresh}/>);
    fireEvent.click(screen.getByRole("button", {name: "Importieren"}));
    select();
    return refresh;
}

beforeEach(() => jest.clearAllMocks());

it("requires a preview and confirmation, suppresses duplicate requests and refreshes once", async () => {
    (IngredientCatalogRepository.validate as jest.Mock).mockResolvedValue(preview);
    let resolveImport: (report: CatalogReport) => void = () => undefined;
    (IngredientCatalogRepository.import as jest.Mock).mockReturnValue(new Promise(resolve => {
        resolveImport = resolve;
    }));
    const refresh = openImport();
    const confirm = screen.getByRole("button", {name: "Import bestätigen"});
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByRole("button", {name: "Vorschau prüfen"}));
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(IngredientCatalogRepository.import).not.toHaveBeenCalled();
    expect(screen.getByRole("rowheader", {name: "Malz"})).toBeInTheDocument();
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(IngredientCatalogRepository.import).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", {name: "Abbrechen"})).toBeDisabled();
    await act(async () => resolveImport({...preview, applied: true}));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText("1 neuer Katalogeintrag wurde importiert.")).toBeInTheDocument();
});

it("blocks conflicts and displays the server's record detail", async () => {
    (IngredientCatalogRepository.validate as jest.Mock).mockResolvedValue(conflict);
    openImport();
    fireEvent.click(screen.getByRole("button", {name: "Vorschau prüfen"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("blockieren den Import");
    expect(screen.getByRole("button", {name: "Import bestätigen"})).toBeDisabled();
    fireEvent.click(screen.getByText("Datensätze anzeigen"));
    expect(await screen.findByText(/Die ID ist belegt/)).toBeInTheDocument();
    expect(IngredientCatalogRepository.import).not.toHaveBeenCalled();
});

it("ignores an obsolete preview after changing the selected file", async () => {
    let finish: (report: CatalogReport) => void = () => undefined;
    (IngredientCatalogRepository.validate as jest.Mock).mockReturnValue(new Promise(resolve => {
        finish = resolve;
    }));
    openImport();
    fireEvent.click(screen.getByRole("button", {name: "Vorschau prüfen"}));
    const signal = (IngredientCatalogRepository.validate as jest.Mock).mock.calls[0][1] as AbortSignal;
    select(new File(["[]"], "hops.json"));
    expect(signal.aborted).toBe(true);
    await act(async () => finish(preview));
    expect(screen.getByRole("button", {name: "Import bestätigen"})).toBeDisabled();
    expect(screen.queryByRole("rowheader", {name: "Malz"})).not.toBeInTheDocument();
});

it("displays a conflict detected during confirmation without refreshing", async () => {
    (IngredientCatalogRepository.validate as jest.Mock).mockResolvedValue(preview);
    (IngredientCatalogRepository.import as jest.Mock).mockRejectedValue({
        response: {data: {message: "Der Katalog wurde zwischenzeitlich geändert.", report: conflict}},
    });
    const refresh = openImport();
    fireEvent.click(screen.getByRole("button", {name: "Vorschau prüfen"}));
    await waitFor(() => expect(screen.getByRole("button", {name: "Import bestätigen"})).toBeEnabled());
    fireEvent.click(screen.getByRole("button", {name: "Import bestätigen"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("zwischenzeitlich geändert");
    expect(screen.getByRole("button", {name: "Import bestätigen"})).toBeDisabled();
    expect(refresh).not.toHaveBeenCalled();
});

it("downloads a ZIP and exposes structured download errors", async () => {
    const zip = new Blob(["ZIP"], {type: "application/zip"});
    (IngredientCatalogRepository.download as jest.Mock)
        .mockResolvedValueOnce(zip).mockRejectedValueOnce({response: {data: {message: "Transfer ist deaktiviert."}}});
    render(<IngredientCatalogActions refresh={jest.fn()}/>);
    fireEvent.click(screen.getByRole("button", {name: "Exportieren"}));
    await waitFor(() => expect(saveAs).toHaveBeenCalledWith(zip, "zutatenkatalog.zip"));
    fireEvent.click(await screen.findByRole("button", {name: "Exportieren"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("Transfer ist deaktiviert");
    expect(saveAs).toHaveBeenCalledTimes(1);
});
