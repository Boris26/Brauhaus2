import {downloadPdf} from './downloadPdf';

it('removes the temporary link and releases its object URL after the download starts', () => {
    jest.useFakeTimers();
    const create = jest.fn(() => 'blob:report');
    const revoke = jest.fn();
    const originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    Object.defineProperty(URL, 'createObjectURL', {configurable: true, value: create});
    Object.defineProperty(URL, 'revokeObjectURL', {configurable: true, value: revoke});
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
        expect(document.querySelector('a[download="Märzen.pdf"]')).toHaveAttribute('href', 'blob:report');
    });
    try {
        const blob = new Blob(['%PDF-1.4']);
        downloadPdf(blob, 'Märzen.pdf');
        expect(create).toHaveBeenCalledWith(blob);
        expect(click).toHaveBeenCalledTimes(1);
        expect(document.querySelector('a[download="Märzen.pdf"]')).toBeNull();
        expect(revoke).not.toHaveBeenCalled();
        jest.runOnlyPendingTimers();
        expect(revoke).toHaveBeenCalledWith('blob:report');
    } finally {
        if (originalCreate) Object.defineProperty(URL, 'createObjectURL', originalCreate);
        else Reflect.deleteProperty(URL, 'createObjectURL');
        if (originalRevoke) Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
        else Reflect.deleteProperty(URL, 'revokeObjectURL');
        click.mockRestore();
        jest.useRealTimers();
    }
});
