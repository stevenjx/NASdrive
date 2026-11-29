// 服务器页：查找 / 切换 NAS，查看库统计，刷新清单。
//
// 未连上时它是全屏的"连接"页（gate），连上后是顶栏 NAS 入口打开的设置页，
// 两者共用同一套组件，避免出现两份不同的扫描逻辑。

import { useCallback, useEffect, useState } from "react";
import { FocusScope, ScrollView, Text, View } from "@ps5-react/core";
import { useT } from "../i18n/index.js";
import { useLibrary } from "./library.js";
import { cachedAddress } from "./discovery.js";
import { formatBytes } from "../state/size.js";
import { Keyboard } from "../search/Keyboard.jsx";
import { Button2 as Button } from "../ui/Button.jsx";
import { Icon } from "../ui/Icon.jsx";
import { HINT, useHints } from "../ui/Legend.jsx";
import { colors } from "../ui/colors.js";

const HINTS = [HINT.select, HINT.back, { button: "triangle", label: "nas.hints.rescan" }];

function Row({ label, value, mono }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 24, borderTopWidth: 2, borderColor: "#2a2a2f", paddingVertical: 18 }}>
      <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: colors.subtle, lineHeight: 30 }}>{label}</Text>
      <Text
        style={{
          maxWidth: 720,
          fontFamily: mono ? "JetBrainsMono-Regular" : "Inter-Regular",
          fontSize: 21,
          color: colors.fg,
          textAlign: "end",
          numberOfLines: 1,
          ellipsizeMode: "tail",
          lineHeight: 30,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

function Card({ children, style }) {
  return (
    <View style={[{ borderRadius: 18, borderWidth: 2, borderColor: "#2a2a2f", backgroundColor: "#17171a", paddingHorizontal: 30, paddingVertical: 18 }, style]}>
      {children}
    </View>
  );
}

function errorText(t, code, fallback) {
  switch (code) {
    case "broadcast":
      return t("nas.error.broadcast");
    case "timeout":
      return t("nas.error.timeout");
    case "not-manager":
      return t("nas.error.notManager");
    case "old-server":
      return t("nas.error.oldServer");
    case "http":
      return t("nas.error.http");
    default:
      return fallback || t("nas.error.generic");
  }
}

function AddressSheet({ initial = "", onClose, onSubmit }) {
  const t = useT();
  const [address, setAddress] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = useCallback(async () => {
    if (busy) return;
    if (!address.trim()) return;
    setBusy(true);
    setError("");
    try {
      await onSubmit(address);
      onClose();
    } catch (failure) {
      setError(errorText(t, failure?.code || "", failure?.message));
    } finally {
      setBusy(false);
    }
  }, [address, busy, onSubmit, onClose, t]);

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        zIndex: 30,
        backgroundColor: "#000000e6",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <FocusScope trap autoFocus onBack={() => { onClose(); return true; }}>
        <View style={{ width: 1160, borderRadius: 24, backgroundColor: colors.surface, padding: 40, gap: 24 }}>
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 30, fontWeight: 600, color: colors.fg, lineHeight: 42, letterSpacing: -0.75 }}>
            {t("nas.connect.address")}
          </Text>
          {/* 自动发现失败的人只有这一条路，所以把「去哪抄地址」写在最显眼的位置。 */}
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: colors.muted, lineHeight: 30 }}>
            {t("nas.connect.whereToFind")}
          </Text>
          <View
            style={{
              height: 84,
              flexDirection: "row",
              alignItems: "center",
              borderRadius: 14999,
              borderWidth: 2,
              borderColor: "#ffffff33",
              backgroundColor: "#ffffff0d",
              paddingHorizontal: 30,
            }}
          >
            <Icon name="hardDrive" size={20} color={colors.subtle} />
            <Text style={{ marginLeft: 18, fontFamily: "JetBrainsMono-Regular", fontSize: 27, color: colors.fg, lineHeight: 36 }}>
              {address || t("nas.connect.addressHint")}
            </Text>
          </View>
          {error ? (
            <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: colors.warn, lineHeight: 30 }}>{error}</Text>
          ) : null}
          <Keyboard onChange={setAddress} onSubmit={submit} url focusKey="nas:address" />
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Button variant="primary" size="lg" label={t("nas.connect.confirm")} icon="check" onPress={submit} focusKey="nas:connect" />
            <Button variant="secondary" size="lg" label={t("nas.close")} onPress={onClose} focusKey="nas:cancel" />
          </View>
        </View>
      </FocusScope>
    </View>
  );
}

