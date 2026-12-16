import { useEffect, useState } from "react";
import { api, UpdateState } from "../api";

/** Live auto-update status from the main process. */
export function useUpdate() {
  const [u, setU] = useState<UpdateState>({ state: "idle" });
  useEffect(() => {
    void api.updateStatus().then(setU);
    return api.onUpdateStatus(setU);
  }, []);
  return u;
}
