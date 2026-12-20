import { useCallback, useEffect, useRef, useState } from "react";
import { getUiLanguage, t } from "./shared/i18n";
import { LANGUAGES, languageName } from "./shared/languages";
import {
  DEFAULT_VOICE_PREFERENCES,
  getVoicePreferences,
  normalizeVoiceMode,
  normalizeVoiceReplyLanguage,
  VOICE_PREFERENCE_KEYS,
  type VoicePreferences
} from "./shared/voice-preferences";
import {
  STANDARD_VOICE_CREDITS_PER_MINUTE,
  VOICE_CREDITS_PER_MINUTE,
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

  return <section className="card">
    <h2>{t("AI 语聊")}</h2>
    <div className="field">
      <label htmlFor="voice-mode">{t("语聊模式")}</label>
      <select id="voice-mode" value={preferences.mode} disabled={!loaded} onChange={(event) =>
        void save("mode", normalizeVoiceMode(event.target.value))}>
        <option value="standard">{t("标准模式（{0} 积分/分钟）", STANDARD_VOICE_CREDITS_PER_MINUTE)}</option>
        <option value="live">{t("实时拟真模式 · Gemini Live（{0} 积分/分钟）", VOICE_CREDITS_PER_MINUTE)}</option>
      </select>
      <p className="hint">
        {preferences.mode === "standard"
          ? t("标准模式采用流式识别 + DeepSeek + 多语种语音合成，消耗积分更低，适合日常高频造句与表达练习。")
          : t("实时拟真模式直接理解原声，支持发音与重音纠错及极速打断，消耗积分较高。")}
      </p>
    </div>
    <label>
      <input type="checkbox" checked={preferences.confirmLiveMode} disabled={!loaded} onChange={(event) =>
        void save("confirmLiveMode", event.target.checked)} />
      {t("启用实时语音模式前弹窗提示价格")}
    </label>
    <p className="hint">{t("关闭后，切换至实时语音模式时不再弹出积分费率确认提示。")}</p>
    <div className="field">
      <label htmlFor="voice-microphone">{t("麦克风输入")}</label>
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
    </div>
    <div className="actions">
      <button className="secondary" type="button" disabled={!loaded} onClick={() => void testMicrophone()}>
        {testing ? t("结束测试") : t("测试麦克风")}
      </button>
      {testing && <meter min={0} max={1} value={level} aria-label={t("麦克风音量")} />}
    </div>
    <div className="field">
      <label htmlFor="voice-preset">{t("AI 音色")}</label>
      <div className="voice-preset-controls">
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
      <p id="voice-preview-hint" className="hint">{t("选择音色后可免费试听 Google Chirp 3 HD 的同名英文样音。")}</p>
      {previewFailed && <p className="hint field-error" role="status">{t("无法播放样音，请重试。")}</p>}
    </div>
    <div className="field">
      <label htmlFor="voice-reply-language">{t("回复语言")}</label>
      <select id="voice-reply-language" value={preferences.language} disabled={!loaded} onChange={(event) =>
        void save("language", normalizeVoiceReplyLanguage(event.target.value))}>
        <option value="auto">{t("自动")}</option>
        {LANGUAGES.map(([code]) => <option key={code} value={code}>{languageName(code, getUiLanguage())}</option>)}
      </select>
    </div>
    <label>
      <input type="checkbox" checked={preferences.pushToTalk} disabled={!loaded} onChange={(event) =>
        void save("pushToTalk", event.target.checked)} />
      {t("按住空格说话")}
    </label>
    <p className="hint">{t("开启后，语聊中按住空格键说话、松开自动发送，避免思考停顿被提前打断。")}</p>
    <label>
      <input type="checkbox" checked={preferences.record} disabled={!loaded} onChange={(event) =>
        void save("record", event.target.checked)} />
      {t("录制语聊")}
    </label>
    <p className="hint">{t("开启后，录音和文字会在挂断时自动保存到本机。设置从下一次语聊起生效。")}</p>
    {status && <p className="hint" role="status">{t(status)}</p>}
  </section>;
}
