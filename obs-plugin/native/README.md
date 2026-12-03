# Native OBS plugin (castcall-output.dll)

Native `libobs` plugin used by CastDeck for OBS.

## What it does

- `castcall-output.c` registers the OBS output `castcall_output`.
- On `obs_module_load`:
  - starts the CastDeck server through `castdeck-obs.cmd`
    (`cmd.exe /c`) in headless mode;
  - creates a Windows **Job Object** with
    `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` and assigns the launcher to it, so the
    server and its children stop when OBS exits (even on crash);
  - registers the legacy UDP output, which only auto-starts when
    `CASTCALL_AUTOSTART=1`.
- On `obs_module_unload`:
  - removes the tick callback;
  - safely stops the legacy output if active
    (`obs_output_stop` → wait → `obs_output_force_stop` → `obs_output_release`);
  - terminates remaining helper processes and closes the job.

The legacy output sends program audio as interleaved `f32le` to
`127.0.0.1:4391`. It is kept for compatibility and is **not** used by the
CastDeck dock integration.

## Build

```cmd
cd obs-plugin\native
build.cmd
```

Requirements:

- Visual Studio 2022 Build Tools (C++)
- Windows SDK 10.0.26100
- `libobs` headers from OBS 32.2.1 (`obs-studio/libobs`, sparse checkout)

`obs.lib` is generated from `obs.dll` (OBS 32.2.1) with `obs.def` + `lib.exe`.
`build.cmd` compiles the `.dll` with MSVC and links `ws2_32.lib`.

## Install (requires elevation)

```powershell
Copy-Item castcall-output.dll "C:\Program Files\obs-studio\obs-plugins\64bit\" -Force
```

The installer does this automatically.
