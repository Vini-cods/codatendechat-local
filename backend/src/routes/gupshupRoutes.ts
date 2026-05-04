import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as GupshupController from "../controllers/GupshupController";

const gupshupRoutes = Router();

// Webhook público — Gupshup chama sem autenticação JWT
// Configure no painel Gupshup: POST https://seudominio.com/api/gupshup/webhook/:whatsappId
gupshupRoutes.post(
  "/gupshup/webhook/:whatsappId",
  GupshupController.webhook
);

// Envio autenticado via sistema interno
gupshupRoutes.post(
  "/gupshup/send",
  isAuth,
  GupshupController.send
);

export default gupshupRoutes;
