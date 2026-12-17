// Looks up a Roblox asset (name, type, creator, thumbnail) for asset ID cards.
import { net } from "electron";

export interface RobloxAsset {
  id: string;
  name: string;
  type: string;
  creator: string;
  description: string;
  thumb: string;
}

const TYPES: Record<number, string> = {
  1: "Image", 2: "T-Shirt", 3: "Audio", 4: "Mesh", 5: "Lua", 8: "Hat", 9: "Place", 10: "Model", 11: "Shirt", 12: "Pants", 13: "Decal",
  17: "Head", 18: "Face", 19: "Gear", 21: "Badge", 24: "Animation", 34: "Game Pass", 38: "Plugin", 40: "MeshPart", 41: "Hair",
  42: "Face accessory", 43: "Neck accessory", 44: "Shoulder accessory", 45: "Front accessory", 46: "Back accessory", 47: "Waist accessory",
  48: "Climb animation", 49: "Death animation", 50: "Fall animation", 51: "Idle animation", 52: "Jump animation", 53: "Run animation",
  54: "Swim animation", 55: "Walk animation", 56: "Pose animation", 61: "Emote", 62: "Video", 63: "Texture pack", 73: "Font",
  76: "Eyebrow", 77: "Eyelash", 78: "Mood animation", 79: "Dynamic head",
};

/** Accepts 123456, rbxassetid://123456, or a Creator Store / library / catalog link. */
export function parseAssetId(text: string): string | null {
  const t = text.trim();
  const m =
    t.match(/^(?:rbxassetid:\/\/|rbxasset:\/\/)?(\d{4,})$/i) ||
    t.match(/roblox\.com\/(?:[a-z]{2}\/)?(?:store\/asset|library|catalog|marketplace\/asset|game-pass|badges)\/(\d{4,})/i) ||
    t.match(/[?&]id=(\d{4,})/i);
  return m ? m[1] : null;
}

const get = async (url: string) => {
  const r = await net.fetch(url, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(String(r.status));
  return r.json() as Promise<Record<string, unknown>>;
};

export async function lookupAsset(raw: string): Promise<RobloxAsset> {
  const id = parseAssetId(raw);
  if (!id) throw new Error("That isn't a Roblox asset ID or link.");
  const out: RobloxAsset = { id, name: "", type: "", creator: "", description: "", thumb: "" };
  await Promise.all([
    get(`https://economy.roblox.com/v2/assets/${id}/details`)
      .then((d) => {
        out.name = String(d.Name ?? "");
        out.type = TYPES[Number(d.AssetTypeId)] ?? `Type ${d.AssetTypeId}`;
        out.creator = String((d.Creator as { Name?: string } | undefined)?.Name ?? "");
        out.description = String(d.Description ?? "").slice(0, 300);
      })
      .catch(() => {}),
    get(`https://thumbnails.roblox.com/v1/assets?assetIds=${id}&returnPolicy=PlaceHolder&size=420x420&format=Png&isCircular=false`)
      .then((d) => {
        const first = (d.data as { imageUrl?: string; state?: string }[] | undefined)?.[0];
        if (first?.imageUrl && first.state === "Completed") out.thumb = first.imageUrl;
      })
      .catch(() => {}),
  ]);
  return out;
}
