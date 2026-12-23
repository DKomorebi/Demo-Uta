import test from "node:test";
import assert from "node:assert/strict";
import {
  detectNeteaseRestriction,
  detectQqRestriction,
  refineQqRestrictionForUser,
} from "../src/lib/playback-restriction.ts";
import { checkNeteaseSession, resolveAudioUrl } from "../src/lib/netease.ts";
import { resolveQqAudioUrl } from "../src/lib/qqmusic.ts";

test("网易云 fee === 1 在未绑定与非 VIP 场景下均判为 vip_required 并区分提示", () => {
  const unbound = detectNeteaseRestriction({
    fee: 1,
    status: "preview",
    loggedIn: true,
    hasAccount: false,
  });
  assert.equal(unbound.restriction.reason, "vip_required");
  assert.equal(unbound.restriction.isVipRestricted, true);
  assert.equal(unbound.restriction.platform, "netease");
  assert.equal(unbound.restriction.status, "preview");
  assert.equal(unbound.restriction.accountVip, null);
  assert.match(unbound.message, /VIP.*绑定网易云会员账号/);

  const nonVip = detectNeteaseRestriction({
    fee: 1,
    status: "unavailable",
    loggedIn: true,
    hasAccount: true,
    session: { uid: "1001", nickname: "测试用户", vipType: 0 },
    expectedUid: "1001",
  });
  assert.equal(nonVip.restriction.reason, "vip_required");
  assert.equal(nonVip.restriction.isVipRestricted, true);
  assert.equal(nonVip.restriction.accountVip, false);
  assert.match(nonVip.message, /未返回当前绑定账号的会员权益/);

  const vipStillLimited = detectNeteaseRestriction({
    fee: 1,
    status: "preview",
    loggedIn: true,
    hasAccount: true,
    session: { uid: "1001", nickname: "会员用户", vipType: 11 },
    expectedUid: "1001",
  });
  assert.equal(vipStillLimited.restriction.reason, "vip_required");
  assert.equal(vipStillLimited.restriction.isVipRestricted, true);
  assert.equal(vipStillLimited.restriction.accountVip, true);
  assert.match(vipStillLimited.message, /已是会员.*仍对该曲目/);
});

test("网易云 fee === 4 判为付费数字专辑（非普通会员限制）", () => {
  const preview = detectNeteaseRestriction({ fee: 4, status: "preview", hasAccount: false });
  assert.equal(preview.restriction.reason, "paid_album");
  assert.equal(preview.restriction.isVipRestricted, false);
  assert.match(preview.message, /付费数字专辑/);

  const unavailable = detectNeteaseRestriction({ fee: -1, detailFee: 4, status: "unavailable", hasAccount: true });
  assert.equal(unavailable.restriction.reason, "paid_album");
  assert.equal(unavailable.restriction.fee, 4);
  assert.equal(unavailable.restriction.isVipRestricted, false);
});

test("网易云 fee === 0 无 URL 判为无版权，会话过期与账号不匹配优先判为 session_expired", () => {
  const noCopy = detectNeteaseRestriction({ fee: 0, status: "unavailable", hasAccount: false });
  assert.equal(noCopy.restriction.reason, "no_copyright");
  assert.equal(noCopy.restriction.isVipRestricted, false);
  assert.match(noCopy.message, /无版权|未提供音源/);

  const expired = detectNeteaseRestriction({
    fee: 1,
    status: "preview",
    hasAccount: true,
    session: "expired",
  });
  assert.equal(expired.restriction.reason, "session_expired");
  assert.equal(expired.restriction.isVipRestricted, false);
  assert.match(expired.message, /重新扫码绑定/);

  const mismatch = detectNeteaseRestriction({
    fee: 1,
    status: "preview",
    hasAccount: true,
    session: { uid: "2002", nickname: "他人", vipType: 11 },
    expectedUid: "1001",
  });
  assert.equal(mismatch.restriction.reason, "session_expired");
  assert.equal(mismatch.restriction.isVipRestricted, false);
  assert.match(mismatch.message, /不匹配.*重新扫码绑定/);
});

