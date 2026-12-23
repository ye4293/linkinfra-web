import NextAuth from 'next-auth';
import { createAuthConfig } from './auth.config';

export const { auth, handlers, signOut, signIn } = NextAuth(async () =>
  createAuthConfig()
);

export const { auth: serverAuth } = NextAuth(async () =>
  createAuthConfig(true)
);
