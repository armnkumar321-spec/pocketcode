# Judge0 execution VM

ADR 0002: Judge0 CE needs an **x86_64 Linux host booted with cgroup v1**. It cannot run on the
Apple Silicon dev laptop, where development uses the Docker sandbox provider instead. This
directory is everything needed for the real execution tier and its sign-off.

## 1. Provision (Blueprint §10, §19)

- A dedicated 4 vCPU / 8 GB **x86_64** VM, Ubuntu 22.04, in the Mumbai region, on its own
  network segment. Nothing else of value lives on it.
- Inbound: SSH from your IP only, and Redis/queue traffic from the API host's **private** IP only.
  Judge0's port 2358 is bound to 127.0.0.1 and is never public.
- **Outbound: blocked**, except package mirrors during setup. Then lock it:

  ```bash
  sudo ufw default deny incoming
  sudo ufw default deny outgoing
  sudo ufw allow in from <your-ip> to any port 22 proto tcp
  sudo ufw allow out to <api-private-ip> port 6379 proto tcp   # queue (Redis) on the API side
  sudo ufw enable
  ```

## 2. cgroup v1 (required by isolate in Judge0 1.13.1)

```bash
sudo sed -i 's/^GRUB_CMDLINE_LINUX="\(.*\)"/GRUB_CMDLINE_LINUX="\1 systemd.unified_cgroup_hierarchy=0"/' /etc/default/grub
sudo update-grub && sudo reboot
# after reboot: must print "tmpfs" (v1), not "cgroup2fs"
stat -fc %T /sys/fs/cgroup/
```

## 3. Judge0

```bash
cp judge0.conf.example judge0.conf && chmod 600 judge0.conf   # fill every change-me
docker compose up -d db redis && sleep 10 && docker compose up -d
curl -s -H "X-Auth-Token: $AUTHN_TOKEN" http://127.0.0.1:2358/about
```

Pin `judge0/judge0:1.13.1` by digest in `docker-compose.yml` once pulled (Blueprint §16:
pinned image digest).

## 4. exec-adapter on the VM

The adapter needs only the queue credentials (a scoped Redis user), never the database:

```bash
EXECUTION_PROVIDER=judge0 JUDGE0_URL=http://127.0.0.1:2358 JUDGE0_AUTH_TOKEN=... \
REDIS_URL=rediss://exec:<password>@<api-private-ip>:6379 CONCURRENCY=3 \
pnpm --filter @pocketcode/exec-adapter start
```

## 5. Sign-off (tracked in STATE.md; part of the Stage 5 launch gate)

- [ ] Golden and abuse suites green against Judge0. Run the same cases through the API with
      `EXECUTION_PROVIDER=judge0` (`apps/api/src/scripts/runTimings.ts` plus the golden programs).
- [ ] **Egress test:** a run that tries TCP to 1.1.1.1:80 and DNS for example.com fails, _and_
      from a shell on the VM: `curl -m 5 https://example.com` fails.
- [ ] p95 run turnaround < 8 s at expected load.
- [ ] Kernel patched; rebuild-from-image procedure written down.
