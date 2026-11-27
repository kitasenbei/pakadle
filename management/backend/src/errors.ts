export type AppErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429

export class AppError extends Error {
  readonly status: AppErrorStatus

  constructor(status: AppErrorStatus, message: string) {
    super(message)
    this.status = status
  }
}

export class ProgressionError extends Error {}