test("QQ 音乐纯函数受限检测覆盖会员、付费专辑、无版权与缺失详情兜底", () => {
  const vipUnbound = detectQqRestriction({
    pay: { pay_play: 1, pay_month: 1, pay_album: 0 },
    hasSession: false,
    loggedIn: true,
  });
  assert.equal(vipUnbound.restriction.reason, "vip_required");
  assert.equal(vipUnbound.restriction.isVipRestricted, true);
  assert.match(vipUnbound.message, /QQ 音乐 VIP/);

  const vipBound = detectQqRestriction({
    pay: { pay_play: 1, pay_month: 0, pay_album: 0 },
    hasSession: true,
  });
  assert.equal(vipBound.restriction.reason, "vip_required");
  assert.equal(vipBound.restriction.isVipRestricted, true);
  assert.match(vipBound.message, /播放授权/);

  const paidAlbum = detectQqRestriction({
    pay: { pay_play: 1, pay_month: 0, pay_album: 1 },
    hasSession: true,
  });
  assert.equal(paidAlbum.restriction.reason, "paid_album");
  assert.equal(paidAlbum.restriction.isVipRestricted, false);
  assert.match(paidAlbum.message, /付费数字专辑/);

  const noCopyFree = detectQqRestriction({
    pay: { pay_play: 0, pay_month: 0, pay_album: 0 },
    hasSession: true,
  });
  assert.equal(noCopyFree.restriction.reason, "no_copyright");
  assert.equal(noCopyFree.restriction.isVipRestricted, false);

  const noCopySwitch = detectQqRestriction({
    action: { switch: 0 },
    hasSession: false,
  });
  assert.equal(noCopySwitch.restriction.reason, "no_copyright");
  assert.equal(noCopySwitch.restriction.isVipRestricted, false);

  const fallbackUnbound = detectQqRestriction({ hasSession: false, loggedIn: true });
  assert.equal(fallbackUnbound.restriction.reason, "auth_required");

  const refined = refineQqRestrictionForUser(vipUnbound.restriction, vipUnbound.message, false, false);
  assert.match(refined.message, /登录并扫码绑定/);
});

test("checkNeteaseSession 解析 vipType 并兼容 expired 与 unknown", async t => {
  assert.equal(await checkNeteaseSession("os=pc"), "expired");

  t.mock.method(global, "fetch", async () =>
    Response.json({ code: 200, profile: { userId: 42, nickname: "黑胶用户", vipType: 11 } })
  );
  const vipSession = await checkNeteaseSession("MUSIC_U=token");
  assert.deepEqual(vipSession, { uid: "42", nickname: "黑胶用户", vipType: 11 });

  t.mock.method(global, "fetch", async () =>
    Response.json({ code: 200, account: { id: 43, vipType: 0 } })
  );
  const freeSession = await checkNeteaseSession("MUSIC_U=token");
  assert.deepEqual(freeSession, { uid: "43", nickname: "网易云用户_43", vipType: 0 });

  t.mock.method(global, "fetch", async () => Response.json({ code: 301 }));
  assert.equal(await checkNeteaseSession("MUSIC_U=token"), "expired");

  t.mock.method(global, "fetch", async () => new Response(null, { status: 500 }));
  assert.equal(await checkNeteaseSession("MUSIC_U=token"), "unknown");
});

test("resolveAudioUrl 正常完整曲目不附带 restriction，试听/不可播输出结构化受限状态", async t => {
  t.mock.method(global, "fetch", async () =>
    Response.json({ data: [{ url: "https://m7.music.126.net/full.mp3", fee: 0, code: 200, time: 210000 }] })
  );
  const full = await resolveAudioUrl("100", "", "", undefined, "auto", undefined, 210000);
  assert.equal(full.playable, true);
  assert.equal(full.previewSeconds, undefined);
  assert.equal(full.restriction, undefined);

  t.mock.method(global, "fetch", async () =>
    Response.json({
      data: [{
        url: "https://m7.music.126.net/trial.mp3",
        fee: 1,
        code: 200,
        time: 30000,
        level: "standard",
        freeTrialInfo: { start: 0, end: 30 },
        freeTrialPrivilege: { cannotListenReason: 1 },
      }],
    })
  );
  const trial = await resolveAudioUrl("101", "", "", undefined, "auto", undefined, 240000);
  assert.equal(trial.playable, true);
  assert.equal(trial.previewSeconds, 30);
  assert.equal(trial.restriction?.reason, "vip_required");
  assert.equal(trial.restriction?.isVipRestricted, true);

  t.mock.method(global, "fetch", async () =>
    Response.json({ data: [{ url: null, fee: 0, code: -110 }] })
  );
  const unavailable = await resolveAudioUrl("102", "", "", undefined, "standard");
  assert.equal(unavailable.playable, false);
  assert.equal(unavailable.restriction?.reason, "no_copyright");
  assert.equal(unavailable.restriction?.isVipRestricted, false);
});

