export function downloadPdf(blob: Blob, filename: string): void {
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    try {
        link.href = url;
        link.download = filename;
        link.hidden = true;
        document.body.append(link);
        link.click();
    } finally {
        link.remove();
        // Wait for the browser to start reading the URL before releasing the Blob.
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
}
