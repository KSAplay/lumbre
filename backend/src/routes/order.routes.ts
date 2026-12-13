import { Router } from "express";
import {
  completeRound,
  confirmRound,
  getKitchenTickets,
  getPendingOrders,
  getTableRounds,
  patchOrderAlert,
  patchOrderItem,
  rejectRound,
  restoreRound,
} from "../controllers/order.controller.js";
import { authMiddleware, requireRole } from "../middleware/auth.middleware.js";

const orderRouter = Router();
const waiterOnly = [authMiddleware, requireRole("camarero")] as const;
const kitchenOnly = [authMiddleware, requireRole("cocina")] as const;

orderRouter.get("/rondas", (req, res, next) => {
  void getTableRounds(req, res).catch(next);
});

orderRouter.get("/rondas/pendientes", ...waiterOnly, (req, res, next) => {
  void getPendingOrders(req, res).catch(next);
});

orderRouter.post("/rondas/:id/confirmar", ...waiterOnly, (req, res, next) => {
  void confirmRound(req, res).catch(next);
});

orderRouter.post("/rondas/:id/rechazar", ...waiterOnly, (req, res, next) => {
  void rejectRound(req, res).catch(next);
});

orderRouter.patch(
  "/rondas/:id/items/:itemId",
  ...kitchenOnly,
  (req, res, next) => {
    void patchOrderItem(req, res).catch(next);
  },
);

orderRouter.patch("/rondas/:id/alert", ...kitchenOnly, (req, res, next) => {
  void patchOrderAlert(req, res).catch(next);
});

orderRouter.post("/rondas/:id/completar", ...kitchenOnly, (req, res, next) => {
  void completeRound(req, res).catch(next);
});

orderRouter.post("/rondas/:id/restaurar", ...kitchenOnly, (req, res, next) => {
  void restoreRound(req, res).catch(next);
});

orderRouter.get("/cocina/tickets", ...kitchenOnly, (req, res, next) => {
  void getKitchenTickets(req, res).catch(next);
});

export default orderRouter;
