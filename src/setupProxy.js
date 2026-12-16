const { createProxyMiddleware } = require("http-proxy-middleware");

const localDatabaseTarget = "http://127.0.0.1:5000";
const productionTarget = "https://braumeister.boris-mahne.de";

function rewriteDatabasePath(aPath) {
    const rewrittenPath = aPath.replace(/^\/api\/database(?=\/|$|\?)/, "");
    return rewrittenPath.startsWith("?") ? `/${rewrittenPath}` : rewrittenPath || "/";
}

function rejectUnavailableRoute(aService) {
    return (_request, response) => response.status(503).json({
        error: `${aService} is unavailable in local development mode.`,
    });
}

function logUpstreamFailure(request, response, upgrade = false) {
    if (response.statusCode < 400) return;
    const [route, query] = request.url.split("?", 2);
    const transport = new URLSearchParams(query).get("transport");
    const boundary = response.headers["x-braumeister-access-boundary"];
    console.warn("[Brauhaus] proxy response", {
        method: request.method,
        route,
        transport: transport === "polling" || transport === "websocket" ? transport : undefined,
        upgrade,
        status: response.statusCode,
        boundary: boundary === "request-boundary" || boundary === "caddy-lan" ? boundary : undefined,
    });
}

const logSocketResponse = (response, request) => {
    if (response.statusCode === 401 || response.statusCode === 403) logUpstreamFailure(request, response);
};

const inspectUpgrade = (outgoing, request) => {
    outgoing.once("response", response => logUpstreamFailure(request, response, true));
};

function handleProxyError(aService) {
    return (aError, aRequest, aResponse) => {
        console.error(
            `[Brauhaus] ${aService} proxy failed for ${aRequest.method} ${aRequest.url.split('?')[0]}:`,
            aError.message
        );
        if (typeof aResponse?.status === "function") {
            if (!aResponse.headersSent) {
                return aResponse.status(502).json({error: `${aService} is unavailable.`});
            }
            return aResponse.destroy();
        }
        aResponse?.destroy?.();
    };
}

module.exports = function setupProxy(aApp) {
    const mode = process.env.BRAUHAUS_PROXY_MODE || "local";

    if (mode === "local") {
        console.log("[Brauhaus] PROXY MODE: LOCAL BeerDataStore (127.0.0.1:5000); controller and production routes disabled.");
        aApp.use(
            createProxyMiddleware("/api/database", {
                target: localDatabaseTarget,
                changeOrigin: true,
                secure: true,
                pathRewrite: rewriteDatabasePath,
                onError: handleProxyError("Local BeerDataStore"),
            })
        );
        aApp.use("/api", rejectUnavailableRoute("This API route"));
        aApp.use("/socket.io", rejectUnavailableRoute("Controller Socket.IO"));
        return;
    }

    if (mode !== "prod") {
        throw new Error(`Unsupported BRAUHAUS_PROXY_MODE: ${mode}`);
    }

    console.log(`[Brauhaus] PROXY MODE: PRODUCTION (${productionTarget}); all API and WebSocket routes enabled.`);
    aApp.use(
        createProxyMiddleware("/api", {
            target: productionTarget,
            changeOrigin: true,
            secure: true,
            ws: true,
            onProxyReqWs: inspectUpgrade,
            onError: handleProxyError("Production API"),
        })
    );
    aApp.use(
        createProxyMiddleware("/socket.io", {
            target: productionTarget,
            changeOrigin: true,
            secure: true,
            ws: true,
            onProxyRes: logSocketResponse,
            onProxyReqWs: inspectUpgrade,
            onError: handleProxyError("Production Socket.IO"),
        })
    );
};
