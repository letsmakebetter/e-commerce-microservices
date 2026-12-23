type Level = 'debug' | 'info' | 'warn' | 'error'

const SEVERITY: Record<Level, number> = { debug: 0, info: 1, warn: 2, error: 3 }

/** One JSON line in the team's log format (docs/api-contracts/log-format.md). */
export const log = (level: Level, message: string, fields: Record<string, unknown> = {}) => {
    const minimum = SEVERITY[process.env.LOG_LEVEL as Level] ?? SEVERITY.info
    if (process.env.NODE_ENV === 'test' || SEVERITY[level] < minimum) {
        return
    }
    console.log(JSON.stringify({ time: new Date().toISOString(), level, service: 'api-gateway', message, ...fields }))
}
