import {
  QueryCache,
  QueryClient,
  MutationCache,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { createContext, use } from 'react';
import { api } from './api.js';

const ME = ['me'];

// The cached user is an object, null (not signed in) or false (signed out on purpose).
export function createQueryClient() {
  const onError = (error) => {
    if (error.status === 401) client.setQueryData(ME, null);
    if (error.code === 'PASSWORD_CHANGE_REQUIRED') client.invalidateQueries({ queryKey: ME });
  };
  const client = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    // "always": the server is on this machine or the same Wi-Fi, so no internet is needed.
    defaultOptions: {
      queries: { retry: false, networkMode: 'always' },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
  return client;
}

export const useMe = () =>
  useQuery({
    queryKey: ME,
    queryFn: async () => {
      try {
        return (await api.get('/auth/me')).user;
      } catch (error) {
        if (error.status === 401) return null;
        throw error;
      }
    },
    staleTime: Infinity,
  });

// Pages behind a role guard read their user here and not from useMe: when a login ends, that one
// turns null at once, while the page is still on screen.
export const UserContext = createContext(null);
export const useUser = () => use(UserContext);

export function useAuthActions() {
  const client = useQueryClient();
  // Data of the previous account must not show up for the next one on a shared computer.
  const switchTo = (user) => {
    client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== ME[0] });
    client.setQueryData(ME, user);
  };
  return {
    login: async (credentials) => switchTo((await api.post('/auth/login', credentials)).user),
    logout: async () => {
      await api.post('/auth/logout');
      switchTo(false);
    },
    changePassword: async (passwords) =>
      client.setQueryData(ME, (await api.post('/auth/change-password', passwords)).user),
  };
}

export const homeOf = (user) => `/${user.role}`;
