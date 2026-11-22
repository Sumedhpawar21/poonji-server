import type { Request, Response } from "express";
import { SuccessResponse } from "../../lib/responses/SuccessResponse.js";
import type { AuthedRequest } from "../../middleware/requireAuth.js";
import * as habitsService from "./habits.service.js";
import type { CreateHabitBody } from "./habits.validation.js";

function userId(req: Request) {
  return (req as AuthedRequest).userId;
}

export async function listHabits(req: Request, res: Response) {
  const data = await habitsService.listHabits(userId(req));
  return new SuccessResponse("Habits loaded", { habits: data }).send(res);
}

export async function createHabit(req: Request, res: Response) {
  const data = await habitsService.createHabit(
    userId(req),
    req.body as CreateHabitBody,
  );
  return new SuccessResponse("Habit created", { habits: data }).send(res);
}

export async function confirmHabit(req: Request, res: Response) {
  const data = await habitsService.confirmHabit(
    userId(req),
    String(req.params.id),
  );
  return new SuccessResponse("Habit enabled", { habits: data }).send(res);
}

export async function dismissHabit(req: Request, res: Response) {
  const data = await habitsService.dismissHabit(
    userId(req),
    String(req.params.id),
  );
  return new SuccessResponse("Habit dismissed", { habits: data }).send(res);
}

export async function pauseHabit(req: Request, res: Response) {
  const data = await habitsService.pauseHabit(
    userId(req),
    String(req.params.id),
  );
  return new SuccessResponse("Habit paused", { habits: data }).send(res);
}
