import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, query } from './api.js';

export function useDebounced(value, delay = 250) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

// State of a searchable, paged list. Changing any filter goes back to the first page.
export function useList(path, initialFilters = {}) {
  const [filters, setFilters] = useState({ search: '', ...initialFilters });
  const [page, setPage] = useState(1);
  const settled = useDebounced(filters);
  const params = { ...settled, page };
  const list = useQuery({
    queryKey: [path, params],
    queryFn: () => api.get(path + query(params)),
    placeholderData: keepPreviousData,
  });
  return {
    query: list,
    rows: list.data?.items,
    total: list.data?.total ?? 0,
    filters,
    setFilter: (name) => (event) => {
      setFilters({ ...filters, [name]: event.target.value });
      setPage(1);
    },
    pager: { page, pageSize: 20, total: list.data?.total ?? 0, onChange: setPage },
  };
}
