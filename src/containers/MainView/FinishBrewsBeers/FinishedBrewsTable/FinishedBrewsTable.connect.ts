import type {FinishedBrewsReport} from '../../../../model/PdfReport';
import {connect} from "react-redux";
import {FinishedBrew, FinishedBrewCreatePayload} from "../../../../model/FinishedBrew";
import {finishedBrewsTestData} from "../../../../model/finishedBrewsTestData";
import {ApplicationActions, BeerActions} from "../../../../actions/actions";
import {FinishedBrewsTable} from './FinishedBrewsTable';
import {withFinishedBrewCreateId} from '../../../../utils/finishedBrewCreateId';

const mapStateToProps = (state: any) => ({
    brews: state.beerDataReducer.finishedBrews || finishedBrewsTestData,
    beers: state.beerDataReducer.beers || [],
    filters: state.applicationReducer.finishedBrewsFilters,
    finishedBrewsPdf: state.beerDataReducer.finishedBrewsPdf,
    savingFinishedBrewIds: state.beerDataReducer.savingFinishedBrewIds || [],
    finishedBrewUpdateErrors: state.beerDataReducer.finishedBrewUpdateErrors || {},
    isAddingFinishedBrew: Boolean(state.beerDataReducer.isAddingFinishedBrew),
    addFinishedBrewError: state.beerDataReducer.addFinishedBrewError,
    deletingFinishedBrewIds: state.beerDataReducer.deletingFinishedBrewIds || [],
});

const mapDispatchToProps = (dispatch: any) => ({
    onSave: (brew: FinishedBrew) => {
        dispatch(BeerActions.updateActiveBeer(brew));
    },
    onCreate: (brew: FinishedBrewCreatePayload) => {
        dispatch(BeerActions.addFinishedBrew(withFinishedBrewCreateId(brew)));
    },
    exportPdf: (params: FinishedBrewsReport) => {
        dispatch(BeerActions.generateFinishedBrewsPdf(params));
    },
    getFinishedBrews: (isFetching: boolean) => {
        dispatch(BeerActions.getFinishedBeers(isFetching));
    },
    onDelete: (id: string) => {
        dispatch(BeerActions.deleteFinishedBeer(id));
    },
    setFilters: (filters: FinishedBrewsReport) => dispatch(ApplicationActions.setFinishedBrewsFilters(filters)),
    openMeasurements: (id: string) => dispatch(ApplicationActions.openMeasurementData(id)),
});

export default connect(mapStateToProps, mapDispatchToProps)(FinishedBrewsTable);
