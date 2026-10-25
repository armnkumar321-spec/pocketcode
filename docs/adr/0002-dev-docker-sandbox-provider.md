# ADR 0002: Dev-only Docker sandbox provider; Judge0 sign-off on a Linux VM

- Status: accepted (Stage 3), chosen by the project owner on 2026-10-26
- Date: 2026-10-26

## Context

The locked decision is self-hosted Judge0 CE on an isolated VM, behind an `ExecutionProvider`
interface (Blueprint §1, §10, §23). The development machine is an Apple M2. Its Docker Desktop VM is
aarch64 with cgroup v2. Judge0 CE v1.13.1 (latest, April 2024) ships amd64-only images and its
isolate sandbox needs cgroup v1. Its own release notes require booting Linux with
`systemd.unified_cgroup_hierarchy=0`, and Judge0 is only tested on Linux. So Judge0 cannot run on
this machine, and Stage 3's "all 6 languages run end to end, abuse cases contained" cannot be
verified against Judge0 here.

## Decision

1. Everything above the provider (API `/runs`, BullMQ queue, quotas, the exec-adapter worker,
   result storage, the web console) is built as designed and does not know which provider runs
   the code.
2. A **dev-only `DockerSandboxProvider`** in `apps/exec-adapter` runs each job in a throwaway
   container:
   - `--network none`, `--read-only` root filesystem with small `tmpfs` mounts
   - `--memory` = `--memory-swap` (no swap), `--pids-limit`, `--cpus`
   - `--cap-drop ALL`, `no-new-privileges`, a non-root user
   - CPU limit via `ulimit -t`, a wall-clock kill, and output capped while streaming

   It uses official multi-arch images (gcc, eclipse-temurin, python, node). It exists so the
   golden and abuse suites, and the whole product, work locally. It refuses to start when
   `NODE_ENV=production`.

3. The **`Judge0Provider`** is written in full (submit, poll, status mapping, limits) and
   contract-tested against a fake Judge0 HTTP server. `infra/judge0/` holds the VM's compose file,
   a hardened `judge0.conf` and setup steps (cgroup v1 boot flag, egress firewall).
4. Provider choice is config (`EXECUTION_PROVIDER=docker|judge0`), per Blueprint §23.

## Consequences

- Stage 3 is "done" locally with the Docker provider. **Judge0 sign-off is a tracked open item.**
  Before Stage 5's launch gate, run the same golden and abuse suites with
  `EXECUTION_PROVIDER=judge0` against a cgroup-v1 x86 Linux VM, and run the egress test there.
- Docker containers are weaker isolation than isolate on a dedicated VM. That is acceptable for
  local development only, which is why production refuses this provider.
- Time and memory numbers from the Docker provider are approximate, and they differ from Judge0's.
