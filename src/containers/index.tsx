import SimpleBar from 'simplebar-react';
import {Views} from '../enums/eViews';
import {getUiMode} from '../utils/uiMode';
import {resolveAllowedView} from '../utils/viewConfig';
import {LazyView} from '../components/ViewBoundary';

const loaders = {
    [Views.MAIN]: () => import('./MainView/Main.connect'),
    [Views.PRODUCTION]: () => import('./Production/Production.connect'),
    [Views.DATABASE]: () => import('./DatabaseOverview/BeerForm/BeerForm.connect'),
    [Views.FINISHED_BREWS]: () => import('./MainView/FinishBrewsBeers/FinishedBrewsTable/FinishedBrewsTable.connect'),
    [Views.BREWING_CALCULATIONS]: () => import('./BrewingCalculations/BrewingCalculations'),
    [Views.INGREDIENTS]: () => import('./DatabaseOverview/IngredientsFormPage/IngredientsFormPage.connect'),
    [Views.SETTINGS]: () => import('./Settings/SettingsPage/SettingsPage.connect'),
    [Views.VERSION]: () => import('./Version/VersionPage'),
    [Views.DASHBOARD]: () => import('./Dashboard/DashboardPage.connect'),
    [Views.MEASUREMENT_DATA]: () => import('./MainView/FinishBrewsBeers/FermentationMeasurements/FermentationMeasurementsPage/FermentationMeasurementsPage'),
};

interface IndexProps {
    viewState: Views;
    socketConnected: boolean;
    socketId?: string;
}

export function Index({viewState, socketConnected, socketId}: IndexProps) {
    const view = resolveAllowedView(viewState, getUiMode());
    const page = view === Views.VERSION
        ? <LazyView key={view} view={Views[view]} load={loaders[view]} viewProps={{socketConnected, socketId}} />
        : <LazyView key={view} view={Views[view]} load={loaders[view]} viewProps={{}} />;

    return (
        <div className="IndexContent">
            {view === Views.DASHBOARD
                ? <SimpleBar style={{height: '100%', overflowY: 'auto'}}>{page}</SimpleBar>
                : page}
        </div>
    );
}
