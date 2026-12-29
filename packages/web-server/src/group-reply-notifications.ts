import { groupRoomIdSchema } from "@codexhost/shared-contracts";
import { z } from "zod";
import type { DataDir } from "./store.ts";
import { RpcError, type EventHub, type RpcRegistry } from "./transport.ts";

const FILE = "group-reply-notifications.json";
const settingsSchema = z.object({
  muted: z.boolean(),
  overrides: z.record(groupRoomIdSchema, z.boolean()),
});
const readSchema = z.strictObject({ roomId: groupRoomIdSchema.optional() });
const writeSchema = z.union([
  z.strictObject({ muted: z.boolean() }),
  z.strictObject({ roomId: groupRoomIdSchema, muted: z.boolean().nullable() }),
]);

/** One policy for all delivery channels on this gateway, keyed by projected room IDs. */
export class GroupReplyNotifications {
  private settings: z.infer<typeof settingsSchema>;

  constructor(
    private readonly data: DataDir,
    private readonly events: Pick<EventHub, "emit">,
  ) {
    const parsed = settingsSchema.safeParse(data.readJson<unknown>(FILE, undefined));
    this.settings = parsed.success ? parsed.data : { muted: false, overrides: {} };
  }

  muted(roomId: string): boolean {
    return this.settings.overrides[roomId] ?? this.settings.muted;
  }

  private read(roomId?: string) {
    const override = roomId === undefined ? undefined : this.settings.overrides[roomId];
    return { muted: this.settings.muted, ...(override !== undefined ? { override } : {}) };
  }

  private save(roomId: string | undefined, muted: boolean | null): void {
    const next = { ...this.settings, overrides: { ...this.settings.overrides } };
    if (roomId === undefined) next.muted = muted === true;
    else if (muted === null) delete next.overrides[roomId];
    else next.overrides[roomId] = muted;
    this.data.writeJson(FILE, next, { mode: 0o600 });
    this.settings = next;
    this.events.emit("codexhost/group-reply-settings-changed");
  }

  forgetRoom(roomId: string): void {
    if (!Object.hasOwn(this.settings.overrides, roomId)) return;
    try {
      this.save(roomId, null);
    } catch (error) {
      // The room has already been deleted. Its deletion must still be acknowledged.
      console.warn("[notifications] could not remove the deleted room preference", error);
    }
  }

  register(rpc: RpcRegistry): void {
    rpc.register("codexhost/groupReplyNotifications/get", (args) => {
      const input = readSchema.safeParse(args);
      if (!input.success) throw new RpcError("notifications/invalid", "Invalid room ID");
      return this.read(input.data.roomId);
    });
    rpc.register("codexhost/groupReplyNotifications/set", (args) => {
      const input = writeSchema.safeParse(args);
      if (!input.success)
        throw new RpcError("notifications/invalid", "Invalid group reply setting");
      const roomId = "roomId" in input.data ? input.data.roomId : undefined;
      this.save(roomId, input.data.muted);
      return this.read(roomId);
    });
  }
}
