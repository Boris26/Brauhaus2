import React from 'react';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {SystemServicesSettings} from './SystemServicesSettings';
import {ServiceSettingsRepository} from '../../../../repositorys/ServiceSettingsRepository';

jest.mock('../../../../repositorys/ServiceSettingsRepository');
const repository = ServiceSettingsRepository as jest.Mocked<typeof ServiceSettingsRepository>;
const config = {fermentationSensor: {webUiUrl: 'http://sensor.local/ui'}, victoriaLogs: {webUiUrl: null}, postgresql: {webUiUrl: null}};

beforeEach(() => {
    jest.clearAllMocks();
    repository.getSettings.mockResolvedValue(config);
    repository.update.mockImplementation(async value => value);
});

async function open() {
    render(<SystemServicesSettings/>);
    return screen.findByLabelText('FermentationSensor – Weboberfläche');
}

it('loads configured URLs and saves removal as null', async () => {
    const input = await open();
    expect(input).toHaveValue('http://sensor.local/ui');
    fireEvent.change(input, {target: {value: ''}});
    fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));
    await waitFor(() => expect(repository.update).toHaveBeenCalledWith({...config, fermentationSensor: {webUiUrl: null}}));
});

// Deliberate security-validation fixture.
// eslint-disable-next-line no-script-url
it.each(['javascript:alert(1)', '/relative', 'http://user:pass@host/', 'https://@host/', 'http://host:99999'])('blocks invalid URL %s', async value => {
    fireEvent.change(await open(), {target: {value}});
    expect(screen.getByRole('button', {name: 'Speichern'})).toBeDisabled();
    expect(repository.update).not.toHaveBeenCalled();
});

it('retains the draft after failed saving', async () => {
    repository.update.mockRejectedValue(new Error('offline'));
    const input = await open();
    fireEvent.change(input, {target: {value: 'https://new.local/admin'}});
    fireEvent.click(screen.getByRole('button', {name: 'Speichern'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('nicht gespeichert');
    expect(input).toHaveValue('https://new.local/admin');
});

it('reports unsaved edits to the category navigation and allows discarding them', async () => {
    const report = jest.fn();
    render(<SystemServicesSettings onStatusChange={report}/>);
    const input = await screen.findByLabelText('FermentationSensor – Weboberfläche');
    await waitFor(() => expect(input).toHaveValue('http://sensor.local/ui'));
    fireEvent.change(input, {target: {value: 'https://new.local/ui'}});
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({dirty: true}));
    fireEvent.click(screen.getByRole('button', {name: 'Änderungen verwerfen'}));
    expect(input).toHaveValue('http://sensor.local/ui');
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({dirty: false}));
});
