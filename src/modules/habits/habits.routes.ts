import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validateRequest } from "../../middleware/validateRequest.js";
import {
  confirmHabit,
  createHabit,
  dismissHabit,
  listHabits,
  pauseHabit,
} from "./habits.controller.js";
import { createHabitSchema, habitIdSchema } from "./habits.validation.js";

const habitsRouter = Router();

habitsRouter.use(requireAuth);

habitsRouter.get("/", listHabits);
habitsRouter.post("/", validateRequest(createHabitSchema), createHabit);
habitsRouter.post(
  "/:id/confirm",
  validateRequest(habitIdSchema),
  confirmHabit,
);
habitsRouter.post(
  "/:id/dismiss",
  validateRequest(habitIdSchema),
  dismissHabit,
);
habitsRouter.post("/:id/pause", validateRequest(habitIdSchema), pauseHabit);

export default habitsRouter;
