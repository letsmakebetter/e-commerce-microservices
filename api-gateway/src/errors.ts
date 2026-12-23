import { Request, Response } from 'express'

// Shared error envelope of the platform (docs/api-contracts/error-format.md).
export interface ErrorBody {
    error: {
        code: string
        message: string
        details?: unknown
    }
    requestId?: string
}

export const errorBody = (code: string, message: string, requestId?: string, details?: unknown): ErrorBody => ({
    error: { code, message, ...(details === undefined ? {} : { details }) },
    requestId,
})

export const sendError = (_req: Request, res: Response, status: number, code: string, message: string, details?: unknown) => {
    res.status(status).json(errorBody(code, message, res.locals.requestId, details))
}
