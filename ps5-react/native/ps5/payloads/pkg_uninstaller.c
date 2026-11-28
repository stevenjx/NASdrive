// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
//
// Removes one installed title through the console's app-install service. An app may not use that
// service, so the engine sends this program to the payload loader (127.0.0.1:9021), which hands it
// the rest of the connection as standard input and output.
//
// Deleting the folders by hand is not the same thing: the service also takes the title out of the
// console's own database, so the home screen stops showing a tile that can no longer start.
//
// Request lines: "PKU1", the title ID.
// Answers: "ready", then "r <seconds>" once a second while the console deletes, then "ok" or
// "fail <code as eight hex digits> <reason>".
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <ps5/kernel.h>

int sceUserServiceInitialize(void*);
int sceKernelLoadStartModule(const char*, size_t, const void*, unsigned, void*, int*);

// A payload that imports the install library never starts on firmware 12.70 and later, so it is
// loaded by path and its functions are looked up.
static int (*initialize)(void);
static int (*uninstall)(const char*);

static int load(void) {
  const int handle = sceKernelLoadStartModule("/system/common/lib/libSceAppInstUtil.sprx", 0, NULL, 0, NULL, NULL);
  if (handle < 0) return handle;
  initialize = (int (*)(void))kernel_dynlib_dlsym(getpid(), (uint32_t)handle, "sceAppInstUtilInitialize");
  uninstall = (int (*)(const char*))kernel_dynlib_dlsym(getpid(), (uint32_t)handle, "sceAppInstUtilAppUnInstall");
  return initialize && uninstall ? 0 : -1;
}

static void say(const char* line) {
  size_t size = strlen(line);
  while (size) {
    ssize_t count = write(STDOUT_FILENO, line, size);
    if (count <= 0) return;
    line += count; size -= (size_t)count;
  }
}

static int read_line(char* line, size_t capacity) {
  size_t length = 0;
  for (;;) {
    char byte;
    if (read(STDIN_FILENO, &byte, 1) != 1) return 0;
    if (byte == '\n') { line[length] = 0; return 1; }
    if (length + 1 >= capacity) return 0;
    line[length++] = byte;
  }
}

static int fail(unsigned code, const char* reason) {
  char line[640];
  snprintf(line, sizeof line, "fail %08x %s\n", code, reason);
  say(line);
  return 1;
}

// A title ID is nine characters of the console's own alphabet, and nothing else: this program runs
// with every right, so it never takes a path from its input.
static int allowed(const char* id) {
  if (strlen(id) != 9) return 0;
  for (const char* it = id; *it; ++it)
    if (!((*it >= 'A' && *it <= 'Z') || (*it >= '0' && *it <= '9'))) return 0;
  return 1;
}

int main(void) {
  char magic[8], title_id[64], line[640], path[96];
  if (!read_line(magic, sizeof magic) || strcmp(magic, "PKU1") || !read_line(title_id, sizeof title_id)) return 1;
  if (!allowed(title_id)) return fail(0, "The title ID is not allowed.");

  say("ready\n");
  (void)sceUserServiceInitialize(NULL);
  int result = load();
  if (result) return fail((unsigned)result, "The install library could not be loaded.");
  if ((result = initialize())) return fail((unsigned)result, "The install service did not start.");

  if ((result = uninstall(title_id))) return fail((unsigned)result, "The console refused to remove the title.");

  // The console deletes in the background; its own folder going away is when the title is gone. The
  // line once a second also keeps the loader's connection from timing out.
  snprintf(path, sizeof path, "/user/app/%s", title_id);
  for (int seconds = 1; seconds <= 120; ++seconds) {
    sleep(1);
    snprintf(line, sizeof line, "r %d\n", seconds);
    say(line);
    if (access(path, F_OK) != 0) { say("ok\n"); return 0; }
  }
  return fail(0, "The title is still on the console after two minutes.");
}
