import { Request, Response } from "express";
import { getIO } from "../libs/socket";                                          // ← ../  (1 nível acima)
import CreateOrUpdateContactService from "../services/ContactServices/CreateOrUpdateContactService";
import FindOrCreateTicketService from "../services/TicketServices/FindOrCreateTicketService";
import CreateMessageService from "../services/MessageServices/CreateMessageService";
import ShowWhatsAppService from "../services/WhatsappService/ShowWhatsAppService";
import UpdateTicketService from "../services/TicketServices/UpdateTicketService";
import {
  sendGupshupTextMessage,
  sendGupshupMediaMessage
} from "../services/GupshupServices/SendGupshupMessage";                         // ← ../
import AppError from "../errors/AppError";

/**
 * Webhook de entrada — Gupshup chama esse endpoint ao receber mensagem.
 * Método: POST /gupshup/webhook/:whatsappId
 *
 * Configure no painel Gupshup:
 *   Callback URL: POST https://seudominio.com/api/gupshup/webhook/:whatsappId
 */
export const webhook = async (req: Request, res: Response): Promise<Response> => {
  const { whatsappId } = req.params;
  const payload = req.body;

  // Gupshup envia o evento como campo "payload" (string JSON ou objeto)
  const msgData =
    typeof payload.payload === "string"
      ? JSON.parse(payload.payload)
      : payload.payload;

  // Ignorar eventos que não sejam mensagens recebidas
  if (!msgData || payload.type !== "message") {
    return res.status(200).json({ status: "ignored" });
  }

  // companyId pode vir como query param: /gupshup/webhook/3?companyId=1
  const companyId = Number(req.query.companyId) || 1;

  try {
    const whatsapp = await ShowWhatsAppService(Number(whatsappId), companyId);

    const senderPhone = msgData.sender?.phone?.replace(/\D/g, "");
    const senderName  = msgData.sender?.name || senderPhone;

    if (!senderPhone) {
      return res.status(400).json({ error: "Número do remetente não encontrado." });
    }

    // Criar ou atualizar contato
    const contact = await CreateOrUpdateContactService({
      name: senderName,
      number: senderPhone,
      profilePicUrl: "",
      isGroup: false,
      companyId
    });

    // Criar ou encontrar ticket
    // FindOrCreateTicketService(contact, whatsappId, unreadMessages, companyId)
    const ticket = await FindOrCreateTicketService(
      contact,
      whatsapp.id,   // ← número, não o objeto
      1,
      companyId
    );

    // Extrair corpo e mídia da mensagem
    let body       = "";
    let mediaUrl: string | undefined;
    let mediaName: string | undefined;
    let mediaType  = "chat";

    const msgType = msgData.type;

    if (msgType === "text") {
      body = msgData.text || "";
    } else if (["image", "audio", "video", "document"].includes(msgType)) {
      body      = msgData.caption || "";
      mediaUrl  = msgData.url;
      mediaName = msgData.name || msgType;
      mediaType = msgType;
    }

    // Salvar mensagem (CreateMessageService não tem quotedMsgId na interface)
    await CreateMessageService({
      messageData: {
        id:        msgData.id || `gupshup-${Date.now()}`,
        ticketId:  ticket.id,
        contactId: contact.id,
        body,
        fromMe:    false,
        read:      false,
        mediaUrl,
        mediaType
      },
      companyId
    });

    // Reabrir ticket se estava fechado
    if (ticket.status === "closed") {
      await UpdateTicketService({
        ticketData: { status: "pending", unreadMessages: 1 },
        ticketId:   ticket.id,
        companyId
      });
    }

    // Emitir evento via socket
    const io = getIO();
    io.to(`company-${companyId}-mainchannel`).emit(
      `company-${companyId}-ticket`,
      { action: "update", ticket }
    );

    return res.status(200).json({ status: "received" });
  } catch (err: any) {
    console.error("Gupshup webhook error:", err);
    return res.status(500).json({ error: err.message });
  }
};

/**
 * Enviar mensagem via Gupshup (uso interno autenticado).
 * Método: POST /gupshup/send
 * Body: { whatsappId, to, body, mediaUrl?, mediaType? }
 */
export const send = async (req: Request, res: Response): Promise<Response> => {
  const { whatsappId, to, body, mediaUrl, mediaType } = req.body;
  const { companyId } = req.user;

  if (!whatsappId || !to) {
    throw new AppError("whatsappId e to são obrigatórios.");
  }

  const whatsapp = await ShowWhatsAppService(Number(whatsappId), companyId);

  if (mediaUrl && mediaType) {
    await sendGupshupMediaMessage({ whatsapp, to, mediaUrl, mediaType, caption: body });
  } else {
    await sendGupshupTextMessage({ whatsapp, to, body });
  }

  return res.status(200).json({ status: "sent" });
};
