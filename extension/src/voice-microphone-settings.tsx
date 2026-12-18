import { useState } from "react";
import { t } from "./shared/i18n";

export function VoiceMicrophoneSettings() {
  const [micStatus, setMicStatus] = useState("");

  async function enableMicrophone() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      stream.getTracks().forEach((track) => track.stop());
      setMicStatus("已获得麦克风权限");
    } catch {
      setMicStatus("无法使用麦克风，请检查 Chrome 和系统的麦克风权限");
    }
  }

  return <section className="card">
    <h2>{t("AI 语聊")}</h2>
    <div className="actions">
      <button className="secondary" type="button" onClick={() => void enableMicrophone()}>{t("授权麦克风")}</button>
    </div>
    {micStatus && <p className="hint" role="status">{t(micStatus)}</p>}
  </section>;
}
