import { rateLimit } from 'express-rate-limit'
import { GatewayConfig } from '../config'
import { sendError } from '../errors'

/** Limits each client IP to a number of requests per minute. */
export const rateLimiter = (config: GatewayConfig) =>
    rateLimit({
        windowMs: 60 * 1000,
        limit: config.rateLimitPerMinute,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        handler: (req, res) =>
            sendError(req, res, 429, 'TOO_MANY_REQUESTS', 'Too many requests, please try again in a minute.'),
    })
