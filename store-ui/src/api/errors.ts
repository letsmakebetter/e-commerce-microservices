import axios from 'axios'

/** A readable message from the shared error format (docs/api-contracts/error-format.md). */
export const errorMessage = (err: unknown, fallback = 'Something went wrong. Please try again.'): string => {
    if (!axios.isAxiosError(err)) {
        return err instanceof Error && err.message ? err.message : fallback
    }
    const error = (err.response?.data as any)?.error
    const [detail] = Array.isArray(error?.details) ? error.details : []
    if (detail?.message) {
        return `${detail.field}: ${detail.message}`
    }
    if (error?.message) {
        return error.message
    }
    return err.response ? fallback : 'The store cannot be reached right now. Please try again.'
}
