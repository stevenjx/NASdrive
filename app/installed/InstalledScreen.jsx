// 已安装页：主机上装着的游戏，以及彻底卸载。
//
// 左侧是本机列表（读 /user 目录），右侧是存储占用与说明。卸载走主机的安装服务，
// 删文件的同时把标题从它的数据库里摘掉，首页图标才会跟着消失。

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useState } from 'react';
import { useT } from '../i18n/index.js';
import { getGame } from '../state/catalog.js';
import { refreshInstalled, uninstall, useInstalled } from '../state/installed.js';
import { installQueue, useInstalls } from '../nas/queue.js';
import { formatBytes } from '../state/size.js';
import { Button2 } from '../ui/Button.jsx';
import { ButtonHints } from '../ui/ButtonHints.jsx';
import { Cover } from '../ui/Cover.jsx';
import { Icon } from '../ui/Icon.jsx';
import { HINT } from '../ui/Legend.jsx';
import { ProgressBar } from '../ui/ProgressBar.jsx';
import { colors } from '../ui/colors.js';
import { FileSystem, FocusScope, ScrollView, Text, View } from '@ps5-react/core';

const THUMB = { width: 54, height: 72, borderRadius: 4 };
const LIST_HINTS = [HINT.select, { button: "square", label: "hints.remove" }, HINT.back];
const EMPTY_HINTS = [HINT.select, HINT.back];

const nameOf = (title, game) => game?.title || title.name || title.titleId;

function Row({ title, game, autoFocus, busy, onOpen, onAsk }) {
  const t = useT();
  const removing = busy?.titleId === title.titleId && busy.state !== "failed";
  const failed = busy?.titleId === title.titleId && Boolean(busy.error);
  const detail = [
    title.path,
    title.size ? formatBytes(title.size) : game?.sizeBytes ? formatBytes(game.sizeBytes) : "",
    title.patched ? t("installed.hasPatch") : "",
    title.dlc ? t("installed.hasDlc") : "",
  ].filter(Boolean);
  return (
    <View style={{ overflow: "hidden", borderRadius: 18, borderWidth: 2, borderColor: "#2a2a2f", backgroundColor: "#17171a" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 30, paddingHorizontal: 30, paddingVertical: 24 }}>
        {game ? (
          <Cover game={game} label={false} style={THUMB} />
        ) : (
          <View style={[THUMB, { alignItems: "center", justifyContent: "center", backgroundColor: "#212125" }]}>
            <Icon name="package" size={22} color={colors.muted} />
          </View>
        )}
        <View style={{ flex: 1, gap: 9 }}>
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 27, fontWeight: 600, color: "#f2f2f3", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 42, letterSpacing: -0.68 }}>
            {nameOf(title, game)}
          </Text>
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: failed || removing ? "#f2f2f3" : "#a3a3ab", numberOfLines: 2, ellipsizeMode: "tail", lineHeight: 30 }}>
            {failed ? busy.error : removing ? t("installed.removing") : detail.join(" \xB7 ")}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 12 }}>
          {game ? (
            <Button2
              variant="secondary"
              icon="chevronRight"
              label={t("downloads.action.gamePage")}
              style={{ width: 210 }}
              autoFocus={autoFocus}
              focusKey={`installed:${title.titleId}`}
              onPress={onOpen}
            />
          ) : null}
          <Button2
            variant="secondary"
            icon="trash"
            label={t("installed.remove")}
            style={{ width: 200 }}
            autoFocus={autoFocus && !game}
            focusKey={`installed-remove:${title.titleId}`}
            onPress={onAsk}
          />
        </View>
      </View>
    </View>
  );
}

function Confirm({ title, game, busy, blocked, onCancel, onConfirm }) {
  const t = useT();
  const removing = busy?.titleId === title.titleId && busy.state !== "failed";
  const where = [
    title.path,
    title.size ? formatBytes(title.size) : game?.sizeBytes ? formatBytes(game.sizeBytes) : "",
  ].filter(Boolean).join(" \xB7 ");
  return (
    <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: "#000000d9" }}>
      <FocusScope trap autoFocus onBack={() => { onCancel(); return true; }}>
        <View style={{ width: 900, borderRadius: 24, backgroundColor: "#17171a", borderWidth: 2, borderColor: "#2a2a2f", padding: 48, gap: 24 }}>
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 34, fontWeight: 600, color: "#f2f2f3", lineHeight: 46, letterSpacing: -0.8 }}>
            {t("installed.confirm.title", { title: nameOf(title, game) })}
          </Text>
          {where ? (
            <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }}>
              {where}
            </Text>
          ) : null}
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 23, color: busy?.error ? "#f2f2f3" : "#a3a3ab", lineHeight: 34 }}>
            {busy?.error ? busy.error : blocked ? t("installed.error.installing") : t("installed.confirm.detail")}
          </Text>
          <View style={{ flexDirection: "row", gap: 12, paddingTop: 12 }}>
            {blocked ? null : (
              <Button2
                variant="primary"
                icon={removing ? "restart" : "trash"}
                label={removing ? t("installed.removing") : t("installed.confirm.action")}
                style={{ width: 380 }}
                autoFocus
                focusKey="installed:confirm"
                onPress={removing ? undefined : onConfirm}
              />
            )}
            <Button2
              variant="secondary"
              label={t("nas.close")}
              style={{ width: blocked ? 380 : 240 }}
              autoFocus={blocked}
              focusKey="installed:cancel"
              onPress={onCancel}
            />
          </View>
        </View>
      </FocusScope>
    </View>
  );
}

