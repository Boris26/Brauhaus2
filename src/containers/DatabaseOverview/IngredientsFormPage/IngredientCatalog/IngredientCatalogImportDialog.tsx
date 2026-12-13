import React, {useEffect, useRef, useState} from "react";
import {Button} from "@mui/material";
import {AppDialog, DialogCancelButton} from "../../../../components/AppDialog/AppDialog";
import {
    CatalogCategory, CatalogGroup, CatalogReport, catalogFailure, catalogStatuses, IngredientCatalogRepository,
} from "../../../../repositorys/IngredientCatalogRepository";
import "./IngredientCatalog.css";

const categories: Record<CatalogCategory, string> = {
    malts: "Malz", hops: "Hopfen", yeasts: "Hefe", additionalIngredients: "Weitere Zutaten", ingredientAliases: "Aliase",
};
const statusLabels = {new: "Neu", identical: "Identisch", conflict: "Konflikt", invalid: "Ungültig"};
const PAGE_SIZE = 30;

function GroupDetails({group}: {group: CatalogGroup}) {
    const [page, setPage] = useState(0);
    const [open, setOpen] = useState(false);
    const end = (page + 1) * PAGE_SIZE;
    return <details onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>Datensätze anzeigen</summary>
        {open && <>
            <ul className="ingredient-catalog-rows">
                {group.records.slice(page * PAGE_SIZE, end).map(row => (
                    <li key={row.row}>
                        <span className="ingredient-catalog-record-label">
                            {row.label || "Zeile " + row.row}{row.id !== undefined ? " · ID " + row.id : ""}
                        </span>
                        <span><strong>{statusLabels[row.status]}</strong>{row.message && " · " + row.message}</span>
                    </li>
                ))}
            </ul>
            {group.records.length > PAGE_SIZE && <div className="ingredient-catalog-pagination">
                <button type="button" className="brauhaus-button brauhaus-button-secondary"
                    disabled={page === 0} onClick={() => setPage(page - 1)}>Zurück</button>
                <span>{page + 1} / {Math.ceil(group.records.length / PAGE_SIZE)}</span>
                <button type="button" className="brauhaus-button brauhaus-button-secondary"
                    disabled={end >= group.records.length} onClick={() => setPage(page + 1)}>Weiter</button>
            </div>}
        </>}
    </details>;
}

function Preview({report}: {report: CatalogReport}) {
    return <div className="ingredient-catalog-preview">
        <table className="ingredient-catalog-summary">
            <thead><tr><th scope="col">Kategorie</th>
                {catalogStatuses.map(status => <th key={status} scope="col">{statusLabels[status]}</th>)}
            </tr></thead>
            <tbody>{(Object.keys(categories) as CatalogCategory[]).map(category => {
                const group = report.categories[category];
                if (!group) return null;
                return <tr key={category}><th scope="row">{categories[category]}</th>
                    {catalogStatuses.map(status => <td key={status}>{group.counts[status]}</td>)}
                </tr>;
            })}</tbody>
        </table>
        {(Object.keys(categories) as CatalogCategory[]).map(category => {
            const group = report.categories[category];
            return group?.records.length ? <section key={category}>
                <h3>{categories[category]}</h3><GroupDetails group={group}/>
            </section> : null;
        })}
    </div>;
}

interface Props {
    onClose: () => void;
    onImported: () => void;
}

export function IngredientCatalogImportDialog({onClose, onImported}: Props) {
    const [files, setFiles] = useState<File[]>([]);
    const [report, setReport] = useState<CatalogReport>();
    const [error, setError] = useState("");
    const [busy, setBusy] = useState<"validate" | "import">();
    const [generation, setGeneration] = useState(0);
    const active = useRef<AbortController>();
    useEffect(() => () => active.current?.abort(), []);

    const selectFiles = (selected: FileList | null) => {
        active.current?.abort();
        active.current = undefined;
        setFiles(Array.from(selected || []));
        setBusy(undefined);
        setError("");
        setReport(undefined);
    };

    const submit = async (action: "validate" | "import") => {
        if (active.current || !files.length || (action === "import" && !report?.canImport)) return;
        const controller = new AbortController();
        active.current = controller;
        setBusy(action);
        setError("");
        try {
            const result = await IngredientCatalogRepository[action](files, controller.signal);
            if (active.current !== controller || controller.signal.aborted) return;
            setReport(result);
            setGeneration(value => value + 1);
            if (result.applied) onImported();
        } catch (reason) {
            const failure = await catalogFailure(reason);
            if (active.current !== controller || controller.signal.aborted) return;
            setError(failure.message || "Zutatenkatalog konnte nicht verarbeitet werden.");
            setReport(failure.report);
            setGeneration(value => value + 1);
        } finally {
            if (active.current === controller) {
                active.current = undefined;
                if (!controller.signal.aborted) setBusy(undefined);
            }
        }
    };

    const appliedCount = Object.values(report?.categories || {}).reduce((sum, group) => sum + group.counts.new, 0);
    return <AppDialog open title="Zutatenkatalog importieren"
        description="Ein ZIP-Bundle oder einzelne Katalogdateien auswählen und zuerst prüfen."
        variant={report?.applied ? "success" : "info"} maxWidth="md"
        disableClose={busy === "import"} onClose={onClose}
        actions={report?.applied ? <Button onClick={onClose}>Schließen</Button> : <>
            <DialogCancelButton onClick={onClose} disabled={busy === "import"}/>
            <Button onClick={() => void submit("validate")} disabled={!files.length || !!busy}>
                Vorschau prüfen
            </Button>
            <Button variant="contained" onClick={() => void submit("import")} disabled={!report?.canImport || !!busy}>
                Import bestätigen
            </Button>
        </>}>
        {!report?.applied && <label className="ingredient-catalog-files">Katalogdateien
            <input type="file" accept=".json,.zip,application/json,application/zip" multiple
                disabled={busy === "import"} onChange={event => selectFiles(event.target.files)}/>
        </label>}
        {busy && <p role="status">{busy === "validate" ? "Katalog wird geprüft …" : "Katalog wird importiert …"}</p>}
        {error && <p role="alert">{error}</p>}
        {report?.applied && <p role="status">{appliedCount === 0 ? "Der Katalog ist bereits aktuell."
            : appliedCount === 1 ? "1 neuer Katalogeintrag wurde importiert."
                : `${appliedCount} neue Katalogeinträge wurden importiert.`}</p>}
        {report && !report.canImport && !error && <p role="alert">Konflikte oder ungültige Datensätze blockieren den Import.</p>}
        {report && <Preview key={generation} report={report}/>}
    </AppDialog>;
}
