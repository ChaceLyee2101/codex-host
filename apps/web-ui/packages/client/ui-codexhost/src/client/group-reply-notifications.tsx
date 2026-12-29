import { useCallback, useEffect, useRef, useState } from "react";
import type { TranslateNS } from "@deepseek-ai/dsh-client-ui-slots";
import {
  SelectField,
  SettingsRow,
  Switch,
  settingsControlStyles,
} from "@deepseek-ai/dsh-client-ui-primitives";
import { ApiError, groupReplyApi, type GroupReplyPreference } from "./api.ts";
import css from "./groups/GroupSettingsPopover.module.css";

function useGroupReplyPreference(roomId?: string) {
  const [value, setValue] = useState<GroupReplyPreference>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);

  const read = useCallback(() => {
    const request = ++revision.current;
    void groupReplyApi.get(roomId).then(
      (next) => {
        if (request !== revision.current) return;
        setValue(next);
        setFailed(false);
      },
      (error: unknown) => {
        if (request !== revision.current) return;
        // An older gateway or a project-only link cannot manage gateway settings.
        if (
          error instanceof ApiError &&
          (error.code === "gateway/not-found" || error.code === "project-share/forbidden")
        ) {
          setValue(undefined);
          setFailed(false);
          return;
        }
        setFailed(true);
      },
    );
  }, [roomId]);

  useEffect(() => {
    read();
    const stop = groupReplyApi.subscribe(read);
    window.addEventListener("focus", read);
    return () => {
      revision.current++;
      stop();
      window.removeEventListener("focus", read);
    };
  }, [read]);

  const save = async (muted: boolean | null) => {
    const request = ++revision.current;
    setSaving(true);
    setFailed(false);
    try {
      const next = await groupReplyApi.set(roomId, muted);
      if (request === revision.current) setValue(next);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  return { value, failed, saving, read, save };
}

export function GroupReplyDefaultRow({ t }: { t: TranslateNS<"codexhostImport"> }) {
  const { value, failed, saving, read, save } = useGroupReplyPreference();
  if (!value && !failed) return null;
  const label = t("notifications.muteGroupReplies");
  return (
    <SettingsRow
      title={label}
      description={
        failed
          ? t("notifications.replySettingFailed")
          : t("notifications.muteGroupRepliesDescription")
      }
      descriptionTone={failed ? "error" : "default"}
      descriptionRole={failed ? "alert" : undefined}
      control={
        value ? (
          <Switch
            label={label}
            checked={value.muted}
            disabled={saving}
            onChange={(next) => void save(next)}
          />
        ) : (
          <button type="button" className={settingsControlStyles.button} onClick={read}>
            {t("notifications.replySettingRetry")}
          </button>
        )
      }
    />
  );
}

export function GroupReplyRoomField({
  roomId,
  t,
}: {
  roomId: string;
  t: TranslateNS<"codexhostGroups">;
}) {
  const { value, failed, saving, read, save } = useGroupReplyPreference(roomId);
  if (!value && !failed) return null;
  const label = t("settings.replyNotifications");
  return (
    <div className={css.field}>
      <span className={css.label}>{label}</span>
      {value ? (
        <SelectField
          ariaLabel={label}
          disabled={saving}
          value={value.override === undefined ? "inherit" : value.override ? "mute" : "notify"}
          options={[
            {
              value: "inherit",
              label: t(
                value.muted
                  ? "settings.replyNotifications.defaultMuted"
                  : "settings.replyNotifications.defaultOn",
              ),
            },
            { value: "notify", label: t("settings.replyNotifications.on") },
            { value: "mute", label: t("settings.replyNotifications.mute") },
          ]}
          onChange={(choice) => void save(choice === "inherit" ? null : choice === "mute")}
        />
      ) : (
        <button type="button" className={settingsControlStyles.button} onClick={read}>
          {t("settings.replyNotifications.retry")}
        </button>
      )}
      {failed ? (
        <div className={css.errorText} role="alert">
          {t("settings.replyNotifications.failed")}
        </div>
      ) : (
        <div className={css.hint}>{t("settings.replyNotifications.hint")}</div>
      )}
    </div>
  );
}
