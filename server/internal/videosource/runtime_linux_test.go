//go:build linux

// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 AI Power Grid
package videosource

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestLinuxCodecSandboxActuallyIsolatesHost(t *testing.T) {
	if err := VerifyRuntime(); err != nil {
		// Only the fixed -version self-test may emit diagnostics. Uploaded
		// media and application environment are never part of this command.
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		command, commandErr := codecCommand(ctx, "ffprobe", t.TempDir(), []string{"-version"})
		if commandErr == nil {
			var diagnostic boundedOutput
			command.Stdout, command.Stderr = &diagnostic, &diagnostic
			runErr := command.Run()
			t.Logf("trusted codec self-test exit=%v diagnostic=%s", runErr, diagnostic.String())
		}
		t.Fatal(err)
	}
	parent := t.TempDir()
	work := filepath.Join(parent, "work")
	if err := os.Mkdir(work, 0o700); err != nil {
		t.Fatal(err)
	}
	secret := filepath.Join(parent, "private-host-file")
	if err := os.WriteFile(secret, []byte("fixture-only"), 0o600); err != nil {
		t.Fatal(err)
	}
	inside := filepath.Join(work, "upload")
	if err := os.WriteFile(inside, []byte("fixture-input"), 0o600); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	// The sandbox mounts its entrypoint as /codec/tool. Launch test probes via
	// the shell so multicall coreutils still receive their real command names.
	probe := func(args ...string) ([]byte, error) {
		return run(ctx, "sh", work, append([]string{"-c", `command "$@"`, "sandbox-probe"}, args...)...)
	}
	if _, err := probe("test", "-e", inside); err != nil {
		t.Fatal("sandbox cannot see its input")
	}
	if _, err := probe("test", "-e", secret); err == nil {
		t.Fatal("sandbox can read a host file outside its workspace")
	}
	if _, err := probe("test", "-e", "/etc/shadow"); err == nil {
		t.Fatal("sandbox exposes host credentials")
	}
	status, err := probe("cat", "/proc/self/status")
	if err != nil || !strings.Contains(string(status), "CapEff:\t0000000000000000\n") {
		t.Fatal("codec retains effective capabilities")
	}
	t.Setenv("GALLERY_SANDBOX_FIXTURE_SECRET", "must-not-reach-codec")
	environment, err := probe("env")
	if err != nil || strings.Contains(string(environment), "GALLERY_SANDBOX_FIXTURE_SECRET") {
		t.Fatal("codec environment not isolated")
	}
	hostNetwork, err := os.Readlink("/proc/self/ns/net")
	if err != nil {
		t.Fatal(err)
	}
	codecNetwork, err := probe("readlink", "/proc/self/ns/net")
	if err != nil || strings.TrimSpace(string(codecNetwork)) == hostNetwork {
		t.Fatal("codec shares the host network namespace")
	}
}
