import { $ } from "bun";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync } from "@toonflow/file";
import { file, write } from "@toonflow/file/bun";
import { dirname, join, resolve } from "node:path";
import desktopConfig from "../../../electrobun.config";
import signWindows from "./signWindows";

if (process.platform !== "win32" || process.arch !== "x64") {
  throw new Error("Omniflow 当前发行包仅支持 Windows x64。");
}

const projectDir = realpathSync(resolve(import.meta.dirname, "../../.."));
process.chdir(projectDir);
const nsisDir = resolve("build/desktop/nsis");
const artifactDir = resolve(desktopConfig.build.artifactFolder);
const outputDir = resolve(process.env.OMNIFLOW_INSTALLER_OUTPUT_DIR ?? "..\\Omniflow安装包");
const installerName = `Omniflow-${desktopConfig.app.version}-Setup.exe`;
const outputFile = join(outputDir, installerName);
const installerDir = resolve("apps/desktop/installer");
const appIcon = resolve("branding/desktop-icon-v2.ico");
const makensis = process.env.NSIS_PATH ?? resolve("../_tools/NSIS/nsis-3.13/makensis.exe");
const csc = join(process.env.WINDIR!, "Microsoft.NET/Framework64/v4.0.30319/csc.exe");
const helperPlatform = "/platform:x64";
const webViewDir = join(nsisDir, "webview2");
const webViewChecker = join(webViewDir, "checkWebView2.exe");
const webViewRuntime = join(webViewDir, "MicrosoftEdgeWebView2RuntimeInstallerX64.exe");
const vcRedist = join(webViewDir, "vc_redist.x64.exe");
const sharedToolsDir = resolve("../_tools");
const suppliedWebViewRuntime = join(sharedToolsDir, "MicrosoftEdgeWebView2RuntimeInstallerX64.exe");
const suppliedVCRedist = join(sharedToolsDir, "VC_redist.x64.exe");
const runningChecker = join(nsisDir, "checkRunning.exe");
const assemblyInfo = resolve("build/desktop/protocol/assemblyInfo.cs");
const initializeInstallScript = join(nsisDir, "initializeInstall.js");
const quotePowerShell = (value: string) => `'${value.replaceAll("'", "''")}'`;
async function copyVerifiedMicrosoftFile(source: string, target: string) {
  if (!existsSync(source)) throw new Error(`未找到用户已下载的微软运行库：${source}`);
  await $`powershell.exe -NoProfile -NonInteractive -Command ${`
$ErrorActionPreference = 'Stop'
Import-Module "$PSHOME/Modules/Microsoft.PowerShell.Security/Microsoft.PowerShell.Security.psd1"
$signature = Get-AuthenticodeSignature -LiteralPath ${quotePowerShell(source)}
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') {
  throw "Microsoft Authenticode verification failed: ${source}"
}`}`.quiet();
  copyFileSync(source, target);
  await $`powershell.exe -NoProfile -NonInteractive -Command ${`
$ErrorActionPreference = 'Stop'
Import-Module "$PSHOME/Modules/Microsoft.PowerShell.Security/Microsoft.PowerShell.Security.psd1"
$signature = Get-AuthenticodeSignature -LiteralPath ${quotePowerShell(target)}
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') {
  throw "Microsoft Authenticode verification failed after staging: ${target}"
}`}`.quiet();
}

const manifest = await file(join(artifactDir, `stable-win-${process.arch}-update.json`)).json();
if (manifest.version !== desktopConfig.app.version || manifest.platform !== "win" || manifest.arch !== process.arch) {
  throw new Error("构建产物版本或架构不一致，请重新构建。");
}
const assemblySource = await file(assemblyInfo).text();
if (!["AssemblyVersion", "AssemblyFileVersion"].every(name => assemblySource.includes(`[assembly: ${name}("${manifest.version}.0")]`))
    || !assemblySource.includes(`[assembly: AssemblyInformationalVersion("${manifest.version}")]`)) {
  throw new Error("Windows 版本信息与更新归档不一致，请重新运行 package:desktop。");
}

