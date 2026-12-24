/**
 * Errors that map to the contract's JSON error shape: {"error": code, "message": text}.
 */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestError extends HttpError {
  constructor(message: string) {
    super(400, "bad_request", message);
  }
}

export class NotFoundError extends HttpError {
  constructor(message: string) {
    super(404, "not_found", message);
  }
}

export class ConflictError extends HttpError {
  constructor(message: string) {
    super(409, "conflict", message);
  }
}

/**
 * The board's row is gone (deleted through the API; its update and snapshot rows went with it), so nothing
 * of it can be saved any more. Stores throw this when a write hits the foreign key to `boards`.
 */
export class BoardGoneError extends NotFoundError {
  constructor(readonly boardId: string) {
    super(`Board ${boardId} not found (it was deleted)`);
  }
}

/** AI undo with nothing to go on: no undo manager in memory for the job and no undoData. */
export class UndoUnavailableError extends HttpError {
  constructor(message: string) {
    super(409, "undo_unavailable", message);
  }
}
