import { computed, onScopeDispose, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { translate } from "@toonflow/i18n/vue";
import { createBrowserAsr, isBrowserAsrSupported, type BrowserAsrState } from "@toonflow/asr";
import type xSender from "x-sender";

export default function useVoiceInput(options: {
  getSender: () => xSender | undefined;
  active: () => boolean;
  disabled: () => boolean;
  locked: () => boolean;
  onStart: () => void;
}) {
  const voiceSupported = isBrowserAsrSupported();
  const voiceState = ref<BrowserAsrState>("idle");
  const voiceText = ref("");
  const voiceLevel = ref(0);
  // 语音会话是否进行中：从点击麦克风开始，一直到文字写进输入框为止。
  // 这期间麦克风按钮必须保持可点（再点一次＝结束并回填），不能被 locked 禁用。
  const voiceSession = ref(false);
  const voiceBusy = computed(() => voiceSession.value || voiceState.value !== "idle");
  // 提示条只在真正有识别状态时出现，回填收尾阶段不再盖住输入框。
  const voiceActive = computed(() => voiceSession.value);
  const voiceButtonLabel = computed(() => !voiceSupported
    ? "当前浏览器不支持原生语音识别"
    : voiceBusy.value ? "结束语音输入，把识别结果写入输入框" : "点击开始语音输入，再次点击结束并写入输入框");
  let voiceAsr: ReturnType<typeof createBrowserAsr> | undefined;
  let voicePress: { pointerId: number; x: number; y: number; timer: number } | undefined;
  let voiceFinalText = "";
  let meterRun = 0;
  let meterFrame = 0;
  let meterStream: MediaStream | undefined;
  let meterContext: AudioContext | undefined;

  function stopVoiceMeter() {
    meterRun++;
    cancelAnimationFrame(meterFrame);
    meterFrame = 0;
    voiceLevel.value = 0;
    meterStream?.getTracks().forEach(track => track.stop());
    meterStream = undefined;
    const context = meterContext;
    meterContext = undefined;
    if (context && context.state !== "closed") void context.close().catch(error => console.warn("关闭麦克风音量采集失败", error));
  }

  async function startVoiceMeter(asr: ReturnType<typeof createBrowserAsr>) {
    stopVoiceMeter();
    const run = meterRun;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === "undefined") throw new Error("当前环境无法读取麦克风音量");
      const context = new AudioContext();
      meterContext = context;
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (run !== meterRun || voiceAsr !== asr) {
        media.getTracks().forEach(track => track.stop());
        return;
      }
      meterStream = media;
      if (context.state === "suspended") await context.resume();
      if (run !== meterRun || voiceAsr !== asr) return;
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(media).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      let lastUpdate = 0;
      function updateLevel(now: number) {
        if (run !== meterRun) return;
        try {
          if (now - lastUpdate >= 1000 / 30) {
            lastUpdate = now;
            analyser.getByteTimeDomainData(samples);
            let sum = 0;
            for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
            const rms = Math.sqrt(sum / samples.length);
            const level = Math.max(0, Math.min(1, (20 * Math.log10(Math.max(rms, 0.0001)) + 60) / 48));
            voiceLevel.value = Math.max(level, voiceLevel.value * 0.75);
          }
          meterFrame = requestAnimationFrame(updateLevel);
        } catch (error) {
          stopVoiceMeter();
          console.warn("无法读取麦克风音量", error);
        }
      }
      meterFrame = requestAnimationFrame(updateLevel);
    } catch (error) {
      if (run !== meterRun) return;
      stopVoiceMeter();
      console.warn("无法读取麦克风音量", error);
    }
  }

  function clearVoicePress() {
    if (voicePress) window.clearTimeout(voicePress.timer);
    voicePress = undefined;
  }

  // 点按（无按住说话）后补一次开始：长按路径已在 startVoiceInput 里起过识别，这里自动跳过。
  function clickStartVoice() {
    if (!voiceBusy.value) startVoiceInput();
  }

  function armVoiceInput(event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary || options.locked() || !options.active() || options.getSender()?.chatEditor.isComposition ||
      (event.target instanceof Element && event.target.closest("[data-agent-mention]"))) return;
    clearVoicePress();
    // 按下不立即开麦：先挂按住计时器，长按 450ms 才进入按住说话模式。
    // 若用户在计时器触发前松手，pointerup 会把这次按下当作“点一下”处理。
    voicePress = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer: window.setTimeout(startVoiceInput, 450) };
  }

  function moveVoicePress(event: PointerEvent) {
    if (voicePress?.pointerId === event.pointerId && !voiceActive.value && Math.hypot(event.clientX - voicePress.x, event.clientY - voicePress.y) > 8) clearVoicePress();
  }

  function stopVoiceInput() {
    clearVoicePress();
    stopVoiceMeter();
    try {
      voiceAsr?.stop();
    } catch (error) {
      cancelVoiceInput();
      ElMessage.warning(error instanceof Error ? error.message : "无法结束语音识别");
    }
  }

  function releaseVoicePress(event: PointerEvent) {
    if (voicePress?.pointerId !== event.pointerId) return;
    window.clearTimeout(voicePress.timer);
    voicePress = undefined;
    // 长按还没生效就松手＝普通点按，按“点一下开始”处理，不能直接结束。
    if (!voiceBusy.value) {
      clickStartVoice();
      return;
    }
    stopVoiceInput();
  }

  // 麦克风按钮的唯一入口。语义固定为：点一下开始 → 再点一下结束并把文字写进输入框。
  function toggleVoiceInput() {
    if (voiceBusy.value) stopVoiceInput();
    else startVoiceInput();
  }

  function cancelVoiceInput(event?: Event) {
    if (event instanceof KeyboardEvent && event.key !== "Escape") return;
    if (event?.type === "visibilitychange" && !document.hidden) return;
    if (event instanceof KeyboardEvent && voiceBusy.value) event.preventDefault();
    clearVoicePress();
    stopVoiceMeter();
    const asr = voiceAsr;
    voiceAsr = undefined;
    voiceSession.value = false;
    voiceState.value = "idle";
    voiceText.value = "";
    voiceFinalText = "";
    try {
      asr?.destroy();
    } catch (error) {
      console.warn("关闭语音识别失败", error);
    }
  }

  function startVoiceInput() {
    const instance = options.getSender();
    // 不能看 options.locked()：锁定条件里含 voiceActive，等于自己把自己挡住，第二次点就再也起不来。
    if (!instance || !options.active() || options.disabled() || instance.chatEditor.isComposition || voiceBusy.value) return;
    if (!voiceSupported) {
      clearVoicePress();
      ElMessage.warning("当前浏览器或 WebView 不支持原生语音识别，无法使用语音输入，请改用文字输入。");
      return;
    }
    try {
      const asr = createBrowserAsr({
        lang: "zh-CN",
        continuous: true,
        onStateChange(state) {
          if (voiceAsr !== asr || state === "destroyed") return;
          if (state === "idle") void finishVoiceInput(asr, instance);
          else voiceState.value = state;
        },
        onResult({ text, finalText }) {
          if (voiceAsr !== asr) return;
          voiceText.value = text;
          voiceFinalText = finalText;
        },
        onError({ code, message }) {
          if (voiceAsr !== asr) return;
          console.warn("浏览器原生语音识别失败", { code, message, userAgent: navigator.userAgent });
          const errors: Record<string, string> = {
            "not-allowed": translate("麦克风权限未获允许，请在浏览器或系统设置中开启"),
            "service-not-allowed": translate("当前浏览器或 WebView 未允许使用语音识别服务，暂时无法进行语音输入。"),
            "audio-capture": translate("无法使用麦克风，请检查设备连接和占用情况"),
            "no-speech": translate("未检测到语音，请点击麦克风后再说一次"),
            "network": translate("浏览器内置语音服务连接失败（network），请检查网络是否能访问该服务。"),
            "language-not-supported": translate("当前语音识别服务不支持中文"),
          };
          cancelVoiceInput();
          ElMessage.warning(errors[code] ?? `语音识别失败：${message}`);
        },
      });
      voiceAsr = asr;
      voiceSession.value = true;
      voiceText.value = "";
      voiceFinalText = "";
      options.onStart();
      asr.start();
      void startVoiceMeter(asr);
    } catch (error) {
      cancelVoiceInput();
      ElMessage.warning(error instanceof Error ? error.message : "无法启动语音识别");
    }
  }

  async function finishVoiceInput(asr: ReturnType<typeof createBrowserAsr>, instance: xSender) {
    const text = voiceFinalText;
    // 用户点击“结束”后，最后一次临时结果可能还没转成 final，退回用界面上看到的完整文本。
    const spoken = (text || voiceText.value).trim();
    stopVoiceMeter();
    clearVoicePress();
    voiceState.value = "stopping";
    try {
      asr.destroy();
      if (!spoken) {
        ElMessage.warning("没有识别到语音内容，请再点一次麦克风重新说。");
        return;
      }
      if (options.getSender() !== instance || !options.active() || options.disabled()) return;
      // 回填前必须把编辑器解锁回可编辑并确保焦点在正文里：x-sender 的写入目标来自选区，
      // contenteditable=false 时选区为空，setText 会静默丢弃。
      instance.enable();
      if (!instance.chatElement.richText.contains(window.getSelection()?.focusNode ?? null)) instance.focus("last");
      const model = instance.getModel();
      const node = { type: "Write" as const, text: spoken };
      if (model.length <= 1) model[0] = [node, ...model[0]];
      else model.push([node]);
      await instance.reset({ clearHistory: false, chatNode: model });
      if (options.getSender() === instance && options.active() && !options.disabled()) instance.focus("last");
    } catch (error) {
      ElMessage.error(error instanceof Error ? error.message : "语音文字回填失败，未能将识别结果填入输入框。");
    } finally {
      if (voiceAsr === asr) {
        voiceAsr = undefined;
        voiceSession.value = false;
        voiceText.value = "";
        voiceFinalText = "";
        voiceState.value = "idle";
      }
    }
  }

  watch([options.active, options.disabled], ([active, disabled]) => {
    if (!active || disabled) cancelVoiceInput();
  }, { flush: "sync" });
  window.addEventListener("pointermove", moveVoicePress, true);
  window.addEventListener("pointerup", releaseVoicePress, true);
  window.addEventListener("pointercancel", cancelVoiceInput, true);
  window.addEventListener("blur", cancelVoiceInput);
  window.addEventListener("keydown", cancelVoiceInput);
  document.addEventListener("visibilitychange", cancelVoiceInput);
  onScopeDispose(() => {
    cancelVoiceInput();
    window.removeEventListener("pointermove", moveVoicePress, true);
    window.removeEventListener("pointerup", releaseVoicePress, true);
    window.removeEventListener("pointercancel", cancelVoiceInput, true);
    window.removeEventListener("blur", cancelVoiceInput);
    window.removeEventListener("keydown", cancelVoiceInput);
    document.removeEventListener("visibilitychange", cancelVoiceInput);
  });

  return { voiceSupported, voiceState, voiceText, voiceActive, voiceBusy, voiceButtonLabel, voiceLevel, armVoiceInput, toggleVoiceInput, startVoiceInput, stopVoiceInput, clearVoicePress, cancelVoiceInput };
}
