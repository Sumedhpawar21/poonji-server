import type { Request, Response } from "express";
import { SuccessResponse } from "../../lib/responses/SuccessResponse.js";
import type { AuthedRequest } from "../../middleware/requireAuth.js";
import * as askService from "./ask.service.js";
import type { CreateAskMessageBody } from "./ask.validation.js";
import { getAskMessage } from "./ask.utils.js";
import * as ledgerService from "../ledger/ledger.service.js";
import { AppError } from "../../lib/errors/AppError.js";

function userId(req: Request) {
  return (req as AuthedRequest).userId;
}

export async function listMessages(req: Request, res: Response) {
  const data = await askService.getHistory(userId(req));
  return new SuccessResponse("Ask history loaded", { messages: data }).send(res);
}

export async function clearMessages(req: Request, res: Response) {
  const data = await askService.clearHistory(userId(req));
  return new SuccessResponse("Ask history cleared", { messages: data }).send(res);
}

export async function createMessage(req: Request, res: Response) {
  const body = req.body as CreateAskMessageBody;
  const data = await askService.runAskTurn(userId(req), body.text);
  return new SuccessResponse("Ask reply ready", data).send(res);
}

/** SSE stream: status / token / done / error */
export async function createMessageStream(req: Request, res: Response) {
  const body = req.body as CreateAskMessageBody;
  const uid = userId(req);

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (event: string, payload: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const result = await askService.runAskTurnStreaming(uid, body.text, {
      onToken: (text) => send("token", { text }),
      onStatus: (status) => send("status", { status }),
    });
    send("done", result);
    res.end();
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Companion failed.";
    send("error", { message });
    res.end();
  }
}

export async function confirmDraft(req: Request, res: Response) {
  const uid = userId(req);
  const message = await getAskMessage(uid, String(req.params.id));
  if (!message) throw new AppError("Message not found.", 404);

  const draft = message.blocks?.find((b) => b.type === "draft");
  if (!draft || draft.type !== "draft") {
    throw new AppError("No draft to confirm on this message.", 400);
  }

  const now = new Date();
  const occurredOn = now.toISOString().slice(0, 10);
  const dateLabel = now.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });

  const activity = await ledgerService.createTransaction(uid, {
    kind: "expense",
    amount: draft.amount,
    title: draft.title,
    category: draft.category,
    icon: "payments",
    paymentMethod: draft.paymentMethod,
    accountId: draft.accountId,
    note: "Confirmed from Ask",
    occurredOn,
    dateLabel,
    group: "Ask",
    backdated: false,
  });

  return new SuccessResponse("Draft saved to ledger", { activity }).send(res);
}
