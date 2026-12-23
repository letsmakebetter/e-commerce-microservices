// Shape of the User Profile service (users-cna-microservice).
export interface User {
    id: number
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
