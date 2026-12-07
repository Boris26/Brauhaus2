const mockProxyMiddleware = jest.fn();
const mockCreateProxyMiddleware = jest.fn(() => mockProxyMiddleware);

jest.mock('http-proxy-middleware', () => ({
    createProxyMiddleware: (...args) => mockCreateProxyMiddleware(...args),
}));

const setupProxy = require('./setupProxy');

describe('development API proxy', () => {
    let app;

    beforeEach(() => {
        jest.clearAllMocks();
        delete process.env.BRAUHAUS_PROXY_MODE;
        app = {use: jest.fn()};
        jest.spyOn(console, 'log').mockImplementation(() => {});
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
        delete process.env.BRAUHAUS_PROXY_MODE;
    });

    it('uses the local database by default and rewrites same-origin database paths', () => {
        setupProxy(app);

        expect(mockCreateProxyMiddleware).toHaveBeenCalledTimes(1);
        expect(mockCreateProxyMiddleware).toHaveBeenCalledWith('/api/database', expect.objectContaining({
            target: 'http://127.0.0.1:5000',
            changeOrigin: true,
            secure: true,
        }));
        const options = mockCreateProxyMiddleware.mock.calls[0][1];
        expect(options.pathRewrite('/api/database/beers')).toBe('/beers');
        expect(options.pathRewrite('/api/database')).toBe('/');
        expect(options.pathRewrite('/api/database?limit=1')).toBe('/?limit=1');
        expect(options.pathRewrite('/api/database-other')).toBe('/api/database-other');
        expect(console.log).toHaveBeenCalledWith(expect.stringContaining('PROXY MODE: LOCAL'));
    });

    it('returns controlled errors for unavailable development routes without a production fallback', () => {
        setupProxy(app);

        const unavailableApi = app.use.mock.calls[1][1];
        const unavailableSocket = app.use.mock.calls[2][1];
        const apiResponse = {status: jest.fn().mockReturnThis(), json: jest.fn()};
        const socketResponse = {status: jest.fn().mockReturnThis(), json: jest.fn()};

        unavailableApi({url: '/api/controller/Available/'}, apiResponse);
        unavailableSocket({url: '/socket.io'}, socketResponse);

        expect(apiResponse.status).toHaveBeenCalledWith(503);
        expect(apiResponse.json).toHaveBeenCalledWith({
            error: 'This API route is unavailable in local development mode.',
        });
        expect(socketResponse.status).toHaveBeenCalledWith(503);
        expect(socketResponse.json).toHaveBeenCalledWith({
            error: 'Controller Socket.IO is unavailable in local development mode.',
        });
        expect(mockCreateProxyMiddleware).toHaveBeenCalledTimes(1);
        expect(mockCreateProxyMiddleware.mock.calls[0][1].target).toBe('http://127.0.0.1:5000');
    });

    it('reports an unavailable local database without retrying against production', () => {
        setupProxy(app);

        const options = mockCreateProxyMiddleware.mock.calls[0][1];
        const response = {headersSent: false, status: jest.fn().mockReturnThis(), json: jest.fn()};

        options.onError(new Error('connection refused'), {method: 'GET', url: '/api/database/beers'}, response);

        expect(response.status).toHaveBeenCalledWith(502);
        expect(response.json).toHaveBeenCalledWith({error: 'Local BeerDataStore is unavailable.'});
        expect(mockCreateProxyMiddleware).toHaveBeenCalledTimes(1);
    });

    it('enables production API and Socket.IO proxying only when explicitly selected', () => {
        process.env.BRAUHAUS_PROXY_MODE = 'prod';

        setupProxy(app);

        expect(mockCreateProxyMiddleware).toHaveBeenNthCalledWith(1, '/api', expect.objectContaining({
            target: 'https://braumeister.boris-mahne.de',
            changeOrigin: true,
            secure: true,
            ws: true,
        }));
        expect(mockCreateProxyMiddleware).toHaveBeenNthCalledWith(2, '/socket.io', expect.objectContaining({
            target: 'https://braumeister.boris-mahne.de',
            changeOrigin: true,
            secure: true,
            ws: true,
        }));
        expect(mockCreateProxyMiddleware.mock.calls[0][1]).not.toHaveProperty('pathRewrite');
        expect(console.log).toHaveBeenCalledWith(expect.stringContaining('PROXY MODE: PRODUCTION'));
    });

    it('rejects unknown modes instead of selecting a proxy target', () => {
        process.env.BRAUHAUS_PROXY_MODE = 'unknown';

        expect(() => setupProxy(app)).toThrow('Unsupported BRAUHAUS_PROXY_MODE: unknown');
        expect(mockCreateProxyMiddleware).not.toHaveBeenCalled();
    });
});
