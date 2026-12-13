import { Router } from "express";
import {
  listNotifications,
  markNotificationRead,
} from "../controllers/notification.controller.js";
import { authMiddleware, requireRole } from "../middleware/auth.middleware.js";

const notificationRouter = Router();
const waiterOnly = [authMiddleware, requireRole("camarero")] as const;

notificationRouter.get("/", ...waiterOnly, (req, res, next) => {
  void listNotifications(req, res).catch(next);
});

notificationRouter.patch("/:id/leer", ...waiterOnly, (req, res, next) => {
  void markNotificationRead(req, res).catch(next);
});

export default notificationRouter;
