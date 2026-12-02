<template>
  <div class="modelLoginGuide">
    <span>还没有可用模型，请在设置中添加供应商并填入 API Key。</span>
    <el-button type="primary" size="small" @click.stop="openLogin">去添加模型</el-button>
  </div>
</template>

<script setup lang="ts">
import { inject } from "vue";

const emit = defineEmits<{ login: [] }>();
const openSettingsPanel = inject<(id: string) => void>("openSettingsPanel");

function openLogin() {
  emit("login");
  // ACT: 账号登录入口已下线，引导改为打开「文本模型」面板去添加供应商。
  openSettingsPanel?.("languageModel");
}
</script>

<style lang="scss" scoped>
.modelLoginGuide {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 16px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
  white-space: normal;
}
</style>
