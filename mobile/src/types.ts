export type UserRole = 'student' | 'instructor' | 'admin' | 'superadmin';

export type AuthUser = {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  profile?: Record<string, unknown>;
};
