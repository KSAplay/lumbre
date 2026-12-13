import { Router } from "express";
import {
  getFloorPlan,
  putFloorPlan,
  releaseCleaningTables,
  updateTableStatus,
} from "../controllers/table.controller.js";
import {
  requestBill,
  getTableAccess,
  requestHelp,
  sendManualRound,
  sendRound,
} from "../controllers/order.controller.js";
import { authMiddleware, requireRole } from "../middleware/auth.middleware.js";

const tableRouter = Router();
const receptionOnly = [authMiddleware, requireRole("recepcion")] as const;
const floorStaff = [
  authMiddleware,
  requireRole("recepcion", "camarero"),
] as const;

tableRouter.get("/plano", ...floorStaff, (req, res, next) => {
  void getFloorPlan(req, res).catch(next);
});

tableRouter.put("/plano", ...receptionOnly, (req, res, next) => {
  void putFloorPlan(req, res).catch(next);
});

tableRouter.post("/mesas/liberar-limpias", ...receptionOnly, (req, res, next) => {
  void releaseCleaningTables(req, res).catch(next);
});

tableRouter.post("/mesas/:id/estado", ...floorStaff, (req, res, next) => {
  void updateTableStatus(req, res).catch(next);
});

tableRouter.get("/mesas/:id/acceso", (req, res, next) => {
  void getTableAccess(req, res).catch(next);
});

tableRouter.post("/mesas/:id/ayuda", (req, res, next) => {
  void requestHelp(req, res).catch(next);
});

tableRouter.post("/mesas/:id/cuenta", (req, res, next) => {
  void requestBill(req, res).catch(next);
});

tableRouter.post("/mesas/:id/rondas", (req, res, next) => {
  void sendRound(req, res).catch(next);
});

tableRouter.post(
  "/mesas/:id/rondas/manual",
  authMiddleware,
  requireRole("camarero"),
  (req, res, next) => {
    void sendManualRound(req, res).catch(next);
  },
);

export default tableRouter;
