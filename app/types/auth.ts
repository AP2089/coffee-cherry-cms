export enum UserRole {
  Admin = 'admin',
  Guest = 'guest',
}

export interface AuthUser {
  username: string
  role: UserRole
}
