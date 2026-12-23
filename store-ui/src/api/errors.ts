import axios from 'axios'

/** A readable message from the shared error format, or from the User Profile service ("detail"). */
export const errorMessage = (err: unknown, fallback = 'Something went wrong. Please try again.'): string => {
    if (!axios.isAxiosError(err)) {
        return err instanceof Error && err.message ? err.message : fallback
    }
    const data = err.response?.data as any
    if (data?.error?.message) {
        return data.error.message
    }
    if (typeof data?.detail === 'string') {
        return data.detail
    }
    if (Array.isArray(data?.detail) && data.detail[0]?.msg) {
        const { loc, msg } = data.detail[0]
        return `${loc?.[loc.length - 1] ?? 'Input'}: ${msg}`
    }
    return err.response ? fallback : 'The store cannot be reached right now. Please try again.'
}
