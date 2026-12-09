import type { CurrentUser } from '../auth/auth.models';

export type User = CurrentUser;

export type UserCreate = Pick<User, 'email' | 'full_name' | 'role'> & {
  password: string;
};

export type UserUpdate = Partial<Pick<User, 'full_name' | 'role' | 'is_active'>>;
