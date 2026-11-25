import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "../../api";

export type SearchHit = { id: number; name: string; hint: string | null };
export type SearchResults = {
  organizations: SearchHit[];
  contacts: SearchHit[];
  deals: SearchHit[];
};

/** The top bar's search. The query goes as typed: folding it is the server's job. */
export function useSearch(query: string) {
  return useQuery({
    queryKey: ["search", query],
    queryFn: () => api.get<SearchResults>(`/search?q=${encodeURIComponent(query)}`),
    enabled: query.trim() !== "",
    // The previous results stay on screen until the new ones arrive.
    placeholderData: keepPreviousData,
  });
}
