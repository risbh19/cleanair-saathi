import { useEffect, useState } from "react";
import { api } from "./shared";

export function useAir(path, headers) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError(false);
    api(path, { headers, signal: controller.signal })
      .then(setData)
      .catch((e) => {
        if (e.name !== "AbortError") setError(true);
      });
    return () => controller.abort();
  }, [path, attempt, headers]);
  return { data, setData, error, retry: () => retry((n) => n + 1) };
}
