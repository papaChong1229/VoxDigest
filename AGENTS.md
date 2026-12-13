# VoxDigest on Windows

Project rules, layout and test commands are in CLAUDE.md; read it first.

- If exec_command fails before running the command with CreateProcessAsUserW error 5 for the WindowsApps pwsh.exe, retry with shell set to cmd.exe and login set to false. Keep the rtk prefix. Use cmd syntax for the outer command.
- For PowerShell syntax run the following through that cmd.exe shell, replacing the read-only test with the intended command. Keep PowerShell commands inside the quoted argument.

      rtk proxy pwsh.exe -NoProfile -NonInteractive -Command "rtk proxy whoami.exe"

- This fallback was verified on this machine with PowerShell 7.7.1. It does not change sandbox permissions. Retire this fallback when the same test succeeds directly in a fresh Codex PowerShell session.
