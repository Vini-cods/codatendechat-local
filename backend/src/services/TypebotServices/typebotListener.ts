import axios, { AxiosRequestConfig } from "axios";
import Ticket from "../../models/Ticket";
import QueueIntegrations from "../../models/QueueIntegrations";
import type { WASocket, proto } from "@whiskeysockets/baileys";
import { getBodyMessage } from "../WbotServices/wbotMessageListener";
import { logger } from "../../utils/logger";
import { isNil } from "lodash";
import UpdateTicketService from "../TicketServices/UpdateTicketService";

type Session = WASocket & {
  id?: number;
};

interface Request {
  wbot: Session;
  msg: proto.IWebMessageInfo;
  ticket: Ticket;
  typebot: QueueIntegrations;
}

const typebotListener = async ({
  wbot,
  msg,
  ticket,
  typebot
}: Request): Promise<void> => {

  // 🔥 IMPORT DINÂMICO (resolve erro ESM)
  const baileys = await import("@whiskeysockets/baileys");
  const { delay } = baileys;

  if (msg.key.remoteJid === "status@broadcast") return;

  const {
    urlN8N: url,
    typebotExpires,
    typebotKeywordFinish,
    typebotKeywordRestart,
    typebotUnknownMessage,
    typebotSlug,
    typebotDelayMessage,
    typebotRestartMessage
  } = typebot;

  const number = msg.key.remoteJid.replace(/\D/g, "");
  let body = getBodyMessage(msg);

  async function createSession(msg, typebot, number) {
    try {
      const reqData = JSON.stringify({
        isStreamEnabled: true,
        message: "string",
        resultId: "string",
        isOnlyRegistering: false,
        prefilledVariables: {
          number,
          pushName: msg.pushName || ""
        }
      });

      const config: AxiosRequestConfig = {
        method: "post",
        url: `${url}/api/v1/typebots/${typebotSlug}/startChat`,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        data: reqData
      };

      const request = await axios.request(config);
      return request.data;
    } catch (err) {
      logger.info("Erro ao criar sessão do typebot:", err);
      throw err;
    }
  }

  try {
    let sessionId;
    let dataStart;
    let status = false;

    const dataLimite = new Date();
    dataLimite.setMinutes(dataLimite.getMinutes() - Number(typebotExpires));

    if (typebotExpires > 0 && ticket.updatedAt < dataLimite) {
      await ticket.update({
        typebotSessionId: null,
        isBot: true
      });
      await ticket.reload();
    }

    if (isNil(ticket.typebotSessionId)) {
      dataStart = await createSession(msg, typebot, number);
      sessionId = dataStart.sessionId;
      status = true;

      await ticket.update({
        typebotSessionId: sessionId,
        typebotStatus: true,
        useIntegration: true,
        integrationId: typebot.id
      });
    } else {
      sessionId = ticket.typebotSessionId;
      status = ticket.typebotStatus;
    }

    if (!status) return;

    if (body !== typebotKeywordFinish && body !== typebotKeywordRestart) {
      const reqData = JSON.stringify({ message: body });

      const config: AxiosRequestConfig = {
        method: "post",
        url: `${url}/api/v1/sessions/${sessionId}/continueChat`,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        data: reqData
      };

      const requestContinue = await axios.request(config);
      const messages = requestContinue.data?.messages;

      if (!messages || messages.length === 0) {
        await wbot.sendMessage(`${number}@c.us`, {
          text: typebotUnknownMessage
        });
      } else {
        for (const message of messages) {
          if (message.type === "text") {
            await wbot.presenceSubscribe(msg.key.remoteJid);
            await wbot.sendPresenceUpdate("composing", msg.key.remoteJid);
            await delay(typebotDelayMessage);
            await wbot.sendPresenceUpdate("paused", msg.key.remoteJid);

            await wbot.sendMessage(msg.key.remoteJid, {
              text: message.content?.richText?.[0]?.children?.[0]?.text || ""
            });
          }

          if (message.type === "audio") {
            await delay(typebotDelayMessage);

            await wbot.sendMessage(msg.key.remoteJid, {
              audio: {
                url: message.content.url,
                mimetype: "audio/mp4",
                ptt: true
              }
            });
          }

          if (message.type === "image") {
            await delay(typebotDelayMessage);

            await wbot.sendMessage(msg.key.remoteJid, {
              image: { url: message.content.url }
            });
          }
        }
      }
    }

    if (body === typebotKeywordRestart) {
      await ticket.update({
        isBot: true,
        typebotSessionId: null
      });

      await wbot.sendMessage(`${number}@c.us`, {
        text: typebotRestartMessage
      });
    }

    if (body === typebotKeywordFinish) {
      await UpdateTicketService({
        ticketData: {
          status: "closed",
          useIntegration: false,
          integrationId: null
        },
        ticketId: ticket.id,
        companyId: ticket.companyId
      });
    }

  } catch (error) {
    logger.info("Error on typebotListener:", error);
    await ticket.update({ typebotSessionId: null });
    throw error;
  }
};

export default typebotListener;