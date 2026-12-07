import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const originalProvider = process.env.CHOICE_PLACE_PROVIDER;
const originalKey = process.env.AMAP_WEB_SERVICE_KEY;

describe("location provider", () => {
  beforeEach(() => { vi.restoreAllMocks(); delete process.env.AMAP_WEB_SERVICE_KEY; process.env.CHOICE_PLACE_PROVIDER = "mock"; });
  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalProvider === undefined) delete process.env.CHOICE_PLACE_PROVIDER; else process.env.CHOICE_PLACE_PROVIDER = originalProvider;
    if (originalKey === undefined) delete process.env.AMAP_WEB_SERVICE_KEY; else process.env.AMAP_WEB_SERVICE_KEY = originalKey;
  });

  it("keeps mock positioning honest and reports browser accuracy", async () => {
    const { resolveLocation } = await import("@/src/server/place-provider");
    const result = await resolveLocation({ city: "上海", origin: { lng: 121.4737, lat: 31.2304 }, accuracyM: 23.6 });
    expect(result).toMatchObject({ provider: "mock", coordinateSystem: "wgs84", accuracyM: 24, label: "本次定位点", degraded: false });
    expect(result.degradationReason).toContain("Mock 演示模式");
  });

  it("converts WGS84 to GCJ-02 and reverse geocodes without exposing the key", async () => {
    process.env.CHOICE_PLACE_PROVIDER = "amap";
    process.env.AMAP_WEB_SERVICE_KEY = "server-only-test-key";
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: "1", info: "OK", infocode: "10000", locations: "121.478223,31.228221" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: "1", info: "OK", infocode: "10000", regeocode: { formatted_address: "上海市黄浦区人民广场附近", addressComponent: { city: "上海市", district: "黄浦区", adcode: "310101" } } }) });
    vi.stubGlobal("fetch", fetchMock);
    const { resolveLocation } = await import("@/src/server/place-provider");
    const result = await resolveLocation({ city: "上海", origin: { lng: 121.4737, lat: 31.2304 }, accuracyM: 18 });
    expect(result).toMatchObject({ provider: "amap", coordinateSystem: "gcj02", point: { lng: 121.478223, lat: 31.228221 }, label: "上海市黄浦区人民广场附近", district: "黄浦区", adcode: "310101", accuracyM: 18, degraded: false });
    expect(JSON.stringify(result)).not.toContain("server-only-test-key");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("coordsys=gps");
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/v3/geocode/regeo");
  });

  it("maps AMap key platform errors to an actionable message", async () => {
    process.env.CHOICE_PLACE_PROVIDER = "amap";
    process.env.AMAP_WEB_SERVICE_KEY = "wrong-platform-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "0", info: "USERKEY_PLAT_NOMATCH", infocode: "10009" }) }));
    const { providerErrorMessage, resolveLocation } = await import("@/src/server/place-provider");
    await expect(resolveLocation({ city: "上海", origin: { lng: 121.47, lat: 31.23 } })).rejects.toSatisfy((error: unknown) => providerErrorMessage(error).includes("Key 平台类型不是 Web 服务（10009）"));
  });

  it("does not turn missing AMap numeric fields into fabricated zeroes", async () => {
    process.env.CHOICE_PLACE_PROVIDER = "amap";
    process.env.AMAP_WEB_SERVICE_KEY = "server-only-test-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "1", info: "OK", infocode: "10000", pois: [{ id: "poi-empty-distance", name: "测试地点", address: [], distance: [], location: "121.47,31.23", biz_ext: {} }] }) }));
    const { searchPlaces } = await import("@/src/server/place-provider");
    const result = await searchPlaces({ city: "上海", query: "空距离字段测试", category: "cafe", limit: 1 });
    expect(result.places[0]?.distanceM).toBeNull();
    expect(result.places[0]?.rating).toBeNull();
  });
});
