import { useCallback, useEffect, useRef, useState } from "react";
import { getUiLanguage, t } from "./shared/i18n";
import { LANGUAGES, languageName } from "./shared/languages";
import { learningPageUrl } from "./shared/learning-sync";
import {
  DEFAULT_VOICE_PREFERENCES,
  getVoicePreferences,
  normalizeVoiceReplyLanguage,
  normalizeVoiceStyle,
  VOICE_PREFERENCE_KEYS,
  type VoicePreferences
} from "./shared/voice-preferences";
import {
  VOICE_NAMES,
  type VoiceName
} from "../../web/src/lib/voice-protocol";

interface MicrophoneTest {
  audio: AudioContext;
  stream?: MediaStream;
  frame?: number;
  timer?: ReturnType<typeof setTimeout>;
}

export function VoiceSettings({ active }: { active: boolean }) {
  const [preferences, setPreferences] = useState(DEFAULT_VOICE_PREFERENCES);
  const [loaded, setLoaded] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [status, setStatus] = useState("");
  const [testing, setTesting] = useState(false);
  const [level, setLevel] = useState(0);
  const [previewing, setPreviewing] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const testRef = useRef<MicrophoneTest | undefined>(undefined);
  const previewRef = useRef<HTMLAudioElement | null>(null);

  const stopPreview = useCallback(() => {
    const audio = previewRef.current;
    if (!audio) return;
    previewRef.current = null;
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    setPreviewing(false);
  }, []);

  const releaseTest = useCallback(() => {
    const test = testRef.current;
    testRef.current = undefined;
    if (!test) return;
    if (test.frame !== undefined) cancelAnimationFrame(test.frame);
    clearTimeout(test.timer);
    test.stream?.getTracks().forEach((track) => track.stop());
    void test.audio.close().catch(() => undefined);
  }, []);

  const refreshDevices = useCallback(async () => {
    const listed = await navigator.mediaDevices?.enumerateDevices();
    setDevices((listed ?? []).filter(({ kind, deviceId }) =>
      kind === "audioinput" && Boolean(deviceId) && deviceId !== "default" && deviceId !== "communications"
    ));
  }, []);

  useEffect(() => {
    let mounted = true;
    void getVoicePreferences().then((saved) => {
      if (!mounted) return;
      setPreferences(saved);
      setLoaded(true);
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!active) return;
    void refreshDevices().catch(() => undefined);
    const onDeviceChange = () => void refreshDevices().catch(() => undefined);
    navigator.mediaDevices?.addEventListener("devicechange", onDeviceChange);
    return () => {
      navigator.mediaDevices?.removeEventListener("devicechange", onDeviceChange);
      releaseTest();
      stopPreview();
      setPreviewFailed(false);
      setTesting(false);
      setLevel(0);
    };
  }, [active, refreshDevices, releaseTest, stopPreview]);

  async function save<Key extends keyof VoicePreferences>(key: Key, value: VoicePreferences[Key]) {
    try {
      await chrome.storage.local.set({ [VOICE_PREFERENCE_KEYS[key]]: value ?? "" });
      setPreferences((current) => ({ ...current, [key]: value }));
      setStatus("");
    } catch {
      setStatus("保存失败，请重试");
    }
  }

  function stopTest() {
    releaseTest();
    setTesting(false);
    setLevel(0);
  }

  function togglePreview() {
    if (previewRef.current) return stopPreview();
    if (!preferences.voice) return;

    setPreviewFailed(false);
    const audio = new Audio(
      `https://docs.cloud.google.com/static/text-to-speech/docs/audio/en-US-Chirp3-HD-${preferences.voice}.wav`
    );
    previewRef.current = audio;
    setPreviewing(true);

    const fail = () => {
      if (previewRef.current !== audio) return;
      stopPreview();
      setPreviewFailed(true);
    };
    audio.onended = stopPreview;
    audio.onerror = fail;
    void audio.play().catch(fail);
  }

  async function testMicrophone() {
    if (testRef.current) return stopTest();
    setStatus("");
    let test: MicrophoneTest | undefined;
    try {
      const audio = new AudioContext();
      test = { audio };
      testRef.current = test;
      setTesting(true);
      const resumed = audio.resume();
      void resumed.catch(() => undefined);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: preferences.microphone ? { deviceId: { exact: preferences.microphone } } : true,
        video: false
      });
      if (testRef.current !== test) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      test.stream = stream;
      await resumed;
      if (testRef.current !== test) return;
      const analyser = audio.createAnalyser();
      const source = audio.createMediaStreamSource(stream);
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const sample = () => {
        if (!test || testRef.current !== test) return;
        analyser.getFloatTimeDomainData(samples);
        setLevel(Math.min(1, Math.sqrt(samples.reduce((sum, value) => sum + value ** 2, 0) / samples.length) * 8));
        test.frame = requestAnimationFrame(sample);
      };
      test.timer = setTimeout(stopTest, 20_000);
      sample();
      void refreshDevices().catch(() => undefined);
    } catch {
      if (test && testRef.current !== test) return;
      stopTest();
      setStatus("无法使用麦克风，请检查 Chrome 和系统的麦克风权限");
    }
  }

  return <section className="card voice-settings-card">
    <h2>{t("AI 语聊")}</h2>

    <div className="voice-section">
      <div className="voice-section-head">
        <label id="voice-mode-label">{t("语聊模式")}</label>
        <a className="voice-pricing-link" href={learningPageUrl("pricing", getUiLanguage())} target="_blank" rel="noreferrer">{t("查看费率说明")}</a>
      </div>
      <div className="voice-mode-cards" role="radiogroup" aria-labelledby="voice-mode-label">
        <button
          type="button"
          className="voice-mode-card"
          data-mode="standard"
          role="radio"
          aria-checked={preferences.mode === "standard"}
          disabled={!loaded}
          onClick={() => void save("mode", "standard")}
        >
          <span className="voice-mode-card-head">
            <span className="voice-mode-card-title">{t("标准模式")}</span>
            <span className="voice-mode-tag" data-mode="standard">{t("按住空格说话")}</span>
          </span>
          <span className="voice-mode-card-desc">
            {t("按住空格说话，松开自动发送。不怕思考停顿，适合日常造句、纠错和复述练习。")}
          </span>
        </button>
        <button
          type="button"
          className="voice-mode-card"
          data-mode="live"
          role="radio"
          aria-checked={preferences.mode === "live"}
          disabled={!loaded}
          onClick={() => void save("mode", "live")}
        >
          <span className="voice-mode-card-head">
            <span className="voice-mode-card-title">{t("实时语音模式")}</span>
            <span className="voice-mode-tag" data-mode="live">{t("免提 · 随时打断")}</span>
          </span>
          <span className="voice-mode-card-desc">
            {t("免提直连，无需按键，支持随时打断。更适合已有一定开口基础、追求像真人通话般自然交流的进阶用户。")}
          </span>
        </button>
      </div>
      <div className="voice-toggle-row">
        <label className="voice-toggle-label">
          <input type="checkbox" checked={preferences.confirmLiveMode} disabled={!loaded} onChange={(event) =>
            void save("confirmLiveMode", event.target.checked)} />
          <span>{t("启用实时语音模式前弹窗提示价格")}</span>
        </label>
        <p className="voice-toggle-hint">{t("关闭后，切换至实时语音模式时不再弹出积分费率确认提示。")}</p>
      </div>
    </div>

    <div className="voice-section">
      <div className="voice-settings-grid">
        <div className="field">
          <label htmlFor="voice-microphone">{t("麦克风输入")}</label>
          <div className="voice-inline-control">
            <select id="voice-microphone" value={preferences.microphone} disabled={!loaded} onChange={(event) => {
              stopTest();
              void save("microphone", event.target.value);
            }}>
              <option value="">{t("自动")}</option>
              {preferences.microphone && !devices.some((device) => device.deviceId === preferences.microphone) &&
                <option value={preferences.microphone}>{t("已选麦克风不可用")}</option>}
              {devices.map(({ deviceId, label }, index) =>
                <option key={deviceId} value={deviceId}>{label || t("麦克风 {0}", index + 1)}</option>)}
            </select>
            <button className="secondary" type="button" disabled={!loaded} onClick={() => void testMicrophone()}>
              {testing ? t("结束测试") : t("测试麦克风")}
            </button>
          </div>
          {testing && <meter className="voice-mic-meter" min={0} max={1} value={level} aria-label={t("麦克风音量")} />}
        </div>

        <div className="field">
          <label htmlFor="voice-preset">{t("AI 音色")}</label>
          <div className="voice-inline-control">
            <select id="voice-preset" value={preferences.voice ?? ""} disabled={!loaded} onChange={(event) => {
              stopPreview();
              setPreviewFailed(false);
              void save("voice", (event.target.value || undefined) as VoiceName | undefined);
            }}>
              <option value="">{t("默认")}</option>
              {VOICE_NAMES.map((voice) => <option key={voice} value={voice}>{voice}</option>)}
            </select>
            <button className="secondary" type="button" disabled={!loaded || !preferences.voice}
              aria-describedby="voice-preview-hint" onClick={togglePreview}>
              {previewing ? t("停止试听") : t("试听")}
            </button>
          </div>
          <p id="voice-preview-hint" className="hint">{t("音色同时适用于标准模式与实时语音模式，选择后可免费试听参考风格。")}</p>
          {previewFailed && <p className="hint field-error" role="status">{t("无法播放样音，请重试。")}</p>}
        </div>
      </div>
    </div>

    <div className="voice-section">
      <div className="voice-settings-grid">
        <div className="field">
          <label htmlFor="voice-style">{t("AI 语气风格")}</label>
          <select id="voice-style" value={preferences.style} disabled={!loaded} onChange={(event) =>
            void save("style", normalizeVoiceStyle(event.target.value))}>
            <option value="patient">{t("耐心（默认）")}</option>
            <option value="gentle">{t("温柔鼓励")}</option>
            <option value="humorous">{t("幽默风趣")}</option>
            <option value="sarcastic">{t("毒舌吐槽")}</option>
          </select>
          <p className="hint">
            {preferences.style === "gentle"
              ? t("语气温和、多鼓励，降低开口压力，适合怕犯错的学习者。")
              : preferences.style === "humorous"
                ? t("轻松俏皮、爱用生活化比喻，像有趣的朋友陪你练口语。")
                : preferences.style === "sarcastic"
                  ? t("嘴硬心软的毒舌教练，只吐槽中式表达并立刻给地道改法。")
                  : t("清晰稳重、循序渐进，适合所有阶段的学习者。")}
          </p>
        </div>

        <div className="field">
          <label htmlFor="voice-reply-language">{t("回复语言")}</label>
          <select id="voice-reply-language" value={preferences.language} disabled={!loaded} onChange={(event) =>
            void save("language", normalizeVoiceReplyLanguage(event.target.value))}>
            <option value="auto">{t("自动")}</option>
            {LANGUAGES.map(([code]) => <option key={code} value={code}>{languageName(code, getUiLanguage())}</option>)}
          </select>
        </div>
      </div>

      <div className="voice-toggle-row">
        <label className="voice-toggle-label">
          <input type="checkbox" checked={preferences.record} disabled={!loaded} onChange={(event) =>
            void save("record", event.target.checked)} />
          <span>{t("录制语聊")}</span>
        </label>
        <p className="voice-toggle-hint">{t("开启后，录音和文字会在挂断时自动保存到本机。设置从下一次语聊起生效。")}</p>
      </div>
    </div>

    {status && <p className="hint" role="status">{t(status)}</p>}
  </section>;
}
