// 客户端（apps/desktop、apps/mobile）已移除，此处仅保留 Web / Server 运行时需要的字段：
// apps/server/src/index.ts、apps/server/scripts/build.ts、apps/web/vite.config.ts、
// compat/ohos/build.ts 均只读取 app.version。
export default {
  app: {
    name: "toonflow",
    identifier: "local.toonflow.desktop",
    version: process.env.appVersion ?? "2.0.0",
    urlSchemes: ["toonflow"],
  },
};
