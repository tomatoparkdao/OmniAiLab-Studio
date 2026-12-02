import { defineStore } from "pinia";

export const useDeveloperStore = defineStore("developer", {
  state: () => ({ developerConfirmed: false, pendingSettingsPanel: "" as string }),
  persist: { key: "toonflow.developer", storage: localStorage, pick: ["developerConfirmed"] },
});
