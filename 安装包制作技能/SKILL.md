---
name: omniflow-windows-installer
description: Build and verify Omniflow Windows x64 NSIS installers from the existing Electrobun portable artifact. Use for this repository's release packaging, dependency bundling, user-data isolation, branding, or installer audits.
---

# Omniflow Windows Installer

Use this skill when packaging the Omniflow desktop application for Windows. It records the tested repository workflow; inspect current source and artifacts before relying on any version-specific detail.

## Non-negotiable boundaries

- Work only in `F:\Codex项目\OMNIAILAB画布` and its designated subfolders for builds, tools, downloads, temporary files, and backups. Do not place project artifacts on `C:` unless the user explicitly authorizes it.
- Never alter or use `F:\Omniflow` as a build/deployment target during installer creation. Treat its `data` directory as private user data.
- Keep program files separate from user data. Installed user data belongs under the dynamically detected install root's `data` directory. Upgrade/uninstall logic must preserve that directory.
- Never include private projects, API keys, user databases/history, caches, or arbitrary user Skills in a customer installer. Ship only the product and the explicitly approved default Skill allowlist below.
- Do not reinstall dependencies or rebuild the desktop app if a valid stable portable artifact already exists. Prefer the existing `build\desktop\artifacts\stable-win-x64-toonflow.tar.zst` and inspect its version and contents first.
- Do not run the generated Setup or uninstaller on the development machine when the user has prohibited installation testing. Static validation is not installation/runtime acceptance; report that distinction.
- Do not install system-wide build tools, change global environment variables, execute prerequisite installers, modify shortcuts/registry, or push Git unless separately authorized.
- Preserve internal Toonflow package IDs, protocol, database identifiers, copyright/license notices, and historical paths unless a request specifically authorizes those changes.

## Repository and artifact layout

The project workspace has historically been `F:\Codex项目\OMNIAILAB画布\OmniAiLab-Studio-main`. Keep tools in the project-level `_tools` directory and packaging outputs in `F:\Codex项目\OMNIAILAB画布\Omniflow安装包`. Keep backups outside any build directory that the packaging scripts may clean. Never store the installer or private data in Git.

Before packaging:

1. Read repository `AGENTS.md` and the requested safety-iteration skill, if available.
2. Check `git status`, current branch and recent commits. Record existing user changes; do not reset, clean, checkout over, or stage unrelated files.
3. Confirm the stable artifact exists and is the intended version. If a new build is actually required, back up the runnable application and confirm all user-data backups live outside build/temp directories before proceeding.
4. Confirm the formal runtime directory and its `data` are untouched. Do not let build scripts target the formal runtime directory.
5. Confirm the package output and all temporary/cache paths are on the approved F: project tree.

## Reuse NSIS and validate prerequisites

- Reuse the local NSIS 3.13 ZIP distribution, historically at `F:\Codex项目\OMNIAILAB画布\_tools\NSIS\nsis-3.13\makensis.exe`. Do not install NSIS globally or redownload it when the verified local copy is available.
- Compile the repository's NSIS script through the existing packaging script/toolchain (historically `apps\desktop\scripts\packageWindows.ts`) and pass the already-built stable archive. Avoid commands that trigger an unnecessary app rebuild.
- WebView2 detection can use Microsoft's documented registry mechanism rather than requiring the original C++ detector. Check the Evergreen runtime client key `{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}` in the applicable HKLM/HKCU registry views and enforce the minimum version required by the current installer source. The established fallback was the bundled Microsoft standalone offline installer launched silently by the installer when absent.
- VC++ x64 detection uses `HKLM\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64` and its `Installed` value. The established fallback was the bundled Microsoft `VC_redist.x64.exe` when absent.
- Verify the Authenticode signature and file version of each Microsoft prerequisite with local tools before packaging. Historical files under `_tools` were `MicrosoftEdgeWebView2RuntimeInstallerX64.exe` and `VC_redist.x64.exe`; discover current paths rather than assuming they still exist.
- Do not execute prerequisite installers while packaging. Do not claim the prerequisite install path was runtime-tested unless it was tested on an authorized machine.
- Registry-based WebView2 detection was implemented using in-box .NET Framework C# compilation, avoiding Visual Studio Build Tools. Reuse that approach if the detector source supports it; do not weaken/remove prerequisite checks just to make the build pass.

## Product contents and data safety

- Inspect archive members before packaging. Verify x64 architecture, intended app version, and exactly the expected Bun runtime. Ensure no `data` directory, personal project, API credential/config, or user history is present.
- The stable artifact has a top-level `toonflow` directory and upstream internal Skills. Customer packaging must exclude arbitrary/private Skill data and seed only the approved default Skills from the repository's product-owned `packages\skills` sources:
  - `canvas`
  - `omniailab-ai-director`
  - `v118workflow`
  - `workflow`
- Preserve the installer behavior that seeds these Skills only for a fresh data root. Upgrades and reinstalls must not overwrite, re-add over user changes, or delete existing Skills.
- The native launcher dynamically resolves the installation root and sets `TOONFLOW_DATA_DIR` to `<install-root>\data`. Keep this mechanism intact. Never hardcode a drive letter, username, or machine-specific data path.
- Verify NSIS upgrade and uninstall sections preserve `<install-root>\data`; program-file replacement must not remove it. Installation should work in a user-writable per-user directory without requiring elevation, except a prerequisite installer may request elevation when missing.
- The installed `Resources\version.json` is configured with an empty `baseUrl` to disable the original Toonflow update feed. Preserve the underlying update module unless explicitly requested otherwise.

## Branding

- Use the approved `branding\desktop-icon-v2.ico` for NSIS setup, uninstaller, and shortcuts through the existing NSIS icon directives.
- Do not replace `Resources\app.ico` or unrelated public assets as a shortcut to installer branding.
- Keep installer product/display names Omniflow while preserving internal package/application identifiers and protocol compatibility.

## Build and static acceptance

1. Review `package.json`, `apps\desktop\scripts\packageWindows.ts`, NSIS scripts, launcher source, update initialization, and relevant skill-copy logic before invoking a command. Confirm the script consumes the existing stable archive rather than rebuilding it.
2. Run the packaging command with a finite timeout. Stop after two evidence-based attempts at the same error; report a real missing prerequisite instead of repeating network/environment diagnostics.
3. Confirm `makensis.exe` completed successfully and the output exists at the approved output location.
4. Static-check the output: PE executable header, expected product version, embedded Omniflow icon, file size/hash, and NSIS log. Inspect the script for data-preservation and prerequisite behavior. Check the installer payload is free of private data and credentials.
5. Report Authenticode status honestly. The known successful package was unsigned (`NotSigned`); do not imply a signature or trust status it does not have.
6. Distinguish successful NSIS compilation and static inspection from an actual install, upgrade, uninstall, WebView2/VC++ installation, or client launch. If local install testing is forbidden, state that it remains for the user's isolated test machine.
7. Do not commit generated installers, tool downloads, user data, or backups. If Git archival is requested, stage only the intended source/documentation paths, inspect the staged diff, commit locally, and do not push without authorization.

## Previous successful packaging reference

The 2026-12-04 package build produced `Omniflow-2.0.0-Setup.exe` at the approved output folder (404,524,173 bytes; SHA-256 `1341C207D7537BC329BC160BE4C1B0491D3F2687F3C7F5E47CB9C80EBE195F7E`). NSIS compilation and static checks passed. The generated package was not run or installed on the build machine, so this record is evidence for packaging/static validation only—not runtime acceptance.
