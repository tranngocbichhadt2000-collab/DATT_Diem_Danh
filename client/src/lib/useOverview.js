import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { api, query } from './api.js';

export const useSemesters = () =>
  useQuery({
    queryKey: ['/classes', 'semesters'],
    queryFn: () => api.get('/classes/semesters'),
  });

// The faculty overview of one semester, the running one unless the address names another.
export function useOverview() {
  const semesters = useSemesters();
  const [params, setParams] = useSearchParams();
  const { items = [], current } = semesters.data ?? {};
  const asked = params.get('semester');
  const semester = (items.includes(asked) ? asked : current) ?? '';
  const path = `/reports/overview${query({ semester })}`;
  const overview = useQuery({
    queryKey: ['/reports', 'overview', semester],
    queryFn: () => api.get(path),
    enabled: semesters.isSuccess,
    placeholderData: keepPreviousData,
  });
  return {
    query: semesters.isError ? semesters : overview,
    semesters: items,
    semester,
    setSemester: (chosen) => setParams({ semester: chosen }, { replace: true }),
    exportPath: `/reports/overview/export${query({ semester })}`,
  };
}
