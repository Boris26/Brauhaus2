import React from 'react';
import {fireEvent, render, screen, within} from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';
import {IngredientsFormPage} from './IngredientsFormPage';

jest.mock('./IngredientCatalog/IngredientCatalogActions', () => ({
    IngredientCatalogActions: () => null
}));

const records = (prefix: string) => Array.from({length: 30}, (_, index) => ({
    id: index + 1,
    name: `${prefix} ${index + 1}`,
    description: '',
    ebc: 1,
    alpha: 1,
    temperature: 18,
    evg: 75,
    type: ''
}));

const renderPage = () => render(<IngredientsFormPage
    malts={records('Malz')}
    hops={records('Hopfen')}
    yeasts={records('Hefe')}
    additionalIngredients={records('Zutat')}
    getMalt={jest.fn()}
    getHop={jest.fn()}
    getYeast={jest.fn()}
    getAdditionalIngredients={jest.fn()}
/>);

it('opens and closes each ingredient category independently', () => {
    renderPage();
    const malt = screen.getByRole('button', {name: 'Malz'});
    const hops = screen.getByRole('button', {name: 'Hopfen'});
    const yeast = screen.getByRole('button', {name: 'Hefe'});
    const additional = screen.getByRole('button', {name: 'Weitere Zutaten'});

    expect(malt).toHaveAttribute('aria-expanded', 'true');
    expect(hops).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(hops);
    fireEvent.click(yeast);
    fireEvent.click(additional);
    for (const header of [malt, hops, yeast, additional]) {
        expect(header).toHaveAttribute('aria-expanded', 'true');
    }

    fireEvent.click(malt);
    expect(malt).toHaveAttribute('aria-expanded', 'false');
    for (const header of [hops, yeast, additional]) {
        expect(header).toHaveAttribute('aria-expanded', 'true');
    }
    fireEvent.click(hops);
    fireEvent.click(yeast);
    fireEvent.click(additional);
    expect([malt, hops, yeast, additional].every(header => header.getAttribute('aria-expanded') === 'false')).toBe(true);
    fireEvent.click(malt);
    expect(malt).toHaveAttribute('aria-expanded', 'true');
});

it('retains all rows in separately focusable table scroll regions', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', {name: 'Hopfen'}));
    fireEvent.click(screen.getByRole('button', {name: 'Hefe'}));
    fireEvent.click(screen.getByRole('button', {name: 'Weitere Zutaten'}));

    for (const [label, lastRow] of [
        ['Malzliste', 'Malz 30'],
        ['Hopfenliste', 'Hopfen 30'],
        ['Hefeliste', 'Hefe 30'],
        ['Liste weiterer Zutaten', 'Zutat 30']
    ]) {
        const region = screen.getByRole('region', {name: label});
        expect(region).toHaveAttribute('tabindex', '0');
        expect(within(region).getByText(lastRow)).toBeInTheDocument();
    }
});

it('bounds each table and enables scrolling on both axes', () => {
    const css = fs.readFileSync(path.join(__dirname, 'IngredientsFormPage.css'), 'utf8');
    expect(css).toMatch(/\.ingredients-table-container\s*\{[^}]*max-height:\s*min\(24rem,\s*45vh\);[^}]*overflow:\s*auto;/s);
});