export function ServerScreen({ onBack, gate = false }) {
  const t = useT();
  const library = useLibrary();
  // null = 没打开；字符串 = 打开并把上次连过的地址填进输入框（键盘有「清除」键，一按就空）。
  const [manual, setManual] = useState(null);
  useHints(HINTS);

  const connected = Boolean(library.server);
  const scanning = library.status === "connecting";
  const detail = connected
    ? t("nas.subtitle", { count: library.games, server: library.server.name || library.server.host })
    : scanning
      ? t("nas.subtitle.searching")
      : t("nas.connect.detail");

  return (
    <FocusScope
      trap
      autoFocus
      onBack={() => {
        if (!gate) onBack();
        return true;
      }}
      onAction={(action) => {
        if (action !== "triangle") return false;
        void library.scan();
        return true;
      }}
    >
      <View style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1, paddingHorizontal: 48, paddingTop: 36 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 14,
                backgroundColor: colors.surface,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="hardDrive" size={22} color={colors.fg} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontFamily: "Inter-Regular", fontSize: 30, fontWeight: 600, color: colors.fg, lineHeight: 42, letterSpacing: -0.75 }}>
                {t("nas.title")}
              </Text>
              <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: colors.subtle, lineHeight: 30 }}>{detail}</Text>
            </View>
            <Button variant="secondary" size="md" label={t("nas.rescan")} icon="restart" onPress={() => void library.scan()} focusKey="nas:rescan" />
            <Button variant="secondary" size="md" label={t("nas.connect.manual")} icon="search" onPress={() => setManual(cachedAddress())} focusKey="nas:manual" />
          </View>

          {connected ? (
            <Card style={{ marginTop: 36 }}>
              <Row label={t("nas.server.name")} value={library.server.name || library.server.host} />
              <Row label={t("nas.server.address")} value={`${library.server.host}:${library.server.port}`} mono />
              <Row label={t("nas.server.protocol")} value={`v${library.server.api || 1}`} />
              <Row label={t("nas.server.games")} value={String(library.games)} />
              <Row label={t("nas.server.size")} value={library.totalBytes ? formatBytes(library.totalBytes) : "\u2014"} />
              <Row label={t("nas.server.via")} value={t(`nas.via.${library.via || "broadcast"}`)} />
              <View style={{ flexDirection: "row", gap: 12, paddingTop: 24 }}>
                <Button variant="primary" size="md" label={t("nas.server.refresh")} icon="restart" onPress={() => void library.refresh()} focusKey="nas:refresh" />
                <Button variant="secondary" size="md" label={t("nas.server.forget")} icon="x" onPress={library.forget} focusKey="nas:forget" />
              </View>
            </Card>
          ) : (
            <Card style={{ marginTop: 36, alignItems: "center", paddingVertical: 60, gap: 12 }}>
              <Icon name="hardDrive" size={32} color={colors.subtle} />
              <Text style={{ fontFamily: "Inter-Regular", fontSize: 27, fontWeight: 600, color: colors.fg, lineHeight: 42 }}>
                {scanning ? t("nas.connect.scanning") : t("nas.empty.title")}
              </Text>
              <Text style={{ width: 820, textAlign: "center", fontFamily: "Inter-Regular", fontSize: 23, color: colors.muted, lineHeight: 34 }}>
                {scanning
                  ? t("nas.connect.scanningDetail")
                  : library.status === "error"
                    ? errorText(t, library.errorCode, library.error)
                    : t("nas.empty.detail")}
              </Text>
              {/* 后台还在自己重试，就别让人以为卡住了。 */}
              {!scanning && library.retries > 0 ? (
                <Text style={{ width: 820, textAlign: "center", fontFamily: "Inter-Regular", fontSize: 21, color: colors.subtle, lineHeight: 30 }}>
                  {t("nas.retry.auto", { count: library.retries })}
                </Text>
              ) : null}
            </Card>
          )}

          {library.servers.length > 1 ? (
            <View style={{ marginTop: 36, gap: 12 }}>
              <Text style={{ paddingHorizontal: 6, fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: colors.subtle, letterSpacing: 1 }}>
                {t("nas.server.found")}
              </Text>
              {library.servers.map((server) => (
                <View
                  key={`${server.host}:${server.port}`}
                  focusKey={`nas:server:${server.host}:${server.port}`}
                  onPress={() => void library.selectServer(server)}
                  style={(state) => [
                    { height: 84, flexDirection: "row", alignItems: "center", gap: 18, borderRadius: 12, paddingHorizontal: 18 },
                    state.focused ? { backgroundColor: "#212125" } : { backgroundColor: "#17171a" },
                  ]}
                >
                  <Icon name="hardDrive" size={18} color={colors.subtle} />
                  <Text style={{ flex: 1, fontFamily: "Inter-Regular", fontSize: 23, color: colors.fg }}>
                    {server.name || server.host}
                  </Text>
                  <Text style={{ fontFamily: "JetBrainsMono-Regular", fontSize: 21, color: colors.muted }}>
                    {`${server.host}:${server.port}`}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>

        {manual !== null ? (
          <AddressSheet
            initial={manual}
            onClose={() => setManual(null)}
            onSubmit={async (text) => {
              await library.addManual(text);
            }}
          />
        ) : null}
      </View>
    </FocusScope>
  );
}
