import type { NextFunction, Request, Response } from "express";
import { guideFileForId } from "../services/guide.service";
import { HttpError } from "../utils/httpError";

export function getGuide(req: Request, res: Response, next: NextFunction): void {
  const guideId = typeof req.params.guideId === "string" ? req.params.guideId : "";
  const file = guideFileForId(guideId);
  if (!file) {
    next(new HttpError(404, "This guide could not be found."));
    return;
  }

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${file.downloadName}"`);
  res.sendFile(file.path, (error) => {
    if (error) next(new HttpError(404, "This guide could not be found."));
  });
}
