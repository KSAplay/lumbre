import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import { errorMiddleware } from "./middleware/error.middleware.js";
import apiRouter from "./routes/index.js";

/** Directorio de las imágenes de platos. */
const UPLOADS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../uploads",
);

/** Build de producción del frontend (`npm run build` en `frontend/`). */
const FRONTEND_DIST = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../frontend/dist",
);

/** Crea la aplicación Express (sin escuchar el puerto). */
export function createApp() {
  const app = express();

  /** Permite peticiones desde el frontend. */
  app.use(cors());

  /** Parsea el body JSON de POST/PUT/PATCH (req.body). */
  app.use(express.json());

  /** Imágenes de platos: /uploads/dishes/<archivo> → backend/uploads/dishes. */
  app.use("/uploads", express.static(UPLOADS_DIR));

  /** Todas las rutas de la API cuelgan de /api. */
  app.use("/api", apiRouter);

  /**
   * Sirve el frontend compilado cuando existe `frontend/dist`, de modo que la
   * página, la API y Socket.io compartan un único origen. Los GET que no son de
   * la API ni de `/uploads` devuelven `index.html` para que React Router
   * resuelva la ruta al recargar.
   */
  if (existsSync(FRONTEND_DIST)) {
    app.use(express.static(FRONTEND_DIST));
    app.use((req, res, next) => {
      if (
        req.method !== "GET" ||
        req.path.startsWith("/api") ||
        req.path.startsWith("/uploads")
      ) {
        next();
        return;
      }
      res.sendFile(path.join(FRONTEND_DIST, "index.html"));
    });
  }

  // Captura errores de controladores/rutas y responde en JSON.
  app.use(errorMiddleware);

  return app;
}
