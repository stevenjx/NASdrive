// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
#pragma once
#include <cstdint>
#include <string>
#include <vector>
// PKG installation and removal through the console's app-install service, one at a time.
namespace packages {
// `status`: the console's install stage ("transferring", "promoting", "playable"), or "removing".
struct Snapshot { std::uint32_t id = 0; std::string state = "queued", error, content_id, status; std::uint64_t written = 0, total = 0; };
std::uint32_t install(std::string path, std::string name, std::string& error);
// Removes an installed title and everything the console filed under it, save data excepted.
std::uint32_t uninstall(std::string title_id, std::string& error);
// Stops reporting; an install the console already accepted carries on.
void cancel(std::uint32_t id);
std::vector<Snapshot> poll();
void stop();
}
