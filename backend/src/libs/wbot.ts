import * as Sentry from "@sentry/node";
import type { WASocket, CacheStore } from "@whiskeysockets/baileys";

import Whatsapp from "../models/Whatsapp";
import { logger } from "../utils/logger";
import authState from "../helpers/authState";
import { Boom } from "@hapi/boom";
import AppError from "../errors/AppError";
import { getIO } from "./socket";
import { StartWhatsAppSession } from "../services/WbotServices/StartWhatsAppSession";
import DeleteBaileysService from "../services/BaileysServices/DeleteBaileysService";
import NodeCache from "node-cache";

type Session = WASocket & {
  id?: number;
};

const sessions: Session[] = [];
const retriesQrCodeMap = new Map<number, number>();

export const getWbot = (whatsappId: number): Session => {
  const sessionIndex = sessions.findIndex(s => s.id === whatsappId);

  if (sessionIndex === -1) {
    throw new AppError("ERR_WAPP_NOT_INITIALIZED");
  }

  return sessions[sessionIndex];
};

export const removeWbot = async (
  whatsappId: number,
  isLogout = true
): Promise<void> => {
  try {
    const sessionIndex = sessions.findIndex(s => s.id === whatsappId);

    if (sessionIndex !== -1) {
      if (isLogout) {
        await sessions[sessionIndex].logout();
        sessions[sessionIndex].ws.close();
      }

      sessions.splice(sessionIndex, 1);
    }
  } catch (err) {
    logger.error(err);
  }
};

export const initWASocket = async (whatsapp: Whatsapp): Promise<Session> => {
  return new Promise(async (resolve, reject) => {
    try {
      // 🔥 IMPORT DINÂMICO DO BAILEYS (ESM)
      const baileys = await import("@whiskeysockets/baileys");

      // 🔥 IMPORT DINÂMICO DO LOGGER INTERNO (também ESM)
      const MAIN_LOGGER = await import("@whiskeysockets/baileys/lib/Utils/logger");

      const loggerBaileys = MAIN_LOGGER.default.child({});
      loggerBaileys.level = "error";

      const makeWASocket = baileys.default;

      const {
        Browsers,
        DisconnectReason,
        fetchLatestBaileysVersion,
        makeCacheableSignalKeyStore,
        isJidBroadcast
      } = baileys;

      const io = getIO();

      const whatsappUpdate = await Whatsapp.findOne({
        where: { id: whatsapp.id }
      });

      if (!whatsappUpdate) return;

      const { id, name, provider } = whatsappUpdate;

      const { version, isLatest } = await fetchLatestBaileysVersion();
      const isLegacy = provider === "stable";

      logger.info(`using WA v${version.join(".")}, isLatest: ${isLatest}`);
      logger.info(`isLegacy: ${isLegacy}`);
      logger.info(`Starting session ${name}`);

      let retriesQrCode = 0;
      let wsocket: Session = null;

      const { state, saveState } = await authState(whatsapp);

      const msgRetryCounterCache = new NodeCache();
      const userDevicesCache: CacheStore = new NodeCache();

      wsocket = makeWASocket({
        logger: loggerBaileys,
        printQRInTerminal: false,
        browser: Browsers.appropriate("Desktop"),
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, logger)
        },
        version,
        msgRetryCounterCache,
        userDevicesCache,
        shouldIgnoreJid: jid => isJidBroadcast(jid)
      }) as Session;

      wsocket.ev.on(
        "connection.update",
        async ({ connection, lastDisconnect, qr }) => {
          logger.info(
            `Socket ${name} Connection Update ${connection || ""} ${
              lastDisconnect || ""
            }`
          );

          if (connection === "close") {
            if ((lastDisconnect?.error as Boom)?.output?.statusCode === 403) {
              await whatsapp.update({ status: "PENDING", session: "" });
              await DeleteBaileysService(whatsapp.id);

              io.to(`company-${whatsapp.companyId}-mainchannel`).emit(
                `company-${whatsapp.companyId}-whatsappSession`,
                {
                  action: "update",
                  session: whatsapp
                }
              );

              removeWbot(id, false);
            }

            if (
              (lastDisconnect?.error as Boom)?.output?.statusCode !==
              DisconnectReason.loggedOut
            ) {
              removeWbot(id, false);

              setTimeout(
                () => StartWhatsAppSession(whatsapp, whatsapp.companyId),
                2000
              );
            } else {
              await whatsapp.update({ status: "PENDING", session: "" });
              await DeleteBaileysService(whatsapp.id);

              io.to(`company-${whatsapp.companyId}-mainchannel`).emit(
                `company-${whatsapp.companyId}-whatsappSession`,
                {
                  action: "update",
                  session: whatsapp
                }
              );

              removeWbot(id, false);

              setTimeout(
                () => StartWhatsAppSession(whatsapp, whatsapp.companyId),
                2000
              );
            }
          }

          if (connection === "open") {
            await whatsapp.update({
              status: "CONNECTED",
              qrcode: "",
              retries: 0
            });

            io.to(`company-${whatsapp.companyId}-mainchannel`).emit(
              `company-${whatsapp.companyId}-whatsappSession`,
              {
                action: "update",
                session: whatsapp
              }
            );

            const sessionIndex = sessions.findIndex(
              s => s.id === whatsapp.id
            );

            if (sessionIndex === -1) {
              wsocket.id = whatsapp.id;
              sessions.push(wsocket);
            }

            resolve(wsocket);
          }

          if (qr !== undefined) {
            if (retriesQrCodeMap.get(id) && retriesQrCodeMap.get(id) >= 3) {
              await whatsappUpdate.update({
                status: "DISCONNECTED",
                qrcode: ""
              });

              await DeleteBaileysService(whatsappUpdate.id);

              io.to(`company-${whatsapp.companyId}-mainchannel`).emit(
                "whatsappSession",
                {
                  action: "update",
                  session: whatsappUpdate
                }
              );

              wsocket.ev.removeAllListeners("connection.update");
              wsocket.ws.close();
              wsocket = null;
              retriesQrCodeMap.delete(id);
            } else {
              logger.info(`Session QRCode Generate ${name}`);
              retriesQrCodeMap.set(id, retriesQrCode += 1);

              await whatsapp.update({
                qrcode: qr,
                status: "qrcode",
                retries: 0
              });

              const sessionIndex = sessions.findIndex(
                s => s.id === whatsapp.id
              );

              if (sessionIndex === -1) {
                wsocket.id = whatsapp.id;
                sessions.push(wsocket);
              }

              io.to(`company-${whatsapp.companyId}-mainchannel`).emit(
                `company-${whatsapp.companyId}-whatsappSession`,
                {
                  action: "update",
                  session: whatsapp
                }
              );
            }
          }
        }
      );

      wsocket.ev.on("creds.update", saveState);
    } catch (error) {
      Sentry.captureException(error);
      console.log(error);
      reject(error);
    }
  });
};