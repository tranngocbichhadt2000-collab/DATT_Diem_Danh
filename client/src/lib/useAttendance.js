import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';

export const useAttendance = (options) =>
  useQuery({
    queryKey: ['/me', 'attendance'],
    queryFn: () => api.get('/me/attendance'),
    ...options,
  });
