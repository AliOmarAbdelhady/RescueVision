import { useQuery } from "@tanstack/react-query";
import { publicFiles } from "@rescuevision/api";

// What the server published from the repository (deploy/scripts/publish.sh).
export function useFiles() {
  return useQuery({ queryKey: ["public", "files"], queryFn: ({ signal }) => publicFiles(signal), retry: 1, staleTime: 60_000 });
}