function Panel({ titles }) {
  const t = useT();
  let usage = null;
  try {
    usage = FileSystem.diskUsage("/user");
  } catch {
  }
  const bytes = titles.reduce((sum, title) => sum + (getGame(title.titleId)?.sizeBytes || 0), 0);
  return (
    <ScrollView style={{ width: 420 }}>
      <View style={{ gap: 30, paddingBottom: 36 }}>
        <View style={{ gap: 18, borderBottomWidth: 2, borderColor: "#2a2a2f", paddingBottom: 30 }}>
          <Text style={{ paddingHorizontal: 12, fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#8a8a94", letterSpacing: 1 }}>
            {t("installed.panel.storage")}
          </Text>
          <View style={{ gap: 12, borderRadius: 12, padding: 12 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f2f3", lineHeight: 30 }}>{t("installed.panel.device")}</Text>
              <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: "#a3a3ab", lineHeight: 30 }}>
                {usage ? t("download.free", { size: formatBytes(usage.free) }) : t("downloads.panel.unavailable")}
              </Text>
            </View>
            <ProgressBar fraction={usage?.total ? 1 - usage.free / usage.total : 0} width={256} active={false} />
            {usage ? (
              <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", lineHeight: 30 }}>
                {t("downloads.panel.used", { used: formatBytes(usage.total - usage.free), total: formatBytes(usage.total) })}
              </Text>
            ) : null}
            {bytes > 0 ? (
              <Text style={{ fontFamily: "Inter-Regular", fontSize: 21, color: "#8a8a94", lineHeight: 30 }}>
                {t("installed.panel.fromLibrary", { size: formatBytes(bytes) })}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={{ gap: 12, paddingHorizontal: 12 }}>
          <Text style={{ fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#8a8a94", letterSpacing: 1 }}>{t("installed.panel.how")}</Text>
          <Text style={{ width: 360, fontFamily: "Inter-Regular", fontSize: 21, color: "#a3a3ab", lineHeight: 30 }}>{t("installed.panel.note")}</Text>
        </View>
      </View>
    </ScrollView>
  );
}

export function InstalledScreen({ onBack, onOpenGame }) {
  const t = useT();
  const { titles } = useInstalled();
  // 订阅队列：有安装任务在跑时，主机那边不接受卸载请求。
  useInstalls();
  const installing = installQueue.busy();
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState(null);

  const remove = async (title) => {
    setBusy({ titleId: title.titleId, state: "removing", error: "" });
    try {
      await uninstall(title.titleId, (snapshot) => {
        if (snapshot?.state === "removing") setBusy({ titleId: title.titleId, state: "removing", error: "" });
      });
      setBusy(null);
      setAsking(null);
    } catch (error) {
      const raw = error?.message || String(error);
      // 主机的安装服务在忙别的时会拒绝卸载，抛的是英文系统消息，换成能读的一句。
      setBusy({
        titleId: title.titleId,
        state: "failed",
        error: /already installing/i.test(raw) ? t("installed.error.installing") : raw,
      });
    }
  };

  return (
    <FocusScope trap autoFocus onBack={() => { onBack(); return true; }}>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 48, paddingHorizontal: 48, paddingTop: 48, paddingBottom: 36 }}>
          <Text style={{ width: 1356, fontFamily: "Inter-Regular", fontSize: 30, fontWeight: 600, color: "#f2f2f3", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 42, letterSpacing: -0.75 }}>
            {t("installed.title")}
            <Text style={{ fontWeight: 400, color: "#8a8a94" }}>{titles.length ? `  ${t("catalog.gameCount", { count: titles.length })}` : ""}</Text>
          </Text>
          <Button2 variant="secondary" icon="restart" label={t("installed.refresh")} focusKey="installed:refresh" onPress={() => refreshInstalled()} />
        </View>
        <View style={{ flex: 1, flexDirection: "row", gap: 48, paddingHorizontal: 48 }}>
          {titles.length > 0 ? (
            <ScrollView style={{ flex: 1 }}>
              <View style={{ gap: 18, paddingBottom: 60 }}>
                {titles.map((title, index) => (
                  <Row
                    key={title.titleId}
                    title={title}
                    game={getGame(title.titleId)}
                    autoFocus={index === 0}
                    busy={busy}
                    onOpen={() => onOpenGame(title.titleId, `installed:${title.titleId}`)}
                    onAsk={() => setAsking(title)}
                  />
                ))}
              </View>
            </ScrollView>
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 144 }}>
              <Icon name="circleCheck" size={32} color={colors.subtle} />
              <Text style={{ marginTop: 24, fontFamily: "Inter-Regular", fontSize: 27, fontWeight: 600, color: "#f2f2f3", lineHeight: 42 }}>{t("installed.empty")}</Text>
              <Text style={{ marginTop: 6, width: 720, textAlign: "center", fontFamily: "Inter-Regular", fontSize: 24, color: "#a3a3ab", numberOfLines: 3, ellipsizeMode: "tail", lineHeight: 36 }}>
                {t("installed.emptyDetail")}
              </Text>
              <View style={{ marginTop: 36 }}>
                <Button2 variant="outline" label={t("downloads.browseGames")} focusKey="installed:browse" autoFocus onPress={onBack} />
              </View>
            </View>
          )}
          <Panel titles={titles} />
        </View>
        <ButtonHints hints={titles.length > 0 ? LIST_HINTS : EMPTY_HINTS} />
      </View>
      {asking ? (
        <Confirm
          title={asking}
          game={getGame(asking.titleId)}
          busy={busy}
          blocked={installing}
          onCancel={() => {
            setAsking(null);
            setBusy(null);
          }}
          onConfirm={() => void remove(asking)}
        />
      ) : null}
    </FocusScope>
  );
}
