<template>
  <teleport to="body">
    <div v-if="visible" class="loadingPage" role="status" aria-label="正在加载项目">
      <div class="logoWrap" :class="{ drawn, filling, still }" aria-hidden="true">
        <div class="logoOutline" @animationend="finishDrawing">
          <div ref="logoElement" class="logoPulse" v-html="outlineSvg" />
        </div>
        <img class="logoFill" :src="logoUrl" alt="" @animationend="finishFilling" />
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import logoRaw from "@toonflow/assets/logo.svg?raw";
import logoUrl from "@toonflow/assets/logo.svg";

const props = defineProps<{ active: boolean }>();
const visible = defineModel<boolean>("visible", { default: false });
const drawn = defineModel<boolean>("drawn", { default: false });
// ACT: 取 Logo 的矢量轮廓本身（跳过圆角描边框）逐一描边，动画始终与 logo.svg 同源同形。
// 任一轮廓缺失时退化为静态 Logo，避免动画事件不触发导致加载层无法收起。
const logoDocument = new DOMParser().parseFromString(logoRaw, "image/svg+xml");
const shapes = [...logoDocument.querySelectorAll("path")];
const contours = shapes.flatMap(path => (path.getAttribute("d") || "").match(/M[^M]*/g) ?? []);
const outlineDocument = logoDocument.cloneNode(true) as Document;
for (const path of outlineDocument.querySelectorAll("path, rect")) path.remove();
const root = outlineDocument.documentElement;
for (const [index, contour] of contours.entries()) {
  const outline = outlineDocument.createElementNS("http://www.w3.org/2000/svg", "path");
  outline.setAttribute("d", contour);
  outline.setAttribute("pathLength", "1");
  outline.setAttribute("data-part", String(index));
  root.append(outline);
}
const still = contours.length === 0;
const outlineSvg = still ? "" : new XMLSerializer().serializeToString(root);
const logoElement = ref<HTMLElement>();
const filling = ref(false);
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const reducedMotion = ref(motionPreference.matches);

function updateMotionPreference(event: MediaQueryListEvent) {
  reducedMotion.value = event.matches;
}
motionPreference.addEventListener("change", updateMotionPreference);
onBeforeUnmount(() => motionPreference.removeEventListener("change", updateMotionPreference));

watch([() => props.active, reducedMotion], ([active, reducedMotion]) => {
  if (active) {
    if (!visible.value) {
      drawn.value = false;
      visible.value = true;
    }
    filling.value = false;
  }
  if (reducedMotion) {
    drawn.value = true;
    if (!active) visible.value = false;
  } else if (!active && drawn.value && visible.value) {
    filling.value = true;
  }
}, { immediate: true });

// ACT: 描边动画只是过场，任何异常都要在有限时间内收起加载层，不能把工作区锁在遮罩后面。
let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
watch([() => props.active, visible, drawn], ([active, visible, drawn]) => {
  clearTimeout(fallbackTimer);
  if (!visible || active || drawn) return;
  // 加载层仍在显示且项目已就绪时，补一次填充收尾，避免动画事件丢失导致遮罩残留。
  fallbackTimer = setTimeout(() => { filling.value = true; }, 1200);
}, { immediate: true });
onBeforeUnmount(() => clearTimeout(fallbackTimer));

function finishDrawing(event: AnimationEvent) {
  if (event.target !== logoElement.value?.querySelector("path:last-of-type")) return;
  markDrawn();
}

function markDrawn() {
  drawn.value = true;
  if (!props.active) filling.value = true;
}

function finishFilling() {
  if (!props.active) visible.value = false;
}
</script>

<style lang="scss" scoped>
.loadingPage {
  position: fixed;
  inset: 0;
  z-index: 1100;
  background: var(--el-bg-color);

  // 网格单独成层，用 transform 从中心缩小入场，不逐帧重绘背景尺寸。
  &::before {
    content: "";
    position: absolute;
    inset: 0;
    background-image: radial-gradient(var(--el-border-color) 1px, transparent 1px);
    background-position: center;
    background-size: 20px 20px;
    animation: gridZoom 1.2s cubic-bezier(0.33, 1, 0.68, 1) both;

    @media (prefers-reduced-motion: reduce) { animation: none; }
  }

  .logoWrap {
    position: absolute;
    top: 50dvh;
    left: 50vw;
    width: 96px;
    aspect-ratio: 1;
    transform: translate(-50%, -50%);

    // 先沿轮廓投出黑色阴影再整体反相，暗色主题下即为亮色边缘辉光；描边与填充共用。
    .dark & { filter: drop-shadow(0 0 3px rgb(0 0 0 / 60%)) invert(1); }

    .logoOutline {
      width: 100%;
      line-height: 0;
      will-change: opacity, filter;
      // 时长不超过描边，避免收尾填充提前打断模糊过渡。
      animation: logoFocus 0.7s ease-out both;

      :deep(svg) { display: block; width: 100%; height: auto; overflow: visible; }
      :deep(path) {
        stroke: #000;
        stroke-width: 14;
        stroke-linecap: round;
        stroke-linejoin: round;
        fill: none;
        stroke-dasharray: 1;
        stroke-dashoffset: 1;
        animation: logoDraw 0.65s linear both;
      }
      :deep(path[data-part="1"]) { animation-delay: 0.08s; }
      :deep(path[data-part="2"]) { animation-delay: 0.16s; }
    }

    .logoFill {
      position: absolute;
      inset: 0;
      display: block;
      width: 100%;
      height: 100%;
      opacity: 0;
      will-change: opacity;
    }

    &.drawn .logoOutline :deep(path) { animation: none; stroke-dashoffset: 0; }
    &.drawn .logoPulse { animation: logoPulse 0.9s ease-in-out infinite; will-change: opacity; }
    // 轮廓不可描边时（Logo 没有可用路径）只保留填充，仍然完成收起。
    &.still {
      .logoOutline { display: none; }
      .logoFill { opacity: 1; }
    }
    &.filling {
      .logoOutline { animation: logoOutlineOut 0.25s ease both; }
      .logoPulse { animation-play-state: paused; }
      .logoFill { animation: logoFill 0.25s ease both; }
    }

    @media (prefers-reduced-motion: reduce) {
      .logoOutline { opacity: 0; animation: none; }
      .logoOutline :deep(path) { animation: none; }
      &.drawn .logoPulse { animation: none; }
      .logoFill { opacity: 1; }
    }
  }
}

@keyframes gridZoom {
  from { opacity: 0; transform: scale(1.2); }
  to { opacity: 1; transform: scale(1); }
}

@keyframes logoFocus {
  from { opacity: 0; filter: blur(6px); }
  to { opacity: 1; filter: blur(0); }
}

@keyframes logoDraw {
  from { stroke-dashoffset: 1; }
  to { stroke-dashoffset: 0; }
}

@keyframes logoFill {
  0% { opacity: 0; }
  70%, 100% { opacity: 1; }
}

@keyframes logoOutlineOut {
  0% { opacity: 1; }
  70%, 100% { opacity: 0; }
}

@keyframes logoPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}
</style>
