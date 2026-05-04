import axios from "axios";
import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";

interface SendTextParams {
  whatsapp: Whatsapp;
  to: string;
  body: string;
}

interface SendMediaParams {
  whatsapp: Whatsapp;
  to: string;
  mediaUrl: string;
  mediaType: "image" | "audio" | "video" | "document";
  caption?: string;
  filename?: string;
}

const GUPSHUP_API_URL = "https://api.gupshup.io/sm/api/v1/msg";

export const sendGupshupTextMessage = async ({
  whatsapp,
  to,
  body
}: SendTextParams): Promise<void> => {
  const { phoneNumber, apiKey } = extractGupshupCredentials(whatsapp);

  try {
    await axios.post(
      GUPSHUP_API_URL,
      new URLSearchParams({
        channel: "whatsapp",
        source: phoneNumber,
        destination: to,
        "src.name": whatsapp.name,
        message: JSON.stringify({ type: "text", text: body })
      }),
      {
        headers: {
          apikey: apiKey,
          "Content-Type": "application/x-www-form-urlencoded"
        }
      }
    );
  } catch (err: any) {
    throw new AppError(
      `Gupshup send error: ${err?.response?.data?.message || err.message}`
    );
  }
};

export const sendGupshupMediaMessage = async ({
  whatsapp,
  to,
  mediaUrl,
  mediaType,
  caption,
  filename
}: SendMediaParams): Promise<void> => {
  const { phoneNumber, apiKey } = extractGupshupCredentials(whatsapp);

  const messagePayload: Record<string, string> = {
    type: mediaType,
    url: mediaUrl
  };

  if (caption) messagePayload.caption = caption;
  if (filename) messagePayload.filename = filename;

  try {
    await axios.post(
      GUPSHUP_API_URL,
      new URLSearchParams({
        channel: "whatsapp",
        source: phoneNumber,
        destination: to,
        "src.name": whatsapp.name,
        message: JSON.stringify(messagePayload)
      }),
      {
        headers: {
          apikey: apiKey,
          "Content-Type": "application/x-www-form-urlencoded"
        }
      }
    );
  } catch (err: any) {
    throw new AppError(
      `Gupshup media send error: ${err?.response?.data?.message || err.message}`
    );
  }
};

// Helpers

function extractGupshupCredentials(whatsapp: Whatsapp) {
  // Gupshup credentials ficam no campo "session" do Whatsapp como JSON
  // Ex: { "phoneNumber": "5511999999999", "apiKey": "xxx" }
  if (!whatsapp.session) {
    throw new AppError("Credenciais Gupshup não configuradas nesta conexão.");
  }

  let credentials: { phoneNumber: string; apiKey: string };
  try {
    credentials = JSON.parse(whatsapp.session);
  } catch {
    throw new AppError("Credenciais Gupshup inválidas (formato JSON esperado).");
  }

  if (!credentials.phoneNumber || !credentials.apiKey) {
    throw new AppError(
      "Credenciais Gupshup incompletas: phoneNumber e apiKey são obrigatórios."
    );
  }

  return credentials;
}
