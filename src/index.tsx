import './colors.css';
import 'bootstrap/dist/css/bootstrap.min.css';
import 'simplebar/dist/simplebar.min.css';
import './index.css';
import './form-controls.css';
import './app-table.css';
import React from 'react';
import ReactDOM from 'react-dom';
import { Provider } from 'react-redux';
import store from './store';
import App from './containers/App';
import { debugMetrics } from './utils/debugMetrics';
import {ApplicationActions} from './actions/actions';
import {startViewHistory} from './utils/viewRoutes';
import { dataCollector } from './utils/DataCollector/dataCollector';

startViewHistory(view => store.dispatch(ApplicationActions.viewFromLocation(view)));

debugMetrics.start(
    () => store.getState(),
    () => dataCollector.getMeasurementCount()
);
window.addEventListener('beforeunload', (): void => {
    debugMetrics.stop();
});

ReactDOM.render(
    <Provider store={store}>
        <App />
    </Provider>,
    document.getElementById('root')
);

// Register the service worker for PWA support in production builds only.
if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(process.env.PUBLIC_URL + '/service-worker.js')
      .then(registration => {
        console.info('ServiceWorker registration successful:', registration.scope);
      })
      .catch(error => {
        console.warn('ServiceWorker registration failed:', error);
      });
  });
}
