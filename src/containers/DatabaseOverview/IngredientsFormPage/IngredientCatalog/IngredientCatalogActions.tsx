import React, {useEffect, useRef, useState} from "react";
import {saveAs} from "file-saver";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import FileUploadOutlinedIcon from "@mui/icons-material/FileUploadOutlined";
import {catalogFailure, IngredientCatalogRepository} from "../../../../repositorys/IngredientCatalogRepository";
import {IngredientCatalogImportDialog} from "./IngredientCatalogImportDialog";

export function IngredientCatalogActions({refresh}: {refresh: () => void}) {
    const [open, setOpen] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState("");
    const active = useRef<AbortController>();
    useEffect(() => () => active.current?.abort(), []);

    const download = async () => {
        if (active.current) return;
        const controller = new AbortController();
        active.current = controller;
        setExporting(true);
        setError("");
        try {
            const zip = await IngredientCatalogRepository.download(controller.signal);
            if (!controller.signal.aborted) saveAs(zip, "zutatenkatalog.zip");
        } catch (reason) {
            const failure = await catalogFailure(reason);
            if (!controller.signal.aborted) setError(failure.message || "Der Zutatenkatalog konnte nicht geladen werden.");
        } finally {
            active.current = undefined;
            if (!controller.signal.aborted) setExporting(false);
        }
    };

    return <>
        <button type="button" className="brauhaus-button brauhaus-button-secondary"
            onClick={() => setOpen(true)}><FileUploadOutlinedIcon fontSize="small"/> Importieren</button>
        <button type="button" className="brauhaus-button brauhaus-button-secondary"
            disabled={exporting} onClick={() => void download()}><FileDownloadOutlinedIcon fontSize="small"/>
            {exporting ? "Export läuft …" : "Exportieren"}</button>
        {error && <span role="alert" className="ingredient-catalog-error">{error}</span>}
        {open && <IngredientCatalogImportDialog onClose={() => setOpen(false)} onImported={refresh}/>}
    </>;
}
