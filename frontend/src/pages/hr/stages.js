import { useCallback, useState } from "react";
import { useToast } from "../../components/Toasts";
import { t } from "../../lib/i18n";
import { stageLabel } from "../../lib/jobs";

// Moves a candidate to another hiring stage and says whether they were emailed about it.
export function useMoveStage(ws) {
  const toast = useToast();
  const [moving, setMoving] = useState("");
  const move = useCallback(async (app, next) => {
    if (!app || !next || (app.status || "new") === next) return null;
    setMoving(app.id);
    try {
      const saved = await ws.actions.updateApplication(app.id, { status: next });
      const msg = t("{name} moved to {stage}.", { name: app.candidateName, stage: stageLabel(next) });
      toast.success(saved?.emailed ? `${msg} ${t("We emailed them about it.")}` : msg);
      return saved;
    } catch (e) {
      toast.error(e.message);
      return null;
    } finally {
      setMoving("");
    }
  }, [ws, toast]);
  return { move, moving };
}
