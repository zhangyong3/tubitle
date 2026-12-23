import { useCallback, useEffect, useState } from "react";
import { t } from "./shared/i18n";

const recordsGuideKey = "lookupRecordsGuideSeen";
export const RECORDS_GUIDE_TEXT_ID = "lookup-records-guide-text";
export type RecordsGuideTarget = "library" | "history";

export async function claimRecordsGuide(isCurrent: () => boolean): Promise<boolean> {
  // Several YouTube panels can be open in the same browser profile.
  return navigator.locks.request(recordsGuideKey, async () => {
    const stored = await chrome.storage.local.get(recordsGuideKey);
    if (!isCurrent() || stored[recordsGuideKey] === true) return false;
    await chrome.storage.local.set({ [recordsGuideKey]: true });
    return true;
  });
}

export function useRecordsGuide(target: RecordsGuideTarget | undefined) {
  const [shown, setShown] = useState<RecordsGuideTarget>();
  const dismiss = useCallback(() => setShown(undefined), []);
  useEffect(() => {
    if (!target) {
      dismiss();
      return;
    }
    let current = true;
    void claimRecordsGuide(() => current).then((claimed) => {
      if (current && claimed) setShown(target);
    }).catch(() => undefined);
    return () => { current = false; };
  }, [target, dismiss]);

  return { visibleTarget: shown === target ? shown : undefined, dismiss };
}

export function RecordsGuide({ target, onDismiss }: {
  target: RecordsGuideTarget;
  onDismiss: () => void;
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onDismiss();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onDismiss]);

  return <div className="records-guide" dir="auto">
    <p id={RECORDS_GUIDE_TEXT_ID} role="status">
      {target === "library"
        ? t("点这里打开学习库，查看已同步的查词和句析记录。")
        : t("点这里查看本机的查词和句析记录。")}
    </p>
    <button type="button" onClick={onDismiss}>{t("跳过引导")}</button>
  </div>;
}
