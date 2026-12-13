import {render, screen} from '@testing-library/react';
import {Index} from './index';
import {Views} from '../enums/eViews';

jest.mock('./MainView/Main.connect', () => () => <h1>Hauptansicht</h1>);
jest.mock('./Dashboard/DashboardPage.connect', () => () => <h1>Dashboard</h1>);
jest.mock('./Version/VersionPage', () => () => <h1>Version</h1>);

it.each([
    [Views.DASHBOARD, 'Dashboard'],
    [Views.VERSION, 'Version'],
    [999 as Views, 'Hauptansicht'],
])('renders the expected view for %s', async (viewState, heading) => {
    render(<Index viewState={viewState} socketConnected={false} />);
    expect(await screen.findByRole('heading', {name: heading})).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('renders the latest view when navigation changes during a pending import', async () => {
    const {rerender} = render(<Index viewState={Views.VERSION} socketConnected={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('Lade Ansicht');
    rerender(<Index viewState={Views.DASHBOARD} socketConnected={false} />);
    rerender(<Index viewState={Views.MAIN} socketConnected={false} />);
    expect(await screen.findByRole('heading', {name: 'Hauptansicht'})).toBeInTheDocument();
    expect(screen.queryByRole('heading', {name: 'Version'})).not.toBeInTheDocument();
});