test("resolveQqAudioUrl 正常曲目不附带 restriction，无 purl 时基于 track_info.pay 分类", async t => {
  const qqCookie = "qqmusic_uin=123; qqmusic_key=fixture";

  t.mock.method(global, "fetch", async (_, opts) => {
    const { req_0: req } = JSON.parse(opts.body);
    if (req.method === "get_song_detail_yqq") {
      return Response.json({
        req_0: { code: 0, data: { track_info: { mid: "s1", pay: { pay_play: 0, pay_month: 0, pay_album: 0 } } } },
      });
    }
    return Response.json({ req_0: { code: 0, data: { midurlinfo: [{ songmid: "s1", purl: "ok.mp3" }] } } });
  });
  const ok = await resolveQqAudioUrl("s1", qqCookie);
  assert.equal(ok.playable, true);
  assert.equal(ok.restriction, undefined);

  t.mock.method(global, "fetch", async (_, opts) => {
    const { req_0: req } = JSON.parse(opts.body);
    if (req.method === "get_song_detail_yqq") {
      return Response.json({
        req_0: { code: 0, data: { track_info: { mid: "s2", pay: { pay_play: 1, pay_month: 1, pay_album: 0 } } } },
      });
    }
    return Response.json({ req_0: { code: 0, data: { midurlinfo: [{ songmid: "s2", purl: "" }] } } });
  });
  const vip = await resolveQqAudioUrl("s2", qqCookie);
  assert.equal(vip.playable, false);
  assert.equal(vip.restriction?.reason, "vip_required");
  assert.equal(vip.restriction?.isVipRestricted, true);

  t.mock.method(global, "fetch", async (_, opts) => {
    const { req_0: req } = JSON.parse(opts.body);
    if (req.method === "get_song_detail_yqq") {
      return Response.json({
        req_0: { code: 0, data: { track_info: { mid: "s3", pay: { pay_play: 1, pay_month: 0, pay_album: 1 } } } },
      });
    }
    return Response.json({ req_0: { code: 0, data: { midurlinfo: [{ songmid: "s3", purl: "" }] } } });
  });
  const album = await resolveQqAudioUrl("s3", qqCookie);
  assert.equal(album.playable, false);
  assert.equal(album.restriction?.reason, "paid_album");
  assert.equal(album.restriction?.isVipRestricted, false);

  t.mock.method(global, "fetch", async (_, opts) => {
    const { req_0: req } = JSON.parse(opts.body);
    if (req.method === "get_song_detail_yqq") {
      return Response.json({
        req_0: { code: 0, data: { track_info: { mid: "s4", pay: { pay_play: 0, pay_month: 0, pay_album: 0 } } } },
      });
    }
    return Response.json({ req_0: { code: 0, data: { midurlinfo: [{ songmid: "s4", purl: "" }] } } });
  });
  const freeNoUrl = await resolveQqAudioUrl("s4", qqCookie);
  assert.equal(freeNoUrl.playable, false);
  assert.equal(freeNoUrl.restriction?.reason, "no_copyright");
  assert.equal(freeNoUrl.restriction?.isVipRestricted, false);
});

test("网易云未提供会员字段时，不能把未知状态当作非会员", async t => {
  t.mock.method(global, "fetch", async () => Response.json({ code: 200, account: { id: 43 } }));
  const session = await checkNeteaseSession("MUSIC_U=token");
  const diagnosis = detectNeteaseRestriction({ session, fee: 1, status: "preview", hasAccount: true });
  assert.equal(diagnosis.restriction.accountVip, null);
  assert.doesNotMatch(diagnosis.message, /非 VIP/);
});

test("QQ 播放接口返回 104009 时保留平台错误，不判断会员或登录状态", async t => {
  const calls = t.mock.method(global, "fetch", async (_, opts) => {
    const { req_0 } = JSON.parse(opts.body);
    if (req_0.method === "GetLoginUserInfo") return Response.json({req_0:{code:0,data:{code:0}}});
    return Response.json({ req_0: req_0.method === "get_song_detail_yqq"
      ? { code: 0, data: { track_info: { mid: "abc", pay: { pay_play: 1 } } } }
      : { code: 1000, data: { retcode: 104009 } } });
  });
  const result = await resolveQqAudioUrl("abc", "qqmusic_uin=123; qm_keyst=fixture");
  assert.equal(result.playable, false);
  assert.equal(result.restriction.platform, "qq");
  assert.equal(result.restriction.reason, "provider_error");
  assert.match(result.message, /104009/);
  assert.equal(calls.mock.callCount(), 4);
});
