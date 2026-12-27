// Shapes of the User Service (users-cna-microservice).
export interface User {
    id: string
    name: string
    email: string
    mobile: string
}

export interface Registration {
    name: string
    email: string
    mobile: string
    password: string
}

export interface Notification {
    id: string
    type: string
    orderId: string
    message: string
    createdAt: string
    read: boolean
}
