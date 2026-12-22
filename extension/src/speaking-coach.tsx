import { useEffect, useRef, useState } from "react";
import {
  resultText,
  type CoachAction,
  type CoachUpdate,
} from "../../web/src/lib/coach-protocol";
import type { CoachAudio } from "./coach-audio";
import type { VoiceLine } from "./shared/voice-transcripts";

const labels = {
  question: "听老师提问",
  retell: "轮到你了",
  response: "听老师回应",
  demo: "听对比，准备跟读",
  retry: "跟读一次",
  checking: "正在对比两次录音…",
  feedback: "听老师反馈",
  done: "本轮小结",
};

export interface CoachView {
  state: CoachUpdate;
  audio: CoachAudio;
  hints: string[];
  since: number;
}

export function SpeakingCoachPanel({
  view,
  lines,
  level,
  action,
  exit,
  resume,
}: {
  view: CoachView;
  lines: VoiceLine[];
  level: number;
  action: (action: CoachAction) => void;
  exit: () => void;
  resume: () => void;
}) {
  const { state, audio, hints, since } = view;
  const { phase, target, result } = state;
  const listening = phase === "retry" || phase === "retell";
  const done = phase === "done";
  const total = phase === "retry" ? 10 : 30;
  const [now, setNow] = useState(() => performance.now());
  const [playing, setPlaying] = useState("");
  const player = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!listening) return;
    const timer = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(timer);
  }, [listening, since]);
  useEffect(
    () => () => {
      void player.current?.close();
    },
    [],
  );
  const remaining = Math.max(0, total - Math.max(0, now - since) / 1000);
  const question = lines.find((l) => l.speaker === "assistant")?.text;
  const last = lines[lines.length - 1];
  const words = target?.text.split(" ") ?? [];
  const boundary = target?.boundary;
  function replay(kind: "original" | "demo" | "retry") {
    const pcm = audio.clip(kind);
    if (!pcm.length) return;
    const context = (player.current ??= new AudioContext());
    void context.resume();
    const node = context.createBufferSource();
    const buffer = context.createBuffer(
      1,
      pcm.length,
      kind === "demo" ? 24000 : 16000,
    );
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) samples[i] = pcm[i]! / 32768;
    node.buffer = buffer;
    node.connect(context.destination);
    node.onended = () => setPlaying("");
    setPlaying(kind);
    node.start();
  }
  return (
    <main
      className="voice-page coach"
      id="voice-panel"
      role="tabpanel"
      aria-labelledby="voice-tab"
    >
      <header>
        <strong>30 秒复述</strong>
        <button onClick={exit}>{done ? "返回语聊" : "结束练习"}</button>
      </header>
      <section>
        <div className="coach-status" role="status">
          {labels[phase]}
        </div>
        {done && state.score !== undefined && (
          <p>
            复述流利度 <strong>{state.score} / 100</strong>
          </p>
        )}
        {!target && !done && <h2 lang="en">{question || "正在准备问题…"}</h2>}
        {phase === "response" &&
          last?.speaker === "assistant" &&
          last.text !== question && <p lang="en">{last.text}</p>}
        {phase === "retell" && (
          <>
            <p>用自己的话讲一个重点，想一想再说也可以。</p>
            <div className="coach-hints">
              {hints.map((h) => (
                <span key={h}>{h}</span>
              ))}
            </div>
            {remaining < 24 &&
              !audio.original.some((frame) =>
                frame.some((value) => Math.abs(value) > 900),
              ) && <p>You could start with “The video is about…”</p>}
          </>
        )}
        {target && (
          <>
            <h2 lang="en">
              {boundary ? (
                <>
                  {words.slice(0, boundary - 1).join(" ")}{" "}
                  <mark>
                    {words[boundary - 1]}‿{words[boundary]}
                  </mark>{" "}
                  {words.slice(boundary + 1).join(" ")}
                </>
              ) : (
                target.text
              )}
            </h2>
            <p>{target.cue}</p>
          </>
        )}
        {listening && (
          <>
            <div className="coach-meter" aria-label="麦克风音量">
              {Array.from({ length: 15 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    height:
                      4 +
                      Math.min(
                        32,
                        level * (2 + Math.abs(Math.sin(i * 3.7)) * 4),
                      ),
                  }}
                />
              ))}
            </div>
            <div className="coach-progress">
              <progress max={total} value={remaining} />
              <time>0:{String(Math.ceil(remaining)).padStart(2, "0")}</time>
            </div>
          </>
        )}
        {result && <p role="status">{resultText[result]}</p>}
        {state.degraded && <small>本次评测数据不完整，可听录音对比。</small>}
        {done && (
          <>
            <div className="coach-actions">
              {(["original", "demo", "retry"] as const).map(
                (kind, i) =>
                  audio[kind].length > 0 && (
                    <button
                      key={kind}
                      disabled={!!playing}
                      onClick={() => replay(kind)}
                    >
                      {playing === kind ? "播放中" : "▶"}{" "}
                      {["我的原声", "老师示范", "我的重读"][i]}
                    </button>
                  ),
              )}
            </div>
            <details>
              <summary>查看本轮对话</summary>
              {lines.map((line, i) => (
                <p key={i}>
                  <b>{line.speaker === "user" ? "我" : "老师"}</b>　{line.text}
                </p>
              ))}
            </details>
          </>
        )}
      </section>
      {listening && (
        <footer>
          <button className="voice-primary" onClick={() => action("submit")}>
            我说完了
          </button>
          {phase === "retry" && (
            <div className="coach-actions">
              <button onClick={() => action("repeat")}>再听一次</button>
              <button onClick={() => action("slow")}>慢一点</button>
              <button onClick={() => action("explain")}>中文解释</button>
            </div>
          )}
        </footer>
      )}
      {done && (
        <button className="voice-primary" onClick={resume}>
          继续看视频
        </button>
      )}
    </main>
  );
}
