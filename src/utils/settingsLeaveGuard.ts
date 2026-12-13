let hasUnsavedChanges: (() => boolean) | undefined;

export function registerSettingsLeaveGuard(isDirty: () => boolean) {
    hasUnsavedChanges = isDirty;
    return () => {
        if (hasUnsavedChanges === isDirty) hasUnsavedChanges = undefined;
    };
}

export function confirmLeavingSettings() {
    return !hasUnsavedChanges?.() || window.confirm('In den Einstellungen gibt es ungespeicherte Änderungen. Möchtest du die Seite verlassen?');
}
