import morgan from "morgan";
import { envConfig } from "../config/envConfig.js";
import { morganStream } from "../config/logger.js";

const format =
  envConfig.nodeEnv === "production" ? "combined" : "dev";

export const requestLogger = morgan(format, { stream: morganStream });
