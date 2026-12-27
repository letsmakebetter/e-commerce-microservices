const { log } = require('./log')

/** An error with an HTTP status and a stable code (docs/api-contracts/error-format.md). */
class ApiError extends Error {
    constructor(status, code, message, details) {
        super(message)
        this.status = status
        this.code = code
        this.details = details
    }
}

const errorHandler = (err, req, res, _next) => {
    let answer = err
    if (err.type === 'entity.too.large') {
        answer = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.')
    } else if (err.type === 'entity.parse.failed') {
        answer = new ApiError(400, 'VALIDATION_ERROR', 'The request body is not valid JSON.')
    } else if (!(err instanceof ApiError)) {
        // The reason goes to the log only, never to the client.
        log('error', 'unexpected error', { requestId: res.locals.requestId, error: err.stack ?? String(err) })
        answer = new ApiError(500, 'INTERNAL_SERVER_ERROR', 'Something went wrong.')
    }
    const { status, code, message, details } = answer
    res.status(status).json({
        error: { code, message, ...(details === undefined ? {} : { details }) },
        requestId: res.locals.requestId,
    })
}

module.exports = { ApiError, errorHandler }
