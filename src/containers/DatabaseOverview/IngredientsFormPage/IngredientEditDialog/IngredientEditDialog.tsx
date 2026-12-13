import React, {useEffect, useState} from "react";
import {Alert, Button, CircularProgress} from "@mui/material";
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import AppDialog, {DialogCancelButton} from '../../../../components/AppDialog/AppDialog';
import FormField from '../../../../components/FormField/FormField';

export type IngredientKind = "malt" | "hop" | "yeast" | "additional";
export type CatalogMeasure = number | string | null;
export interface IngredientEditValue {
    id: string | number;
    name: string;
    description?: string | null;
    type?: string | null;
    ebc?: CatalogMeasure;
    alpha?: CatalogMeasure;
    evg?: CatalogMeasure;
    temperature?: CatalogMeasure;
}
type MeasureField = "ebc" | "alpha" | "evg" | "temperature";

interface Props {
    kind: IngredientKind;
    value: IngredientEditValue | null;
    open: boolean;
    loading: boolean;
    backendError?: string;
    onCancel: () => void;
    onSave: (value: IngredientEditValue) => void;
}

const titles: Record<IngredientKind, string> = {malt: "Malz bearbeiten", hop: "Hopfen bearbeiten", yeast: "Hefe bearbeiten", additional: "Zutat bearbeiten"};

export const IngredientEditDialog = ({kind, value, open, loading, backendError, onCancel, onSave}: Props) => {
    const [form, setForm] = useState<Record<string, string>>({});
    const [errors, setErrors] = useState<Record<string, string>>({});

    useEffect(() => {
        if (!open || !value) return;
        setForm(Object.fromEntries(Object.entries(value).map(([key, fieldValue]) => [key, fieldValue == null ? "" : String(fieldValue)])));
        setErrors({});
    }, [open, value]);

    const update = (field: string) => (event: React.ChangeEvent<HTMLInputElement>) => {
        setForm(current => ({...current, [field]: event.target.value}));
        setErrors(current => ({...current, [field]: ""}));
    };
    const numericFields: MeasureField[] = kind === "malt" ? ["ebc"] : kind === "hop" ? ["alpha"] : kind === "yeast" ? ["evg", "temperature"] : [];
    const submit = () => {
        if (!value || loading) return;
        const nextErrors: Record<string, string> = {};
        if (!form.name?.trim()) nextErrors.name = "Name ist erforderlich.";
        const changes: Partial<Record<MeasureField, CatalogMeasure>> = {};
        numericFields.forEach(field => {
            const original = value[field];
            if ((original === null || typeof original === "string") && form[field] === String(original ?? "")) {
                changes[field] = original;
                return;
            }
            if (!form[field]?.trim() || !Number.isFinite(Number(form[field]))) {
                nextErrors[field] = "Bitte eine gültige Zahl eingeben.";
                return;
            }
            changes[field] = Number(form[field]);
        });
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length) return;
        const type = value.type === null && !form.type ? null : form.type;
        onSave({...value, ...changes, name: form.name === value.name ? value.name : form.name.trim(),
            description: value.description === null && !form.description ? null : form.description || "",
            ...(kind === "hop" || kind === "yeast" ? {type} : {})});
    };
    const field = (name: keyof IngredientEditValue, label: string, numeric = false) => {
        const numericInput = numeric && typeof value?.[name] !== "string";
        return <FormField name={name} label={label} value={form[name] ?? ""} onChange={update(name)}
            error={errors[name]} type={numericInput ? "number" : "text"} step={numericInput ? "any" : undefined}/>;
    };

    return <AppDialog open={open} onClose={onCancel} disableClose={loading} title={titles[kind]} variant={backendError ? 'error' : 'info'} icon={<EditOutlinedIcon/>}
        actions={<><DialogCancelButton onClick={onCancel} disabled={loading}/>
            <Button className="brauhaus-button brauhaus-button-primary" color="primary" variant="contained" onClick={submit} disabled={loading} startIcon={!loading ? <SaveOutlinedIcon/> : undefined}>{loading ? <><CircularProgress size={18} sx={{mr: 1}}/>Speichern</> : "Speichern"}</Button></>}>
            {backendError && <Alert severity="error" sx={{mb: 1}}>{backendError}</Alert>}
            <div className="brauhaus-form">{field("name", "Name")}
            {field("description", "Beschreibung")}
            {kind === "malt" && field("ebc", "EBC", true)}
            {kind === "hop" && <>{field("type", "Typ")}{field("alpha", "Alpha %", true)}</>}
            {kind === "yeast" && <>{field("evg", "EVG %", true)}{field("temperature", "Temperatur °C", true)}{field("type", "Typ")}</>}</div>
    </AppDialog>;
};
