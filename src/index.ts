import "dotenv/config";
import type { Request, Response, NextFunction } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import http from "node:http";
import { createMcpServer } from "./server.js";
import { publicOrigin, serveImage } from "./images.js";

const MCP_API_KEY = process.env.MCP_API_KEY;
const AUTH_ENABLED = process.env.MCP_AUTH_ENABLED !== "false";

if (AUTH_ENABLED && !MCP_API_KEY) {
  console.error("MCP_API_KEY environment variable is required for authentication");
  process.exit(1);
}

function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!AUTH_ENABLED) {
    return next();
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.writeHead(401).end(JSON.stringify({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Unauthorized: missing or invalid Authorization header. Use 'Bearer <MCP_API_KEY>'.",
      },
      id: null,
    }));
    return;
  }

  const providedKey = authHeader.slice(7);
  if (providedKey !== MCP_API_KEY) {
    res.writeHead(401).end(JSON.stringify({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Unauthorized: invalid API key.",
      },
      id: null,
    }));
    return;
  }

  next();
}

const ALLOWED_HOSTS = process.env.ALLOWED_HOSTS?.split(',') || ['meals.mcp.nashor.cloud'];

const app = createMcpExpressApp({ allowedHosts: ALLOWED_HOSTS });
// Signed image URLs carry their own authorization (an <img> can't send the MCP bearer token).
app.get(/^\/images\/recipes\/.+$/, serveImage);
app.use(authMiddleware);

app.post("/mcp", async (req, res) => {
  try {
    const server = createMcpServer(publicOrigin(req));
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
    res.on("close", () => {
      console.log("Request closed");
      transport.close();
      server.close();
    });
  } catch (error) {
    console.error("Error handling MCP request:", error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal server error",
        },
        id: null,
      });
    }
  }
});

app.get("/mcp", async (req, res) => {
  console.log("Received GET MCP request");
  res.writeHead(405).end(JSON.stringify({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Method not allowed.",
    },
    id: null,
  }));
});

app.delete("/mcp", async (req, res) => {
  console.log("Received DELETE MCP request");
  res.writeHead(405).end(JSON.stringify({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Method not allowed.",
    },
    id: null,
  }));
});

const PORT = parseInt(process.env.PORT || "3001");
http.createServer(app).listen(PORT, () => {
  console.log(`Norish MCP Server running on http://localhost:${PORT}`);
  console.log(`MCP endpoint: http://localhost:${PORT}/mcp`);
  console.log(AUTH_ENABLED ? `Authentication is enabled.` : `Authentication is disabled - no API key required.`);
});

process.on("SIGINT", async () => {
  console.log("Shutting down server...");
  process.exit(0);
});
