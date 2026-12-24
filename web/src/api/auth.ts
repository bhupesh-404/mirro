/** Sign-up, sign-in, the current user and the app settings. */
import { api } from './http';

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface AppConfig {
  evalHooks: boolean;
  /** The AI provider the server is set to use, for example 'claude', 'ollama' or 'stub'. */
  aiProvider: string;
}

export const authApi = {
  signup: (body: { email: string; name: string; password: string }) =>
    api<AuthResponse>('/auth/signup', { method: 'POST', body }),
  login: (body: { email: string; password: string }) => api<AuthResponse>('/auth/login', { method: 'POST', body }),
  me: () => api<User>('/auth/me'),
  config: () => api<AppConfig>('/config'),
};
