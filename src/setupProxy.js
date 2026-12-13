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

function handleProxyError(aService) {
    return (aError, aRequest, aResponse) => {
        console.error(
            `[Brauhaus] ${aService} proxy failed for ${aRequest.method} ${aRequest.url}:`,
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
            onError: handleProxyError("Production API"),
        })
    );
    aApp.use(
        createProxyMiddleware("/socket.io", {
            target: productionTarget,
            changeOrigin: true,
            secure: true,
            ws: true,
            onError: handleProxyError("Production Socket.IO"),
        })
    );
};
