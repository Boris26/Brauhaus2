# Dependencies and configuration

## Package/runtime dependencies

Core dependencies observed in `package.json`:

- React 18, React DOM, TypeScript 4.9, Create React App `react-scripts` 5. The CRA development server uses `src/setupProxy.js` for the local `/api` proxy.
- Redux stack: `redux`, `@reduxjs/toolkit`, `react-redux`, `redux-observable`, `rxjs`, `redux-thunk`.
- HTTP/realtime: `axios`, `socket.io-client`; local development proxy: `http-proxy-middleware` as a direct development dependency for CRA `src/setupProxy.js`.
- UI: MUI v5 packages, Material UI v4 core, React Bootstrap/Bootstrap, Font Awesome, SimpleBar, react-switch, react-dial-knob, react-thermometer-component, Recharts, React Google Charts, Konva/react-konva, gantt-task-react.
- Exports: PDF generation in BeerDataStore, browser downloads in the UI. `file-saver` is used by other file exports.
- Utilities: lodash.

Needs verification: the app mixes Material UI v4 and MUI v5 packages, which can affect theming/bundle size.

## URL configuration

`src/global.ts` exports relative API URLs for the Caddy-routed production origin:

- `DatabaseURL = '/api/database'`
- `BaseURL = '/api/controller'`
- `CommandsURL = '/api/controller/Command/'`
- `ConfirmURL = '/api/controller/Confirm/'`
- `AudioURL = '/api/audio'`
- `SystemURL = '/api/system'`

Browser API paths remain relative and same-origin. `npm start` explicitly selects local mode: only `/api/database` is proxied to `http://127.0.0.1:5000`, with the prefix removed to match BeerDataStore's root-mounted routes; controller, audio, system, fermentation-gateway, and Socket.IO routes are rejected. `npm run start:prod` explicitly selects the production origin and forwards `/api` and `/socket.io` unchanged with TLS verification enabled. There is no fallback between modes. `PUBLIC_URL` is used only for CRA public assets/service worker.

The development proxy is method-agnostic: GET, POST, PUT, and DELETE requests under `/api` use the same middleware. Reverse-proxy routing for `/api/audio` must therefore be configured at the target Caddy installation, just like `/api/controller` and `/api/database`.

## Scripts

- `start`: version wrapper around CRA in local-database-only proxy mode.
- `start:prod`: explicit production API and WebSocket proxy mode.
- `build`: CRA production build to `build/`.
- `test`: CRA/Jest runner.
- `build-deploy`: build then publish through the atomic release deployment.
- `deploy`: publish an existing build or perform a rollback.
- `test:deployment`: run Python deployment safety tests independently of frontend Jest tests.

## Static assets and PWA

Assets live in `public/`. The app registers `public/service-worker.js` at runtime. Icons/images are referenced both by relative paths such as `beer.png` and through `process.env.PUBLIC_URL` in some components.

## Test setup

Jest/React Testing Library setup uses CRA defaults plus `src/setupTests.ts`. Existing tests cover:

- Production repository endpoint methods and HTTP method choices.
- Brewing status normalization/selectors.
- Production recipe mapping.
- Fermentation and hop defaults.