mkdirSync(webViewDir, { recursive: true });
mkdirSync(outputDir, { recursive: true });
const stagingDir = mkdtempSync(join(nsisDir, "payload"));
const defaultSkillsDir = join(stagingDir, "defaultSkills");
const tarFile = join(stagingDir, "app.tar");
const installerTar = join(stagingDir, "installerPayload.tar");
const updateHelper = join(stagingDir, "updateHelper.exe");
const stagedOutputFile = join(stagingDir, installerName);
try {
  const archive = await file(join(artifactDir, manifest.artifact.file)).arrayBuffer();
  await write(tarFile, Bun.zstdDecompressSync(archive));
  const { stdout: archiveListing } = await $`tar.exe -tf ${tarFile}`.quiet();
  // ACT: bsdtar 按系统代码页输出成员名，按 latin1 保留原始字节比较；代码页无法表示的字符会被替换，届时需改为自行解析 TAR 头。
  const archiveEntries = archiveListing.toString("latin1").split(/\r?\n/).filter(Boolean);
  const appRootName = desktopConfig.app.name.replace(/\s/g, "");
  const runtimeMember = `${appRootName}/bin/bun.exe`;
  const embeddedSkillsPrefix = `${appRootName}/Resources/app/skills/`;
  if (archiveEntries.filter(name => name === runtimeMember).length !== 1) {
    throw new Error("SDK 更新归档必须包含且仅包含一份目标 Bun，请重新运行 package:desktop。");
  }
  // 客户 Skill 作为可编辑的 data 文件预装；排除稳定归档中的程序内副本。
  // ACT: USTAR 不生成 PAX 编码声明；超出其路径或单文件 8 GiB 上限时直接失败，不回退到 PAX。
  await $`tar.exe -cf ${installerTar} --format=ustar --options hdrcharset=UTF-8 --exclude ${`${embeddedSkillsPrefix}*`} ${`@${tarFile}`}`.quiet();
  // USTAR 头不带编码声明，读取时同样指定 UTF-8，与原 PAX 归档的成员名按同一字符集列出。
  const { stdout: installerListing } = await $`tar.exe -tf ${installerTar} --options hdrcharset=UTF-8`.quiet();
  const installerEntries = installerListing.toString("latin1").split(/\r?\n/).filter(Boolean);
  const expectedInstallerEntries = archiveEntries.filter(name => !name.startsWith(embeddedSkillsPrefix));
  if (installerEntries.some(name => name.startsWith(embeddedSkillsPrefix))
    || installerEntries.filter(name => name === runtimeMember).length !== 1
    || installerEntries.sort().join("\n") !== expectedInstallerEntries.sort().join("\n")) {
    throw new Error("安装归档必须保留应用和 Bun，同时排除程序内置 Skill 副本。");
  }
  const defaultSkills = ["canvas", "omniailab-ai-director", "v118workflow", "workflow"];
  for (const skill of defaultSkills) {
    const source = join(projectDir, "packages/skills", skill);
    if (!existsSync(join(source, "SKILL.md"))) throw new Error(`缺少客户默认 Skill：${skill}`);
    await $`robocopy.exe ${source} ${join(defaultSkillsDir, skill)} /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /XJ /NFL /NDL /NP`.quiet().nothrow();
    if (!existsSync(join(defaultSkillsDir, skill, "SKILL.md"))) throw new Error(`客户默认 Skill 暂存失败：${skill}`);
  }
  // ACT: 安装器使用归档中的同一份助手；只读取指定成员的字节，不解压归档路径或链接。
  const helpers = ["startupLauncher.exe", "protocolLauncher.exe", "saveFileDialog.exe", "updateHelper.exe"];
  for (const name of helpers) {
    const member = `${desktopConfig.app.name.replace(/\s/g, "")}/Resources/app/${name}`;
    const { stdout } = await $`tar.exe -xOf ${tarFile} ${member}`.quiet();
    await write(join(stagingDir, name), stdout);
  }
  await $`powershell.exe -NoProfile -NonInteractive -Command ${`
$ErrorActionPreference = 'Stop'
Import-Module "$PSHOME/Modules/Microsoft.PowerShell.Security/Microsoft.PowerShell.Security.psd1"
foreach ($path in @(${helpers.map(name => quotePowerShell(join(stagingDir, name))).join(", ")})) {
  $info = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($path)
  if ($info.ProductVersion -ne ${quotePowerShell(manifest.version)} -or [Version]$info.FileVersion -ne [Version]${quotePowerShell(`${manifest.version}.0`)}) {
    throw "Archived helper version mismatch; rebuild with package:desktop: $path"
  }
  if (${process.env.windowsSigningThumbprint === undefined ? "$false" : "$true"}) {
    $signature = Get-AuthenticodeSignature -LiteralPath $path
    if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate -or $signature.SignerCertificate.Thumbprint -ne ${quotePowerShell(process.env.windowsSigningThumbprint?.trim() ?? "")}) {
      throw "Archived helper signature mismatch; rebuild with package:desktop: $path"
    }
  }
}`}`;
  // ACT: 安装脚本在临时目录执行，先打包文件层依赖，避免依赖开发目录的 node_modules。
  const initializeInstallBuild = await Bun.build({
    entrypoints: [join(installerDir, "initializeInstall.ts")],
    outdir: nsisDir,
    target: "bun",
    minify: true,
  });
  if (!initializeInstallBuild.success) throw new AggregateError(initializeInstallBuild.logs, "安装初始化脚本构建失败。");

  // Microsoft-supported WebView2 registry detection; compile the lightweight checker with the inbox .NET compiler.
  await $`${csc} /nologo /target:exe /platform:x64 /optimize+ /out:${webViewChecker} ${join(installerDir, "checkWebView2.cs")}`;
  await $`${csc} /nologo /target:exe ${helperPlatform} /optimize+ /out:${runningChecker} ${assemblyInfo} ${join(installerDir, "checkRunning.cs")}`;
  await signWindows([webViewChecker, runningChecker]);
  await copyVerifiedMicrosoftFile(suppliedWebViewRuntime, webViewRuntime);
  await copyVerifiedMicrosoftFile(suppliedVCRedist, vcRedist);

  const signingArgs = process.env.windowsSigningThumbprint?.trim()
    ? [`/DwindowsSignCommand="${process.execPath}" "${join(import.meta.dirname, "signWindows.ts")}"`]
    : [];
  await $`${makensis} /INPUTCHARSET UTF8 ${signingArgs} /DwebView2Dir=${webViewDir} /DvcRedist=${vcRedist} /DrunningChecker=${runningChecker} /DupdateHelper=${updateHelper} /DappIcon=${appIcon} /DdefaultSkillsDir=${defaultSkillsDir} /DappVersion=${
    desktopConfig.app.version
  } /DappArch=${process.arch} /DappIdentifier=${desktopConfig.app.identifier} /DappTar=${installerTar} /DappHash=${manifest.hash} /DoutputFile=${stagedOutputFile} /DinitializeInstallScript=${initializeInstallScript} ${join(installerDir, "installer.nsi")}`;
  await signWindows([stagedOutputFile]);
  renameSync(stagedOutputFile, outputFile);
  console.log(`NSIS 安装包：${outputFile}`);
} finally {
  if (dirname(realpathSync(stagingDir)) !== realpathSync(nsisDir)) throw new Error("拒绝清理暂存目录以外的路径。");
  rmSync(stagingDir, { recursive: true });
}
