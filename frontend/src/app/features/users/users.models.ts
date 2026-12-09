import type { CurrentUser } from '../auth/auth.models';

export type UserCreate = Pick<CurrentUser, 'email' | 'full_name' | 'role'> & {
  password: string;
};

export type UserUpdate = Partial<Pick<CurrentUser, 'full_name' | 'role' | 'is_active'>>;
